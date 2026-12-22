import { createHash } from "node:crypto";
import { Inject, Injectable, type OnApplicationShutdown } from "@nestjs/common";
import type { Logger } from "pino";
import { Prisma } from "../generated/prisma/client.js";
import { APP_CONFIG, type AppConfig } from "../platform/config.js";
import { DatabaseService } from "../platform/database.js";
import { APP_LOGGER } from "../platform/logger.js";
import {
  computeBackoffMs,
  dhakaDateString,
  minimalNotificationCopy,
} from "./ops-math.js";

type Tx = Prisma.TransactionClient;

export interface OutboxEnqueueInput {
  topic: string;
  dedupeKey: string;
  aggregateKind: string;
  aggregateId: string;
  payload: Prisma.InputJsonObject;
  nextAttemptAt?: Date;
}

export interface ProcessBatchOptions {
  now?: Date;
  batchSize?: number;
  faultHook?: (ctx: {
    eventId: string;
    topic: string;
    dedupeKey: string;
    stage: "before_send" | "after_send";
  }) => Promise<void> | void;
}

@Injectable()
export class OutboxWorkerService implements OnApplicationShutdown {
  private timer?: ReturnType<typeof setInterval>;
  private stopped = false;
  private cycleInFlight = false;

  constructor(
    private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(APP_LOGGER) private readonly logger: Logger,
  ) {}

  startBackgroundLoop(workerId = "palito-worker-loop"): void {
    if (!this.config.WORKER_ENABLED || this.timer) return;
    this.timer = setInterval(() => {
      if (this.stopped || this.cycleInFlight) return;
      this.cycleInFlight = true;
      void this.runCycle(workerId)
        .catch(() => {
          this.logger.error({ event: "outbox_worker_cycle_failed" });
        })
        .finally(() => {
          this.cycleInFlight = false;
        });
    }, this.config.WORKER_POLL_MS);
    this.timer.unref?.();
  }

  onApplicationShutdown(): void {
    this.stopped = true;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = undefined;
    }
  }

  static async enqueue(
    tx: Tx,
    input: OutboxEnqueueInput,
  ): Promise<{ id: string }> {
    await tx.outboxEvent.createMany({
      data: [
        {
          topic: input.topic,
          dedupeKey: input.dedupeKey,
          aggregateKind: input.aggregateKind,
          aggregateId: input.aggregateId,
          payload: input.payload,
          nextAttemptAt: input.nextAttemptAt ?? new Date(),
        },
      ],
      skipDuplicates: true,
    });
    return tx.outboxEvent.findUniqueOrThrow({
      where: { dedupeKey: input.dedupeKey },
      select: { id: true },
    });
  }

  async enqueue(tx: Tx, input: OutboxEnqueueInput): Promise<{ id: string }> {
    return OutboxWorkerService.enqueue(tx, input);
  }

  /** Reclaims crashed/stalled PROCESSING leases whose locked_until has passed. */
  async reclaimExpiredLeases(
    workerId: string,
    now: Date = new Date(),
  ): Promise<number> {
    return this.db.prisma.$transaction(async (tx) => {
      const expired = await tx.$queryRaw<
        { id: string; attempts: number; max_attempts: number }[]
      >`
        SELECT id, attempts, max_attempts
        FROM palito.outbox_events
        WHERE status = 'PROCESSING' AND locked_until IS NOT NULL AND locked_until < ${now}
        ORDER BY locked_until ASC, id ASC
        LIMIT 50
        FOR UPDATE SKIP LOCKED
      `;
      for (const row of expired) {
        await tx.jobAttempt.updateMany({
          where: { outboxEventId: row.id, outcome: "STARTED" },
          data: {
            outcome: "RECONCILED",
            errorCode: "LEASE_EXPIRED_RECONCILED",
            finishedAt: now,
          },
        });
        const dead = row.attempts >= row.max_attempts;
        await tx.outboxEvent.update({
          where: { id: row.id },
          data: {
            status: dead ? "DEAD_LETTER" : "PENDING",
            lockedUntil: null,
            lockOwner: null,
            lastErrorCode: "LEASE_EXPIRED_RECONCILED",
            nextAttemptAt: dead
              ? now
              : new Date(now.getTime() + computeBackoffMs(row.attempts)),
          },
        });
        if (dead) {
          await tx.auditEvent.create({
            data: {
              actorKind: "WORKER",
              action: "OUTBOX_DEAD_LETTER",
              targetKind: "outbox_event",
              targetId: row.id,
              metadata: { workerId, reason: "LEASE_EXPIRED_MAX_ATTEMPTS" },
            },
          });
        }
      }
      return expired.length;
    });
  }

  /**
   * Sweeps due reminders and 4-hour overdue unacknowledged reminders into the transactional outbox.
   */
  async sweepReminders(
    workerId: string,
    now: Date = new Date(),
  ): Promise<{ dueDispatched: number; escalated: number }> {
    const dueDispatched = await this.db.prisma.$transaction(async (tx) => {
      const due = await tx.$queryRaw<
        {
          id: string;
          animal_id: string;
          owner_id: string;
          due_at: Date;
        }[]
      >`
        SELECT id, animal_id, owner_id, due_at
        FROM palito.care_reminders
        WHERE enabled = true AND dispatched_at IS NULL AND due_at <= ${now}
        ORDER BY due_at ASC, id ASC
        LIMIT 50
        FOR UPDATE SKIP LOCKED
      `;
      for (const r of due) {
        await tx.careReminder.update({
          where: { id: r.id },
          data: { dispatchedAt: now },
        });
        await this.enqueue(tx, {
          topic: "CARE_REMINDER_DUE",
          dedupeKey: `reminder-due:${r.id}`,
          aggregateKind: "care_reminder",
          aggregateId: r.id,
          payload: {
            recipientId: r.owner_id,
            reminderId: r.id,
            animalId: r.animal_id,
            linkKind: "reminder",
            linkId: r.id,
          },
          nextAttemptAt: now,
        });
      }
      return due.length;
    });

    const fourHoursAgo = new Date(now.getTime() - 4 * 3_600_000);
    const escalated = await this.db.prisma.$transaction(async (tx) => {
      const overdue = await tx.$queryRaw<
        {
          id: string;
          animal_id: string;
          owner_id: string;
          due_at: Date;
        }[]
      >`
        SELECT r.id, r.animal_id, r.owner_id, r.due_at
        FROM palito.care_reminders r
        WHERE r.enabled = true
          AND r.escalated_at IS NULL
          AND r.due_at <= ${fourHoursAgo}
        ORDER BY r.due_at ASC, r.id ASC
        LIMIT 50
        FOR UPDATE SKIP LOCKED
      `;
      let count = 0;
      for (const r of overdue) {
        const dueLocalDate = new Date(
          `${dhakaDateString(r.due_at)}T00:00:00.000Z`,
        );
        const takenOrSkipped = await tx.reminderAdherenceEvent.findFirst({
          where: {
            reminderId: r.id,
            localDate: { gte: dueLocalDate },
          },
          select: { id: true },
        });
        await tx.careReminder.update({
          where: { id: r.id },
          data: { escalatedAt: now },
        });
        if (!takenOrSkipped) {
          count += 1;
          await this.enqueue(tx, {
            topic: "CARE_REMINDER_ESCALATION",
            dedupeKey: `reminder-escalation:${r.id}`,
            aggregateKind: "care_reminder",
            aggregateId: r.id,
            payload: {
              recipientId: r.owner_id,
              reminderId: r.id,
              animalId: r.animal_id,
              linkKind: "reminder",
              linkId: r.id,
            },
            nextAttemptAt: now,
          });
          await tx.auditEvent.create({
            data: {
              actorKind: "WORKER",
              action: "REMINDER_ESCALATED_4H",
              targetKind: "care_reminder",
              targetId: r.id,
              metadata: { workerId, animalId: r.animal_id },
            },
          });
        }
      }
      return count;
    });

    return { dueDispatched, escalated };
  }

  /** Deletes abandoned PENDING or QUARANTINED private files past their expiry window; READY files are never touched. */
  async cleanupExpiredFiles(
    workerId = "palito-worker",
    now: Date = new Date(),
  ): Promise<number> {
    return this.db.prisma.$transaction(async (tx) => {
      const deleted = await tx.privateFile.deleteMany({
        where: {
          status: { in: ["PENDING", "QUARANTINED"] },
          expiresAt: { lt: now },
        },
      });
      if (deleted.count > 0) {
        await tx.auditEvent.create({
          data: {
            actorKind: "WORKER",
            action: "EXPIRED_UPLOAD_CLEANUP",
            targetKind: "private_file",
            metadata: { workerId, removedCount: deleted.count },
          },
        });
      }
      return deleted.count;
    });
  }

  /** Claims and processes a batch of pending outbox events with deduplicated notification delivery. */
  async processBatch(
    workerId = "palito-worker",
    options: ProcessBatchOptions = {},
  ): Promise<{
    reclaimed: number;
    processed: number;
    succeeded: number;
    failed: number;
  }> {
    const now = options.now ?? new Date();
    const batchSize = options.batchSize ?? this.config.WORKER_BATCH_SIZE;
    const reclaimed = await this.reclaimExpiredLeases(workerId, now);

    const claimed = await this.db.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        {
          id: string;
          topic: string;
          dedupe_key: string;
          payload: Record<string, unknown>;
          attempts: number;
          max_attempts: number;
        }[]
      >`
        SELECT id, topic, dedupe_key, payload, attempts, max_attempts
        FROM palito.outbox_events
        WHERE status = 'PENDING' AND next_attempt_at <= ${now}
        ORDER BY next_attempt_at ASC, id ASC
        LIMIT ${batchSize}
        FOR UPDATE SKIP LOCKED
      `;
      const leaseUntil = new Date(now.getTime() + 60_000);
      const result: {
        id: string;
        topic: string;
        dedupeKey: string;
        payload: Record<string, unknown>;
        attemptNumber: number;
        attemptBudgetUsed: number;
        maxAttempts: number;
      }[] = [];
      for (const row of rows) {
        const attemptBudgetUsed = row.attempts + 1;
        const history = await tx.jobAttempt.aggregate({
          where: { outboxEventId: row.id },
          _max: { attemptNumber: true },
        });
        const attemptNumber = (history._max.attemptNumber ?? 0) + 1;
        await tx.outboxEvent.update({
          where: { id: row.id },
          data: {
            status: "PROCESSING",
            attempts: attemptBudgetUsed,
            lockedUntil: leaseUntil,
            lockOwner: workerId,
          },
        });
        await tx.jobAttempt.create({
          data: {
            outboxEventId: row.id,
            attemptNumber,
            workerId,
            outcome: "STARTED",
            startedAt: now,
          },
        });
        result.push({
          id: row.id,
          topic: row.topic,
          dedupeKey: row.dedupe_key,
          payload: row.payload ?? {},
          attemptNumber,
          attemptBudgetUsed,
          maxAttempts: row.max_attempts,
        });
      }
      return result;
    });

    let succeeded = 0;
    let failed = 0;

    for (const item of claimed) {
      try {
        if (options.faultHook) {
          await options.faultHook({
            eventId: item.id,
            topic: item.topic,
            dedupeKey: item.dedupeKey,
            stage: "before_send",
          });
        }
        const providerRef = await this.deliverNotification(item, now);
        if (options.faultHook) {
          await options.faultHook({
            eventId: item.id,
            topic: item.topic,
            dedupeKey: item.dedupeKey,
            stage: "after_send",
          });
        }
        await this.db.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM palito.outbox_events WHERE id = ${item.id}::uuid FOR UPDATE`;
          const attempt = await tx.jobAttempt.updateMany({
            where: {
              outboxEventId: item.id,
              attemptNumber: item.attemptNumber,
              outcome: "STARTED",
            },
            data: {
              outcome: "SUCCEEDED",
              providerRef,
              finishedAt: new Date(),
            },
          });
          if (!attempt.count) return;
          await tx.outboxEvent.update({
            where: { id: item.id },
            data: {
              status: "COMPLETED",
              lockedUntil: null,
              lockOwner: null,
              lastErrorCode: null,
              processedAt: new Date(),
            },
          });
        });
        succeeded += 1;
      } catch (err) {
        failed += 1;
        const code =
          err instanceof Error && /^[A-Z0-9_]{3,64}$/.test(err.message)
            ? err.message
            : "DELIVERY_FAILURE";
        const dead = item.attemptBudgetUsed >= item.maxAttempts;
        await this.db.prisma.$transaction(async (tx) => {
          await tx.$queryRaw`SELECT id FROM palito.outbox_events WHERE id = ${item.id}::uuid FOR UPDATE`;
          const attempt = await tx.jobAttempt.updateMany({
            where: {
              outboxEventId: item.id,
              attemptNumber: item.attemptNumber,
              outcome: "STARTED",
            },
            data: {
              outcome: "FAILED",
              errorCode: code,
              finishedAt: new Date(),
            },
          });
          if (!attempt.count) return;
          await tx.outboxEvent.update({
            where: { id: item.id },
            data: {
              status: dead ? "DEAD_LETTER" : "PENDING",
              lockedUntil: null,
              lockOwner: null,
              lastErrorCode: code,
              nextAttemptAt: dead
                ? now
                : new Date(
                    now.getTime() + computeBackoffMs(item.attemptBudgetUsed),
                  ),
            },
          });
          if (dead) {
            await tx.auditEvent.create({
              data: {
                actorKind: "WORKER",
                action: "OUTBOX_DEAD_LETTER",
                targetKind: "outbox_event",
                targetId: item.id,
                metadata: { workerId, errorCode: code },
              },
            });
          }
        });
      }
    }

    return {
      reclaimed,
      processed: claimed.length,
      succeeded,
      failed,
    };
  }

  private async deliverNotification(
    item: {
      id: string;
      topic: string;
      dedupeKey: string;
      payload: Record<string, unknown>;
    },
    now: Date,
  ): Promise<string> {
    const recipientId =
      typeof item.payload.recipientId === "string"
        ? item.payload.recipientId
        : undefined;
    if (!recipientId) {
      return `noop:${item.dedupeKey}`;
    }

    const recipient = await this.db.prisma.user.findUnique({
      where: { id: recipientId },
      include: { notificationPreference: true },
    });
    if (!recipient || recipient.status !== "ACTIVE") {
      return `skipped-inactive:${item.dedupeKey}`;
    }

    if (item.topic === "AREA_WARNING" || item.topic === "AREA_CLOSED") {
      if (!this.config.AREA_ALERTS_ENABLED) return "disabled:" + item.dedupeKey;
      const id = item.payload.linkId;
      if (typeof id !== "string") return "invalid:" + item.dedupeKey;
      const [latest] = await this.db.prisma.$queryRaw<
        Array<{ version: number }>
      >`
        SELECT r.version FROM palito.outbreaks o JOIN palito.outbreak_revisions r ON o.id=r.outbreak_id
        JOIN palito.local_areas a ON a.district=o.district AND (o.district_wide OR o.area=a.area)
        WHERE o.id=${id}::uuid AND a.user_id=${recipientId}::uuid ORDER BY r.version DESC LIMIT 1`;
      if (
        !latest ||
        item.dedupeKey !==
          "warning:" + id + ":" + latest.version + ":" + recipientId
      )
        return "superseded:" + item.dedupeKey;
    }
    const copy = minimalNotificationCopy(item.topic);
    const inAppAllowed =
      copy.urgent || (recipient.notificationPreference?.inAppEnabled ?? true);
    const pushAllowed =
      this.config.PUSH_PILOT_ENABLED &&
      recipient.notificationPreference?.pushEnabled === true;
    if (!inAppAllowed && !pushAllowed) {
      return `suppressed-preference:${item.dedupeKey}`;
    }

    const linkKind =
      typeof item.payload.linkKind === "string"
        ? item.payload.linkKind
        : undefined;
    const linkId =
      typeof item.payload.linkId === "string" &&
      /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
        item.payload.linkId,
      )
        ? item.payload.linkId
        : undefined;

    if (inAppAllowed)
      await this.db.prisma.notification.createMany({
        data: [
          {
            recipientId,
            category: copy.category,
            title: copy.title,
            body: copy.body,
            linkKind: linkKind ?? null,
            linkId: linkId ?? null,
            dedupeKey: item.dedupeKey,
            createdAt: now,
          },
        ],
        skipDuplicates: true,
      });

    if (pushAllowed) {
      const devices = await this.db.prisma.pushDevice.findMany({
        where: {
          userId: recipientId,
          updatedAt: { gte: new Date(now.getTime() - 30 * 86400000) },
        },
        orderBy: { updatedAt: "desc" },
        take: 5,
      });
      for (const device of devices) {
        const deviceHash = createHash("sha256")
          .update(device.token)
          .digest("hex");
        if (
          await this.db.prisma.pushTicket.findUnique({
            where: { eventId_deviceHash: { eventId: item.id, deviceHash } },
          })
        )
          continue;
        const sound = device.spoken
          ? item.topic === "AREA_WARNING"
            ? "area"
            : "notice"
          : "default";
        const response = await fetch("https://exp.host/--/api/v2/push/send", {
          method: "POST",
          signal: AbortSignal.timeout(5000),
          headers: {
            "Content-Type": "application/json",
            Authorization: "Bearer " + this.config.EXPO_ACCESS_TOKEN,
          },
          body: JSON.stringify({
            to: device.token,
            title: "পালিতো",
            body:
              item.topic === "AREA_WARNING"
                ? "এলাকায় রোগের সতর্কতা আছে।"
                : "নতুন বার্তা দেখতে পালিতো খুলুন।",
            data: { route: "inbox" },
            sound: sound === "default" ? sound : sound + ".wav",
            channelId: "palito-" + sound,
            ttl: 3600,
            collapseId: createHash("sha256").update(item.dedupeKey).digest("hex"),
          }),
        });
        if (!response.ok) throw new Error("PUSH_UNAVAILABLE");
        const result = (await response.json()) as {
          data?: { status: string; id?: string; details?: { error?: string } };
        };
        if (result.data?.details?.error === "DeviceNotRegistered") {
          await this.db.prisma.pushDevice.deleteMany({
            where: { token: device.token, userId: recipientId },
          });
          continue;
        }
        if (result.data?.status !== "ok" || !result.data.id)
          throw new Error("PUSH_REJECTED");
        await this.db.prisma.pushTicket.createMany({
          data: [{ eventId: item.id, deviceHash, ticket: result.data.id }],
          skipDuplicates: true,
        });
      }
    }
    return `${this.config.NOTIFICATION_CHANNEL_MODE}:${item.dedupeKey}`;
  }

  /**
   * Escalates OPEN device alerts whose acknowledgement is overdue after 4 hours.
   */
  async sweepAlerts(workerId: string, now: Date = new Date()): Promise<number> {
    const fourHoursAgo = new Date(now.getTime() - 4 * 3_600_000);
    return this.db.prisma.$transaction(async (tx) => {
      const overdue = await tx.$queryRaw<
        {
          id: string;
          animal_id: string;
          farmer_id: string;
        }[]
      >`
        SELECT id, animal_id, farmer_id
        FROM palito.device_alerts
        WHERE status = 'OPEN'
          AND escalated_at IS NULL
          AND created_at <= ${fourHoursAgo}
        ORDER BY created_at ASC, id ASC
        LIMIT 50
        FOR UPDATE SKIP LOCKED
      `;
      for (const a of overdue) {
        await tx.deviceAlert.update({
          where: { id: a.id },
          data: {
            status: "ESCALATED",
            escalatedAt: now,
            version: { increment: 1 },
          },
        });
        await this.enqueue(tx, {
          topic: "DEVICE_ALERT_ESCALATION",
          dedupeKey: `alert-escalation:${a.id}`,
          aggregateKind: "device_alert",
          aggregateId: a.id,
          payload: {
            recipientId: a.farmer_id,
            alertId: a.id,
            animalId: a.animal_id,
            linkKind: "device_alert",
            linkId: a.id,
          },
          nextAttemptAt: now,
        });
        await tx.auditEvent.create({
          data: {
            actorKind: "WORKER",
            action: "ALERT_ESCALATED_4H",
            targetKind: "device_alert",
            targetId: a.id,
            metadata: { workerId, animalId: a.animal_id },
          },
        });
      }
      return overdue.length;
    });
  }

  async runCycle(
    workerId = "palito-worker",
    now: Date = new Date(),
  ): Promise<{
    dueDispatched: number;
    escalated: number;
    alertsEscalated: number;
    expiredFilesRemoved: number;
    batch: {
      reclaimed: number;
      processed: number;
      succeeded: number;
      failed: number;
    };
  }> {
    const reminders = await this.sweepReminders(workerId, now);
    const alertsEscalated = await this.sweepAlerts(workerId, now);
    const expiredFilesRemoved = await this.cleanupExpiredFiles(workerId, now);
    const batch = await this.processBatch(workerId, { now });
    return {
      ...reminders,
      alertsEscalated,
      expiredFilesRemoved,
      batch,
    };
  }
}
