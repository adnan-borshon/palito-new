import { createHash } from "node:crypto";
import type { AppConfig } from "../platform/config.js";
import { pushEnabled } from "../platform/config.js";
import type { DatabaseService } from "../platform/database.js";

const RECEIPT_DELAY_MS = 15 * 60_000;
const RECEIPT_EXPIRY_MS = 24 * 3_600_000;
const RECEIPT_LEASE_MS = 60_000;

type ExpoResult = { status?: string; id?: string; details?: { error?: string } };
type DueReceipt = { eventId: string; deviceHash: string; ticket: string; registrationId: string };

function errorCode(result: ExpoResult) {
  switch (result.details?.error) {
    case "DeviceNotRegistered": return "DEVICE_NOT_REGISTERED";
    case "MessageTooBig": return "MESSAGE_TOO_BIG";
    case "MessageRateExceeded": return "MESSAGE_RATE_EXCEEDED";
    case "MismatchSenderId": return "MISMATCHED_SENDER";
    case "InvalidCredentials": return "INVALID_CREDENTIALS";
    default: return "PROVIDER_REJECTED";
  }
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export class ExpoPushDelivery {
  constructor(private readonly db: DatabaseService, private readonly config: AppConfig) {}

  private get projectId() {
    return this.config.PUSH_PROVIDER === "expo" ? this.config.EXPO_PUSH_PROJECT_ID! : null;
  }

  async send(event: { id: string; topic: string; dedupeKey: string }, recipientId: string, now: Date) {
    const devices = await this.db.prisma.pushDevice.findMany({
      where: { userId: recipientId, projectId: this.projectId, updatedAt: { gte: new Date(now.getTime() - 30 * 86400000) } },
      select: { registrationId: true, token: true, spoken: true }, orderBy: { updatedAt: "desc" }, take: 5,
    });
    for (const device of devices) {
      const identity = { eventId: event.id, deviceHash: hash(device.token) };
      if (await this.db.prisma.pushTicket.findUnique({ where: { eventId_deviceHash: identity } })) continue;
      // Consent and registration may change while another device is being contacted.
      const active = await this.db.prisma.pushDevice.findFirst({ where: { registrationId: device.registrationId,
        userId: recipientId, user: { status: "ACTIVE", notificationPreference: { pushEnabled: true } } }, select: { registrationId: true } });
      if (!active) continue;
      const area = event.topic === "AREA_WARNING";
      const sound = device.spoken ? area ? "area" : "notice" : "default";
      const stableId = hash(event.dedupeKey);
      const response = await this.post("send", {
        to: device.token, title: "পালিতো",
        body: area ? "এলাকায় রোগের সতর্কতা আছে।" : "নতুন বার্তা দেখতে পালিতো খুলুন।",
        data: { route: "inbox" }, sound: sound === "default" ? sound : `${sound}.wav`, channelId: `palito-${sound}`,
        ttl: 3600, collapseId: stableId, tag: stableId,
      }) as { data?: ExpoResult | ExpoResult[] };
      const result = Array.isArray(response.data) ? response.data[0] : response.data;
      const accepted = result?.status === "ok" && typeof result.id === "string" && /^[a-zA-Z0-9-]{1,128}$/.test(result.id);
      if (!accepted && result?.status !== "error") throw new Error("PUSH_INVALID_RESPONSE");
      const failure = accepted ? null : errorCode(result!);
      if (failure && !["DEVICE_NOT_REGISTERED", "MESSAGE_TOO_BIG"].includes(failure)) throw new Error(`PUSH_${failure}`);
      const sentAt = new Date();
      await this.db.prisma.$transaction(async tx => {
        await tx.pushTicket.createMany({ data: [{ ...identity, registrationId: device.registrationId, projectId: this.projectId,
          ticket: accepted ? result!.id! : null, sentAt, receiptStatus: accepted ? "PENDING" : "REJECTED", receiptError: failure,
          nextReceiptAt: accepted ? new Date(sentAt.getTime() + RECEIPT_DELAY_MS) : null,
          receiptCheckedAt: accepted ? null : sentAt }], skipDuplicates: true });
        if (failure === "DEVICE_NOT_REGISTERED") await tx.pushDevice.deleteMany({ where: { registrationId: device.registrationId } });
      });
    }
  }

  async reconcile(now: Date) {
    if (!pushEnabled(this.config)) return 0;
    const expiry = new Date(now.getTime() - RECEIPT_EXPIRY_MS);
    const leasedUntil = new Date(now.getTime() + RECEIPT_LEASE_MS);
    const due = await this.db.prisma.$transaction(async tx => {
      const rows = await tx.$queryRaw<(DueReceipt & { sentAt: Date })[]>`
        SELECT event_id AS "eventId", device_hash AS "deviceHash", ticket, registration_id AS "registrationId", sent_at AS "sentAt"
        FROM palito.push_tickets WHERE receipt_status='PENDING' AND project_id IS NOT DISTINCT FROM ${this.projectId}::uuid
          AND next_receipt_at <= ${now}
        ORDER BY next_receipt_at, event_id, device_hash LIMIT 100 FOR UPDATE SKIP LOCKED`;
      for (const row of rows) {
        const data = row.sentAt <= expiry
          ? { receiptStatus: "EXPIRED", receiptCheckedAt: now, nextReceiptAt: null }
          : { nextReceiptAt: leasedUntil };
        await tx.pushTicket.update({ where: { eventId_deviceHash: { eventId: row.eventId, deviceHash: row.deviceHash } }, data });
      }
      return rows.filter(row => row.sentAt > expiry);
    });
    if (!due.length) return 0;

    let receipts: Record<string, ExpoResult>;
    try {
      const result = await this.post("getReceipts", { ids: due.map(row => row.ticket) }) as { data?: Record<string, ExpoResult> };
      if (!result.data || typeof result.data !== "object" || Array.isArray(result.data)) throw new Error("PUSH_INVALID_RESPONSE");
      receipts = result.data;
    } catch (error) {
      await this.db.prisma.pushTicket.updateMany({ where: { receiptStatus: "PENDING", projectId: this.projectId, nextReceiptAt: leasedUntil,
        OR: due.map(row => ({ eventId: row.eventId, deviceHash: row.deviceHash })) },
        data: { nextReceiptAt: new Date(now.getTime() + RECEIPT_DELAY_MS) } });
      throw error;
    }

    await this.db.prisma.$transaction(async tx => {
      for (const row of due) {
        const receipt = receipts[row.ticket];
        const failure = receipt?.status === "error" ? errorCode(receipt) : null;
        const status = failure ? "REJECTED" : receipt?.status === "ok" ? "HANDED_OFF" : "PENDING";
        const update = await tx.pushTicket.updateMany({ where: { eventId: row.eventId, deviceHash: row.deviceHash,
          receiptStatus: "PENDING", nextReceiptAt: leasedUntil }, data: { receiptStatus: status,
          receiptError: failure, nextReceiptAt: status === "PENDING" ? new Date(now.getTime() + RECEIPT_DELAY_MS) : null,
          receiptCheckedAt: status === "PENDING" ? null : now } });
        if (update.count && failure === "DEVICE_NOT_REGISTERED") {
          await tx.pushDevice.deleteMany({ where: { registrationId: row.registrationId } });
        }
      }
    });
    return due.length;
  }

  private async post(endpoint: "send" | "getReceipts", body: object): Promise<unknown> {
    const response = await fetch(`https://exp.host/--/api/v2/push/${endpoint}`, {
      method: "POST", redirect: "error", signal: AbortSignal.timeout(5000),
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.config.EXPO_ACCESS_TOKEN}` },
      body: JSON.stringify(body),
    });
    if (!response.ok) {
      await response.body?.cancel();
      const kind = response.status === 429 ? "RATE_LIMIT" : [401, 403].includes(response.status) ? "INVALID_CREDENTIALS" : "UNAVAILABLE";
      throw new Error(`PUSH_${kind}`);
    }
    return response.json();
  }
}
