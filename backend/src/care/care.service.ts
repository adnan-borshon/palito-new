import {
  Inject,
  Injectable,
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { createHash, randomUUID } from "node:crypto";
import sharp from "sharp";
import { Prisma } from "../generated/prisma/client.js";
import { DatabaseService } from "../platform/database.js";
import { APP_CONFIG, pushEnabled, type AppConfig } from "../platform/config.js";
import { PRIVATE_FILE_STORE_TOPIC, PrivateFileStorage, type PrivateFileContent } from "../platform/private-file-storage.js";
import type { AccountPrincipal } from "../identity/accounts.js";
import { dateOnly, parseMinorUnits } from "../platform/data-contracts.js";
import { OutboxWorkerService } from "../ops/outbox.worker.js";
import type {
  PushDeviceDto,
  AreaDto,
  WarningDto,
  ProposalDto,
  ProjectActionDto,
  InvestorReviewDto,
  VaccineReportDto,
  VaccineVisitDto,
  AmendmentDto,
  AnimalDto,
  AnimalEditDto,
  BookingDto,
  CompletionDto,
  DecisionDto,
  FarmDto,
  PageDto,
  UploadDto,
  VetProfileDto,
  VetsPageDto,
} from "./dto.js";
import { areas } from "./areas.js";
type Tx = Prisma.TransactionClient;
const visitDetails = {
  animal: { select: { name: true, tag: true } },
  farmer: { select: { displayName: true } },
  vet: { select: { user: { select: { displayName: true } } } },
  grant: { select: { revokedAt: true, expiresAt: true, farmerId: true } },
} as const;

function publicVisit({ vet, grant, ...row }: Prisma.AppointmentGetPayload<{ include: typeof visitDetails }>) {
  return {
    ...row, vetName: vet.user.displayName,
    consentActive: !!grant && grant.farmerId === row.farmerId && !grant.revokedAt && grant.expiresAt.getTime() > Date.now(),
  };
}
const active = ["REQUESTED", "ACCEPTED", "IN_PROGRESS"] as const;
const urgentWindowMinutes = 15;
const json = <T>(value: T): T =>
  JSON.parse(
    JSON.stringify(value, (_key, item) =>
      typeof item === "bigint" ? item.toString() : item,
    ),
  );
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === "object")
    return Object.fromEntries(
      Object.entries(value)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => [k, canonical(v)]),
    );
  return value;
}
export function revision(value: string | undefined) {
  const match = /^(?:([1-9]\d*|0)|"([1-9]\d*|0)")$/.exec(value ?? "");
  const number = Number(match?.[1] ?? match?.[2]);
  if (!match || !Number.isSafeInteger(number)) throw new BadRequestException();
  return number;
}
function instant(value: string) {
  const date = new Date(value);
  if (!value.endsWith("Z") || !Number.isFinite(date.getTime()))
    throw new BadRequestException();
  return date;
}
export function pageInput(query: PageDto) {
  let after: { createdAt: Date; id: string } | undefined;
  if (query.cursor) {
    try {
      const parsed = JSON.parse(
        Buffer.from(query.cursor, "base64url").toString(),
      );
      if (
        !Array.isArray(parsed) ||
        parsed.length !== 2 ||
        typeof parsed[0] !== "string" ||
        typeof parsed[1] !== "string" ||
        !/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(
          parsed[1],
        )
      )
        throw Error();
      after = { createdAt: instant(parsed[0]), id: parsed[1] };
    } catch {
      throw new BadRequestException();
    }
  }
  return {
    limit: query.limit ?? 25,
    after,
    where: after
      ? {
          OR: [
            { createdAt: { gt: after.createdAt } },
            { createdAt: after.createdAt, id: { gt: after.id } },
          ],
        }
      : {},
  };
}
export function page<T extends { id: string; createdAt: Date }>(
  rows: T[],
  limit: number,
) {
  const more = rows.length > limit;
  const items = rows.slice(0, limit);
  const last = items.at(-1);
  return json({
    items,
    nextCursor:
      more && last
        ? Buffer.from(
            JSON.stringify([last.createdAt.toISOString(), last.id]),
          ).toString("base64url")
        : null,
  });
}
@Injectable()
export class CareService {
  private readonly privateFiles: PrivateFileStorage;

  constructor(
    private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    this.privateFiles = new PrivateFileStorage(config);
  }
  private async command<T>(
    p: AccountPrincipal,
    key: string | undefined,
    operation: string,
    payload: unknown,
    run: (tx: Tx) => Promise<T>,
  ): Promise<T> {
    if (!key || !/^[A-Za-z0-9_-]{8,100}$/.test(key))
      throw new BadRequestException();
    const hash = createHash("sha256")
      .update(JSON.stringify(canonical(payload)))
      .digest("hex");
    try {
      return await this.db.prisma.$transaction(
        async (tx) => {
          // Serialize duplicate commands across API instances, including first insertion.
          await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${p.userId + ":" + key},0))`;
          const current = await tx.user.findUnique({
            where: { id: p.userId },
            select: { status: true },
          });
          if (current?.status !== "ACTIVE") throw new ForbiddenException();
          const previous = await tx.careCommand.findUnique({
            where: { actorId_key: { actorId: p.userId, key } },
          });
          if (previous) {
            await this.replayAuthority(
              tx,
              p,
              operation,
              payload,
              previous.result,
            );
            if (
              previous.operation !== operation ||
              previous.payloadHash !== hash
            )
              throw new ConflictException();
            return previous.result as unknown as T;
          }
          const result = json(await run(tx));
          await tx.careCommand.create({
            data: {
              actorId: p.userId,
              key,
              operation,
              payloadHash: hash,
              result: result as Prisma.InputJsonValue,
            },
          });
          return result;
        },
        { maxWait: 5000, timeout: 10000 },
      );
    } catch (error) {
      const e = error as { code?: string; meta?: { code?: string } };
      if (["P2002", "P2034"].includes(e.code ?? "") || e.meta?.code === "23P01")
        throw new ConflictException();
      throw error;
    }
  }
  private async replayAuthority(
    tx: Tx,
    p: AccountPrincipal,
    operation: string,
    payload: unknown,
    result: unknown,
  ) {
    const [kind, id] = operation.split(":");
    const d = payload as { animalId?: string; farmId?: string };
    if (kind === "investor.review") {
      await this.reviewAdmin(tx, p);
      return;
    }
    if (
      kind === "investor.apply" ||
      kind === "project.create" ||
      kind === "project.action"
    )
      return;
    if (kind === "push.device" || kind === "push.revoke") return;
    if (kind === "area.set") return;
    if (kind === "warning.publish") {
      await this.vet(tx, p);
      return;
    }
    if (kind === "farm.create") return;
    if (kind === "vet.availability" || kind === "vet.profile") {
      await this.vet(tx, p);
      return;
    }
    if (kind === "animal.create") {
      await this.patient(tx, p, (result as { id: string }).id, true);
      if (
        !(await tx.farm.findFirst({
          where: { id: d.farmId, ownerId: p.userId },
        }))
      )
        throw new NotFoundException();
      return;
    }
    if (kind === "appointment.book") {
      await this.patient(tx, p, d.animalId!, true);
      return;
    }
    if (kind === "file.upload") {
      await this.fileAccess(tx, p, (result as { id: string }).id);
      return;
    }
    if (kind === "farm.edit") {
      if (!(await tx.farm.findFirst({ where: { id, ownerId: p.userId } })))
        throw new NotFoundException();
      return;
    }
    if (kind?.startsWith("animal.")) {
      await this.patient(tx, p, id!, true);
      return;
    }
    if (kind?.startsWith("appointment.") || kind?.startsWith("consultation.")) {
      if (
        [
          "appointment.decision",
          "consultation.start",
          "consultation.complete",
        ].includes(kind)
      )
        await this.vet(tx, p);
      const row = await this.appointment(
        tx,
        p,
        id!,
        ["appointment.reschedule", "appointment.withdraw"].includes(kind),
      );
      if (
        [
          "appointment.decision",
          "consultation.start",
          "consultation.complete",
        ].includes(kind) &&
        row.vetId !== p.userId
      )
        throw new NotFoundException();
      return;
    }
    if (kind === "record.amend") {
      await this.vet(tx, p);
      const row = await tx.healthRecord.findUnique({ where: { id } });
      if (!row || row.vetId !== p.userId) throw new NotFoundException();
      await this.patient(tx, p, row.animalId);
      return;
    }
    if (kind === "file.complete") {
      await this.fileAccess(tx, p, id!);
      return;
    }
    if (kind === "reminder.edit") {
      if (
        !(await tx.careReminder.findFirst({
          where: { id, ownerId: p.userId, animal: { ownerId: p.userId } },
        }))
      )
        throw new NotFoundException();
      return;
    }
    throw new ForbiddenException();
  }
  private async lock(tx: Tx, id: string) {
    const rows = await tx.$queryRaw<
      { id: string }[]
    >`SELECT id FROM palito.animals WHERE id=${id}::uuid FOR UPDATE`;
    if (!rows.length) throw new NotFoundException();
  }
  private async vet(tx: Tx, p: AccountPrincipal) {
    if (!p.memberships.some((m) => m.role === "VET"))
      throw new ForbiddenException();
    const valid = await tx.vetCredential.findFirst({
      where: {
        userId: p.userId,
        status: "VERIFIED",
        user: {
          status: "ACTIVE",
          memberships: {
            some: {
              role: "VET",
              status: "ACTIVE",
              organization: { status: "ACTIVE", kind: "CLINIC" },
            },
          },
        },
      },
    });
    if (!valid) throw new ForbiddenException();
  }
  private async patient(
    tx: Tx,
    p: AccountPrincipal,
    id: string,
    ownerOnly = false,
    appointmentId?: string,
  ) {
    const animal = await tx.animal.findUnique({ where: { id } });
    if (!animal) throw new NotFoundException();
    if (animal.ownerId === p.userId) return animal;
    if (!ownerOnly && p.memberships.some((m) => m.role === "VET")) {
      await this.vet(tx, p);
      const grant = await tx.careGrant.findFirst({
        where: {
          ...(appointmentId ? { appointmentId } : {}),
          farmerId: animal.ownerId,
          revokedAt: null,
          expiresAt: { gt: new Date() },
          appointment: {
            animalId: id,
            farmerId: animal.ownerId,
            vetId: p.userId,
            status: { notIn: ["CANCELLED", "REJECTED"] },
          },
        },
      });
      if (grant) return animal;
    }
    throw new NotFoundException();
  }
  private async event(
    tx: Tx,
    p: AccountPrincipal,
    animalId: string,
    kind: string,
    payload: Prisma.InputJsonValue = {},
  ) {
    await tx.careEvent.create({
      data: { actorId: p.userId, animalId, kind, payload },
    });
  }
  private async appointment(
    tx: Tx,
    p: AccountPrincipal,
    id: string,
    owner = false,
  ) {
    const row = await tx.appointment.findUnique({ where: { id } });
    if (!row) throw new NotFoundException();
    const animal = await this.patient(tx, p, row.animalId, owner, id);
    if (animal.ownerId !== row.farmerId) throw new NotFoundException();
    if (
      owner
        ? row.farmerId !== p.userId
        : row.farmerId !== p.userId && row.vetId !== p.userId
    )
      throw new NotFoundException();
    return row;
  }
  async farms(p: AccountPrincipal, q: PageDto) {
    const paging = pageInput(q);
    return page(
      await this.db.prisma.farm.findMany({
        where: { ownerId: p.userId, ...paging.where },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: paging.limit + 1,
      }),
      paging.limit,
    );
  }
  createFarm(p: AccountPrincipal, key: string | undefined, d: FarmDto) {
    if (Number(d.areaAcres) <= 0) throw new BadRequestException();
    return this.command(p, key, "farm.create", d, async (tx) => {
      const farm = await tx.farm.create({
        data: {
          ownerId: p.userId,
          name: d.name.trim(),
          district: d.district.trim(),
          address: d.address.trim(),
          areaAcres: d.areaAcres,
        },
      });
      return { id: farm.id, version: farm.version };
    });
  }
  editFarm(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
    d: FarmDto,
  ) {
    if (Number(d.areaAcres) <= 0) throw new BadRequestException();
    return this.command(
      p,
      key,
      `farm.edit:${id}`,
      { version, d },
      async (tx) => {
        const row = await tx.farm.findFirst({
          where: { id, ownerId: p.userId },
        });
        if (!row) throw new NotFoundException();
        const updated = await tx.farm.updateMany({
          where: { id, ownerId: p.userId, version },
          data: {
            name: d.name.trim(),
            district: d.district.trim(),
            address: d.address.trim(),
            areaAcres: d.areaAcres,
            version: { increment: 1 },
          },
        });
        if (updated.count !== 1) throw new ConflictException();
        return { id, version: version + 1 };
      },
    );
  }
  async animals(p: AccountPrincipal, q: PageDto) {
    const paging = pageInput(q);
    return page(
      await this.db.prisma.animal.findMany({
        where: { ownerId: p.userId, ...paging.where },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
        take: paging.limit + 1,
      }),
      paging.limit,
    );
  }
  createAnimal(p: AccountPrincipal, key: string | undefined, d: AnimalDto) {
    let birth: Date;
    let amount: bigint;
    try {
      birth = dateOnly(d.birthDate);
      amount = parseMinorUnits(d.estimateMinor);
    } catch {
      throw new BadRequestException();
    }
    if (
      d.birthDate > new Date().toISOString().slice(0, 10) ||
      Number(d.weightKg) <= 0
    )
      throw new BadRequestException();
    return this.command(p, key, "animal.create", d, async (tx) => {
      if (
        !(await tx.farm.findFirst({
          where: { id: d.farmId, ownerId: p.userId },
        }))
      )
        throw new NotFoundException();
      if (d.calfOrigin || d.motherId || d.birthWeightKg) {
        if (!this.config.CALVES_ENABLED)
          throw new ServiceUnavailableException();
        if (
          !d.calfOrigin ||
          !["cattle", "buffalo"].includes(d.species) ||
          (d.birthWeightKg != null && Number(d.birthWeightKg) <= 0)
        )
          throw new BadRequestException();
        if (d.motherId) {
          await this.lock(tx, d.motherId);
          const mother = await tx.animal.findFirst({
            where: {
              id: d.motherId,
              ownerId: p.userId,
              farmId: d.farmId,
              sex: "female",
              species: d.species,
              status: "ACTIVE",
              birthDate: { lt: birth },
            },
          });
          if (!mother) throw new NotFoundException();
          const young = await tx.$queryRaw<Array<{ animal_id: string }>>`
            SELECT animal_id FROM palito.calves WHERE animal_id=${mother.id}::uuid AND matured_at IS NULL`;
          if (young.length) throw new ConflictException();
        }
      }
      const animal = await tx.animal.create({
        data: {
          farmId: d.farmId,
          ownerId: p.userId,
          tag: (d.tag ?? `PAL-${randomUUID()}`).toUpperCase(),
          name: d.name.trim(),
          species: d.species,
          breed: d.breed.trim(),
          sex: d.sex,
          birthDate: birth,
          weightKg: d.weightKg,
          estimateMinor: amount,
        },
      });
      if (d.calfOrigin) {
        await tx.$executeRaw`INSERT INTO palito.calves(animal_id,mother_id,origin,birth_weight)
          VALUES (${animal.id}::uuid,${d.motherId ?? null}::uuid,${d.calfOrigin},${d.birthWeightKg ?? null}::numeric)`;
        await tx.$executeRaw`INSERT INTO palito.growth_measurements(animal_id,version,kg)
          VALUES (${animal.id}::uuid,${animal.version},${d.weightKg}::numeric)`;
      }
      await tx.ownershipHistory.create({
        data: {
          animalId: animal.id,
          toOwnerId: p.userId,
          reason: "Owner registration",
        },
      });
      await this.event(tx, p, animal.id, "ANIMAL_REGISTERED");
      return { id: animal.id, version: animal.version };
    });
  }
  async passport(p: AccountPrincipal, id: string) {
    return this.db.prisma.$transaction(async (tx) => {
      const animal = await this.patient(tx, p, id);
      const farm = await tx.farm.findUniqueOrThrow({
        where: { id: animal.farmId },
        select: { name: true, district: true, address: true },
      });
      const vaccines = this.config.VACCINES_ENABLED
        ? await tx.$queryRaw<
            Array<{
              id: string;
              vaccine: string;
              verified: boolean;
              administered: string | null;
              due: Date | null;
              enabled: boolean | null;
            }>
          >`
        SELECT r.id,coalesce(v.vaccine,r.note) AS vaccine,r.source='VET' AS verified,
          CASE WHEN v.record_id IS NULL THEN (r.signed_at AT TIME ZONE 'Asia/Dhaka')::date::text
               ELSE v.administered_on::text END AS administered,
          COALESCE(v.next_due,m.due_at) AS due,m.enabled
        FROM palito.health_records r LEFT JOIN palito.vaccine_entries v ON r.id=v.record_id
        LEFT JOIN palito.care_reminders m ON m.record_id=r.id
        WHERE r.animal_id=${id}::uuid AND (v.record_id IS NOT NULL OR r.kind='vaccination')
        ORDER BY r.created_at DESC`
        : undefined;
      if (!this.config.CALVES_ENABLED || animal.ownerId !== p.userId)
        return json({ animal, farm, vaccines, calf:undefined, growth:undefined, offspring:undefined });
      const [calf] = await tx.$queryRaw<
        Array<{
          origin: string;
          mother: string | null;
          birthWeight: string | null;
          maturedAt: Date | null;
        }>
      >`
        SELECT c.origin,c.birth_weight::text AS "birthWeight",c.matured_at AS "maturedAt",m.name AS mother
        FROM palito.calves c LEFT JOIN palito.animals m ON c.mother_id=m.id AND m.owner_id=${p.userId}::uuid
        WHERE c.animal_id=${id}::uuid`;
      const offspring = await tx.$queryRaw<Array<{ id: string; name: string }>>`
        SELECT a.id,a.name FROM palito.calves c JOIN palito.animals a ON c.animal_id=a.id
        WHERE c.mother_id=${id}::uuid AND a.owner_id=${p.userId}::uuid ORDER BY a.birth_date DESC`;
      const growth = calf
        ? await tx.$queryRaw<Array<{ kg: string; measuredAt: Date }>>`
        SELECT kg::text AS kg,measured_at AS "measuredAt" FROM palito.growth_measurements
        WHERE animal_id=${id}::uuid ORDER BY version DESC`
        : [];
      return json({ animal, farm, calf, offspring, growth, vaccines });
    });
  }
  async records(p: AccountPrincipal, id: string, q: PageDto) {
    const paging = pageInput(q);
    return this.db.prisma.$transaction(async (tx) => {
      await this.patient(tx, p, id);
      return page(
        await tx.healthRecord.findMany({
          where: { animalId: id, ...paging.where },
          select: {
            id: true,
            source: true,
            kind: true,
            note: true,
            vetId: true,
            signedAt: true,
            amendsId: true,
            createdAt: true,
            prescription: { select: { id: true, signedAt: true } },
          },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: paging.limit + 1,
        }),
        paging.limit,
      );
    });
  }
  async files(p: AccountPrincipal, id: string, q: PageDto) {
    const paging = pageInput(q);
    return this.db.prisma.$transaction(async (tx) => {
      const animal = await this.patient(tx, p, id);
      return page(
        await tx.privateFile.findMany({
          where: {
            animalId: id,
            ownerAtUploadId: animal.ownerId,
            status: "READY",
            ...paging.where,
          },
          select: { id: true, purpose: true, createdAt: true },
          orderBy: [{ createdAt: "asc" }, { id: "asc" }],
          take: paging.limit + 1,
        }),
        paging.limit,
      );
    });
  }

  editAnimal(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
    d: AnimalEditDto,
  ) {
    let amount: bigint;
    try {
      amount = parseMinorUnits(d.estimateMinor);
    } catch {
      throw new BadRequestException();
    }
    if (Number(d.weightKg) <= 0) throw new BadRequestException();
    return this.command(
      p,
      key,
      `animal.edit:${id}`,
      { version, d },
      async (tx) => {
        await this.lock(tx, id);
        const animal = await this.patient(tx, p, id, true);
        if (animal.status !== "ACTIVE") throw new ConflictException();
        if (
          d.photoFileId &&
          !(await tx.privateFile.findFirst({
            where: {
              id: d.photoFileId,
              animalId: id,
              ownerAtUploadId: p.userId,
              status: "READY",
              purpose: "animal-photo",
            },
          }))
        )
          throw new NotFoundException();
        const changed = await tx.animal.updateMany({
          where: { id, version },
          data: {
            name: d.name.trim(),
            breed: d.breed.trim(),
            weightKg: d.weightKg,
            estimateMinor: amount,
            ...(d.photoFileId ? { photoFileId: d.photoFileId } : {}),
            version: { increment: 1 },
          },
        });
        if (!changed.count) throw new ConflictException();
        if (d.mature) {
          if (!this.config.CALVES_ENABLED)
            throw new ServiceUnavailableException();
          const count =
            await tx.$executeRaw`UPDATE palito.calves SET matured_at=now()
            WHERE animal_id=${id}::uuid AND matured_at IS NULL`;
          if (!count) throw new ConflictException();
        }
        if (
          this.config.CALVES_ENABLED &&
          Number(animal.weightKg) !== Number(d.weightKg)
        ) {
          await tx.$executeRaw`INSERT INTO palito.growth_measurements(animal_id,version,kg)
            SELECT animal_id,${version + 1}::int,${d.weightKg}::numeric FROM palito.calves WHERE animal_id=${id}::uuid`;
        }
        await this.event(
          tx,
          p,
          id,
          "ANIMAL_EDITED",
          d.mature ? { mature: true } : {},
        );
        return { id, version: version + 1 };
      },
    );
  }
  archive(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
    reason: string,
  ) {
    return this.command(
      p,
      key,
      `animal.archive:${id}`,
      { version, reason },
      async (tx) => {
        await this.lock(tx, id);
        const animal = await this.patient(tx, p, id, true);
        const commitments = await tx.$queryRaw<Array<{ animal_id: string }>>`
          SELECT animal_id FROM palito.project_animals WHERE animal_id=${id}::uuid AND NOT released`;
        if (commitments.length) throw new ConflictException();
        if (
          animal.status !== "ACTIVE" ||
          (await tx.appointment.count({
            where: { animalId: id, status: { in: [...active] } },
          }))
        )
          throw new ConflictException();
        const changed = await tx.animal.updateMany({
          where: { id, version },
          data: { status: "ARCHIVED", version: { increment: 1 } },
        });
        if (!changed.count) throw new ConflictException();
        await this.event(tx, p, id, "ANIMAL_ARCHIVED", { reason });
        return { id, version: version + 1 };
      },
    );
  }
  private partnerships() {
    if (
      !this.config.PARTNERSHIPS_ENABLED ||
      this.config.DEPLOYMENT_TIER === "production"
    )
      throw new ServiceUnavailableException();
  }
  private async reviewAdmin(tx: Tx, p: AccountPrincipal) {
    if (
      !p.memberships.some((m) => m.role === "ADMIN") ||
      !(await tx.membership.findFirst({
        where: {
          userId: p.userId,
          role: "ADMIN",
          status: "ACTIVE",
          organization: { kind: "PLATFORM", status: "ACTIVE" },
        },
      }))
    )
      throw new ForbiddenException();
  }
  applyInvestor(p: AccountPrincipal, key: string | undefined) {
    this.partnerships();
    return this.command(p, key, "investor.apply", {}, async (tx) => {
      const created = await tx.$executeRaw`INSERT INTO palito.investors(user_id)
        SELECT user_id FROM palito.local_areas WHERE user_id=${p.userId}::uuid ON CONFLICT DO NOTHING`;
      if (!created) throw new ConflictException();
      return { status: "pending" };
    });
  }
  reviewInvestor(
    p: AccountPrincipal,
    key: string | undefined,
    id: string,
    d: InvestorReviewDto,
  ) {
    this.partnerships();
    return this.command(p, key, "investor.review", { id, d }, async (tx) => {
      await this.reviewAdmin(tx, p);
      if (id === p.userId) throw new ForbiddenException();
      const updated =
        await tx.$executeRaw`UPDATE palito.investors SET reviewed_by=${p.userId}::uuid,status=${d.decision}
        WHERE user_id=${id}::uuid AND status='pending'`;
      if (!updated) throw new ConflictException();
      await tx.auditEvent.create({
        data: {
          actorId: p.userId,
          actorKind: "USER",
          action: "INVESTOR_REVIEW",
          targetKind: "INVESTOR",
          targetId: id,
          metadata: { decision: d.decision },
        },
      });
      return { id };
    });
  }
  private projectScope(user: string) {
    return Prisma.sql`(j.farmer_id=${user}::uuid OR j.investor_id=${user}::uuid OR
      (j.stage='open' AND EXISTS(SELECT 1 FROM palito.investors i JOIN palito.local_areas l ON l.user_id=i.user_id
        WHERE i.user_id=${user}::uuid AND i.status='approved' AND l.district=j.district)))`;
  }
  async projects(p: AccountPrincipal) {
    this.partnerships();
    return this.db.prisma.$transaction(async (tx) => {
      const user = p.userId;
      const [me] = await tx.$queryRaw<
        Array<{ status: string | null; district: string }>
      >`
        SELECT i.status,l.district FROM palito.local_areas l LEFT JOIN palito.investors i ON i.user_id=l.user_id
        WHERE l.user_id=${user}::uuid`;
      const admin = p.memberships.some((m) => m.role === "ADMIN");
      if (admin) await this.reviewAdmin(tx, p);
      const pending = admin
        ? await tx.$queryRaw`SELECT u.id,u.display_name AS name,l.district FROM palito.investors i
        JOIN palito.users u ON i.user_id=u.id JOIN palito.local_areas l ON l.user_id=u.id
        WHERE i.status='pending' AND u.status='ACTIVE' AND u.id<>${user}::uuid ORDER BY u.id LIMIT 100`
        : [];
      const items = await tx.$queryRaw`
        SELECT j.id,j.title,j.stage,j.terms,j.months,j.district,j.requested::text,j.contribution::text,j.version,
          j.farmer_id=${user}::uuid AS mine,j.photo_id IS NOT NULL AS photo,
          (SELECT count(*)::int FROM palito.project_animals a WHERE a.project_id=j.id) AS animals,
          (SELECT display_name FROM palito.users WHERE id=j.farmer_id) AS farmer,
          (SELECT display_name FROM palito.users WHERE id=j.investor_id) AS investor,
          EXISTS(SELECT 1 FROM palito.project_interest s WHERE s.project_id=j.id AND s.investor_id=${user}::uuid) AS interested,
          CASE WHEN j.farmer_id=${user}::uuid AND j.stage='open' THEN
            (SELECT json_agg(json_build_object('id',u.id,'name',u.display_name)) FROM palito.project_interest s
              JOIN palito.users u ON s.investor_id=u.id WHERE s.project_id=j.id AND u.status='ACTIVE') END AS applicants,
          CASE WHEN j.stage IN ('active','finished') THEN
            (SELECT json_agg(json_build_object('kind',t.kind,'note',t.note,'amount',t.amount::text,'date',t.created_at)
             ORDER BY t.created_at DESC) FROM palito.project_updates t WHERE t.project_id=j.id) END AS updates
        FROM palito.projects j WHERE ${this.projectScope(user)}
        ORDER BY (j.farmer_id=${user}::uuid OR coalesce(j.investor_id=${user}::uuid,false)) DESC,j.created_at DESC LIMIT 100`;
      return { me: me ?? null, pending, items };
    });
  }
  async projectPhoto(p: AccountPrincipal, id: string) {
    this.partnerships();
    const photo = await this.projectPhotoAccess(p, id);
    const bytes = await this.readPrivateContent(photo);
    if (photo.objectKey) await this.projectPhotoAccess(p, id);
    return sharp(bytes)
      .resize({ width: 720, withoutEnlargement: true })
      .png()
      .toBuffer();
  }
  private async projectPhotoAccess(p: AccountPrincipal, id: string) {
    const [photo] = await this.db.prisma.$queryRaw<PrivateFileContent[]>`
      SELECT f.id,f.bytes,f.sha256,f.object_key AS "objectKey",f.object_store AS "objectStore"
      FROM palito.projects j JOIN palito.private_files f ON f.id=j.photo_id
        JOIN palito.animals a ON a.id=f.animal_id AND a.owner_id=j.farmer_id
      WHERE j.id=${id}::uuid AND ${this.projectScope(p.userId)} AND f.status='READY' AND f.purpose='animal-photo'
        AND f.owner_at_upload_id=j.farmer_id`;
    if (!photo) throw new NotFoundException();
    return photo;
  }
  propose(p: AccountPrincipal, key: string | undefined, d: ProposalDto) {
    this.partnerships();
    return this.command(p, key, "project.create", d, async (tx) => {
      const user = p.userId,
        id = randomUUID();
      if (
        !(await tx.farm.findFirst({ where: { id: d.farmId, ownerId: user } }))
      )
        throw new NotFoundException();
      const ids = [...new Set(d.animalIds)].sort();
      if (ids.length !== d.animalIds.length) throw new BadRequestException();
      for (const animalId of ids) {
        await this.lock(tx, animalId);
        const animal = await this.patient(tx, p, animalId, true);
        if (
          animal.status !== "ACTIVE" ||
          animal.farmId !== d.farmId ||
          (await tx.collateralReservation.findFirst({
            where: { animalId, status: { in: ["ACTIVE", "HELD"] } },
          }))
        )
          throw new ConflictException();
      }
      if (
        d.photoId &&
        !(await tx.privateFile.findFirst({
          where: {
            id: d.photoId,
            ownerAtUploadId: user,
            status: "READY",
            purpose: "animal-photo",
            animal: { farmId: d.farmId, ownerId: user },
          },
        }))
      )
        throw new NotFoundException();
      const created = await tx.$executeRaw`INSERT INTO palito.projects
        (id,farmer_id,district,farm_id,title,requested,contribution,terms,months,photo_id)
        SELECT ${id}::uuid,user_id,district,${d.farmId}::uuid,${d.title.trim()},${d.requested}::bigint,
        ${d.contribution}::bigint,${d.terms.trim()},${d.months},${d.photoId ?? null}::uuid FROM palito.local_areas WHERE user_id=${user}::uuid`;
      if (!created) throw new ConflictException();
      for (const animalId of ids) {
        const linked =
          await tx.$executeRaw`INSERT INTO palito.project_animals(project_id,animal_id)
          VALUES (${id}::uuid,${animalId}::uuid) ON CONFLICT DO NOTHING`;
        if (!linked) throw new ConflictException();
      }
      return { id, version: 1 };
    });
  }
  projectAction(
    p: AccountPrincipal,
    key: string | undefined,
    id: string,
    version: number,
    d: ProjectActionDto,
  ) {
    this.partnerships();
    return this.command(
      p,
      key,
      "project.action",
      { id, version, d },
      async (tx) => {
        const user = p.userId;
        const [row] = await tx.$queryRaw<
          Array<{
            version: number;
            stage: string;
            owner: string;
            partner: string | null;
            district: string;
          }>
        >`
        SELECT j.version,j.stage,j.farmer_id AS owner,j.investor_id AS partner,j.district FROM palito.projects j
        WHERE j.id=${id}::uuid AND ${this.projectScope(user)} FOR UPDATE`;
        if (!row) throw new NotFoundException();
        if (row.version !== version) throw new ConflictException();
        const owner = row.owner === user;
        const action = d.action;
        if (action === "interest") {
          if (owner || row.stage !== "open") throw new ForbiddenException();
          const created =
            await tx.$executeRaw`INSERT INTO palito.project_interest(project_id,investor_id)
          VALUES (${id}::uuid,${user}::uuid) ON CONFLICT DO NOTHING`;
          if (!created) throw new ConflictException();
        } else if (action === "accept" || action === "cancel") {
          if (!owner || row.stage !== "open") throw new ForbiddenException();
          if (action === "accept") {
            if (!d.investorId) throw new BadRequestException();
            const matched =
              await tx.$executeRaw`UPDATE palito.projects SET stage='active',investor_id=${d.investorId}::uuid,version=version+1
            WHERE id=${id}::uuid AND EXISTS(SELECT 1 FROM palito.project_interest s
              JOIN palito.investors i ON i.user_id=s.investor_id JOIN palito.users u ON u.id=i.user_id
              JOIN palito.local_areas l ON l.user_id=i.user_id
              WHERE s.project_id=${id}::uuid AND s.investor_id=${d.investorId}::uuid AND l.district=${row.district}
                AND i.status='approved' AND u.status='ACTIVE')`;
            if (!matched) throw new ConflictException();
          } else
            await tx.$executeRaw`UPDATE palito.projects SET stage='cancelled',version=version+1 WHERE id=${id}::uuid`;
        } else {
          if (
            row.stage !== "active" ||
            (!owner && row.partner !== user) ||
            (action === "outcome" && !owner)
          )
            throw new ForbiddenException();
          if (
            !d.note?.trim() ||
            (action === "expense" && (!d.amount || BigInt(d.amount) === 0n))
          )
            throw new BadRequestException();
          await tx.$executeRaw`INSERT INTO palito.project_updates(project_id,actor_id,kind,note,amount)
          VALUES (${id}::uuid,${user}::uuid,${action},${d.note.trim()},${d.amount ?? null}::bigint)`;
          await tx.$executeRaw`UPDATE palito.projects SET version=version+1,stage=${action === "outcome" ? "finished" : "active"} WHERE id=${id}::uuid`;
        }
        if (action === "outcome" || action === "cancel")
          await tx.$executeRaw`UPDATE palito.project_animals SET released=true WHERE project_id=${id}::uuid`;
        await tx.auditEvent.create({
          data: {
            actorId: user,
            actorKind: "USER",
            action: "PROJECT_ACTION",
            targetKind: "PROJECT",
            targetId: id,
            metadata: { action, version },
          },
        });
        return { id };
      },
    );
  }
  pushDevice(p: AccountPrincipal, key: string | undefined, d: PushDeviceDto) {
    const projectId = this.config.PUSH_PROVIDER === "expo" ? this.config.EXPO_PUSH_PROJECT_ID! : null;
    if (d.enabled && !pushEnabled(this.config)) throw new ServiceUnavailableException();
    if (d.enabled && projectId && d.projectId?.toLowerCase() !== projectId.toLowerCase()) {
      throw new BadRequestException("This build uses a different notification project");
    }
    return this.command(p, key, "push.device", d, async (tx) => {
      const handle = createHash("sha256").update(d.token).digest("hex");
      if (!d.enabled) {
        await tx.pushDevice.deleteMany({
          where: { token: d.token, userId: p.userId },
        });
      } else {
        const [prefs] = await tx.$queryRaw<{ push_enabled: boolean }[]>`
          SELECT push_enabled FROM palito.notification_preferences WHERE user_id=${p.userId}::uuid FOR UPDATE`;
        if (!prefs?.push_enabled) throw new ForbiddenException();
        let previousRegistrationId: string | undefined;
        if (d.previousHandle) {
          const [previous] = await tx.$queryRaw<{ id: string }[]>`
            SELECT registration_id AS id FROM palito.push_devices WHERE user_id=${p.userId}::uuid
              AND project_id IS NOT DISTINCT FROM ${projectId}::uuid
              AND encode(sha256(convert_to(token,'UTF8')), 'hex')=${d.previousHandle} FOR UPDATE`;
          if (!previous) throw new NotFoundException();
          previousRegistrationId = previous.id;
        }
        const data = {
          userId: p.userId,
          spoken: d.spoken,
          registrationId: randomUUID(),
          projectId,
          updatedAt: new Date(),
        };
        await tx.pushDevice.upsert({
          where: { token: d.token },
          update: data,
          create: { ...data, token: d.token },
        });
        if (previousRegistrationId && d.previousHandle !== handle) {
          await tx.pushDevice.deleteMany({ where: { registrationId: previousRegistrationId } });
        }
      }
      return { enabled: d.enabled, handle };
    });
  }
  revokeDevice(p: AccountPrincipal, key: string | undefined, handle: string) {
    return this.command(p, key, "push.revoke", { handle }, async (tx) => {
      await tx.$executeRaw`DELETE FROM palito.push_devices WHERE user_id=${p.userId}::uuid
        AND encode(sha256(convert_to(token,'UTF8')), 'hex')=${handle}`;
      return { enabled: false };
    });
  }
  async areas(p: AccountPrincipal) {
    if (!this.config.AREA_ALERTS_ENABLED && !this.config.PARTNERSHIPS_ENABLED)
      throw new ServiceUnavailableException();
    const [current] = await this.db.prisma.$queryRaw<
      Array<{ area: string; version: number }>
    >`
      SELECT area,version FROM palito.local_areas WHERE user_id=${p.userId}::uuid`;
    return { items: areas, current: current ?? null };
  }
  setArea(p: AccountPrincipal, key: string | undefined, d: AreaDto) {
    if (!this.config.AREA_ALERTS_ENABLED && !this.config.PARTNERSHIPS_ENABLED)
      throw new ServiceUnavailableException();
    const area = areas.find((a) => a.code === d.area);
    if (!area) throw new BadRequestException();
    return this.command(p, key, "area.set", d, async (tx) => {
      const count =
        d.version === 0
          ? await tx.$executeRaw`INSERT INTO palito.local_areas(user_id,area,district)
          VALUES (${p.userId}::uuid,${area.code},${area.district}) ON CONFLICT DO NOTHING`
          : await tx.$executeRaw`UPDATE palito.local_areas SET area=${area.code},district=${area.district},version=version+1
          WHERE user_id=${p.userId}::uuid AND version=${d.version}`;
      if (!count) throw new ConflictException();
      return { version: d.version + 1 };
    });
  }
  async warnings(p: AccountPrincipal) {
    if (!this.config.AREA_ALERTS_ENABLED)
      throw new ServiceUnavailableException();
    const items = await this.db.prisma.$queryRaw`
      SELECT o.id,o.area,o.district,o.district_wide AS "districtWide",o.vet_id=${p.userId}::uuid AS mine,
        r.state,r.version,r.species,r.disease,r.precaution,r.severity,r.issued_at AS "issuedAt"
      FROM palito.outbreaks o
      JOIN LATERAL (SELECT * FROM palito.outbreak_revisions WHERE outbreak_id=o.id ORDER BY version DESC LIMIT 1) r ON true
      LEFT JOIN palito.local_areas a ON a.user_id=${p.userId}::uuid
      WHERE o.vet_id=${p.userId}::uuid OR (o.district=a.district AND (o.district_wide OR o.area=a.area))
      ORDER BY r.issued_at DESC LIMIT 100`;
    return { items };
  }
  publishWarning(
    p: AccountPrincipal,
    key: string | undefined,
    d: WarningDto,
    id?: string,
    version = 0,
  ) {
    if (!this.config.AREA_ALERTS_ENABLED)
      throw new ServiceUnavailableException();
    const area = areas.find((a) => a.code === d.area);
    const closed = ["resolved", "withdrawn"].includes(d.state);
    if (!area || (!id && closed)) throw new BadRequestException();
    return this.command(
      p,
      key,
      "warning.publish",
      { id: id ?? null, version, d },
      async (tx) => {
        await this.vet(tx, p);
        const uuid = id ?? randomUUID();
        if (id) {
          const [before] = await tx.$queryRaw<
            Array<{ version: number; state: string }>
          >`
          SELECT r.version,r.state FROM palito.outbreaks o JOIN palito.outbreak_revisions r ON o.id=r.outbreak_id
          WHERE o.id=${id}::uuid AND o.vet_id=${p.userId}::uuid AND o.area=${d.area}
          AND o.district_wide=${d.districtWide} ORDER BY r.version DESC LIMIT 1`;
          if (!before) throw new NotFoundException();
          if (
            before.version !== version ||
            ["resolved", "withdrawn"].includes(before.state)
          )
            throw new ConflictException();
        } else {
          await tx.$executeRaw`INSERT INTO palito.outbreaks(id,vet_id,area,district,district_wide)
          VALUES (${uuid}::uuid,${p.userId}::uuid,${area.code},${area.district},${d.districtWide})`;
        }
        const inserted =
          await tx.$executeRaw`INSERT INTO palito.outbreak_revisions
        (outbreak_id,version,state,disease,species,severity,precaution,private_finding)
        VALUES (${uuid}::uuid,${version + 1},${d.state},${d.disease},${d.species},${d.severity},${d.precaution},${d.finding.trim()})
        ON CONFLICT DO NOTHING`;
        if (!inserted) throw new ConflictException();
        await tx.auditEvent.create({
          data: {
            actorId: p.userId,
            actorKind: "USER",
            action: "WARNING_REVISION",
            targetKind: "OUTBREAK",
            targetId: uuid,
            metadata: { version: version + 1, state: d.state },
          },
        });
        await tx.$executeRaw`INSERT INTO palito.outbox_events(topic,dedupe_key,aggregate_kind,aggregate_id,payload)
        SELECT ${closed ? "AREA_CLOSED" : "AREA_WARNING"}, ${"warning:" + uuid + ":" + (version + 1) + ":"}||a.user_id::text,
          'outbreak',${uuid}::uuid,jsonb_build_object('recipientId',a.user_id,'linkKind','outbreak','linkId',${uuid}::uuid)
        FROM palito.local_areas a JOIN palito.users u ON a.user_id=u.id
        WHERE u.status='ACTIVE' AND a.district=${area.district} AND (${d.districtWide} OR a.area=${area.code})
        ON CONFLICT DO NOTHING`;
        return { id: uuid, version: version + 1 };
      },
    );
  }
  async vaccineSchedule(p: AccountPrincipal) {
    if (!this.config.VACCINES_ENABLED) throw new ServiceUnavailableException();
    const items = await this.db.prisma.$queryRaw`
      SELECT a.id,a.name,v.vaccine,m.due_at AS due FROM palito.care_reminders m
      JOIN palito.vaccine_entries v ON v.record_id=m.record_id
      JOIN palito.animals a ON a.id=m.animal_id
      WHERE a.owner_id=${p.userId}::uuid AND m.owner_id=a.owner_id AND m.enabled AND a.status='ACTIVE'
      ORDER BY m.due_at LIMIT 100`;
    return { items };
  }
  reportVaccine(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    d: VaccineReportDto,
  ) {
    if (!this.config.VACCINES_ENABLED) throw new ServiceUnavailableException();
    return this.command(p, key, `animal.vaccine:${id}`, d, async (tx) => {
      await this.lock(tx, id);
      const animal = await this.patient(tx, p, id, true);
      if (animal.status !== "ACTIVE") throw new ConflictException();
      let given: Date;
      try {
        given = dateOnly(d.administeredOn);
      } catch {
        throw new BadRequestException();
      }
      if (given < animal.birthDate || given.getTime() > Date.now() + 21600000)
        throw new BadRequestException();
      const record = await tx.healthRecord.create({
        data: {
          animalId: id,
          authorId: p.userId,
          kind: "observation",
          source: "FARMER",
          note: "Self-reported vaccination: " + d.vaccine.trim(),
        },
      });
      await tx.$executeRaw`INSERT INTO palito.vaccine_entries(record_id,animal_id,vaccine,administered_on)
        VALUES (${record.id}::uuid,${id}::uuid,${d.vaccine.trim()},${d.administeredOn}::date)`;
      await this.event(tx, p, id, "OBSERVATION_RECORDED", {
        recordId: record.id,
      });
      return { id: record.id };
    });
  }
  vaccineVisit(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
    d: VaccineVisitDto,
  ) {
    if (!this.config.VACCINES_ENABLED) throw new ServiceUnavailableException();
    return this.command(
      p,
      key,
      `consultation.complete:${id}`,
      { version, vaccineVisit: d },
      async (tx) => {
        const before = await tx.appointment.findUnique({ where: { id } });
        if (!before) throw new NotFoundException();
        await this.lock(tx, before.animalId);
        await this.vet(tx, p);
        const row = await this.appointment(tx, p, id);
        if (row.vetId !== p.userId) throw new NotFoundException();
        const animalId = row.animalId;
        await this.patient(tx, p, animalId);
        if (
          !(await tx.careGrant.findFirst({
            where: {
              appointmentId: id,
              farmerId: row.farmerId,
              revokedAt: null,
              expiresAt: { gt: new Date() },
            },
          }))
        )
          throw new NotFoundException();
        const due = d.nextDue ? instant(d.nextDue) : null;
        if (
          (!due && !d.administered) ||
          (due &&
            (due.getTime() <= Date.now() ||
              due.getTime() > Date.now() + 366 * 86400000))
        )
          throw new BadRequestException();
        const changed = await tx.appointment.updateMany({
          where: { id, version, status: "IN_PROGRESS" },
          data: { status: "COMPLETED", version: { increment: 1 } },
        });
        if (!changed.count) throw new ConflictException();
        const vaccine = d.vaccine.trim();
        const record = await tx.healthRecord.create({
          data: {
            animalId,
            appointmentId: id,
            authorId: p.userId,
            vetId: p.userId,
            source: "VET",
            signedAt: new Date(),
            kind: d.administered ? "vaccination" : "observation",
            note: (d.administered ? "Administered: " : "Scheduled: ") + vaccine,
          },
        });
        await tx.$executeRaw`UPDATE palito.care_reminders m SET enabled=false,version=m.version+1
        FROM palito.vaccine_entries v WHERE m.record_id=v.record_id AND v.animal_id=${animalId}::uuid
          AND lower(v.vaccine)=lower(${vaccine}) AND m.enabled`;
        await tx.$executeRaw`INSERT INTO palito.vaccine_entries(record_id,animal_id,vaccine,administered_on,next_due)
        VALUES (${record.id}::uuid,${animalId}::uuid,${vaccine},
          CASE WHEN ${d.administered} THEN (now() AT TIME ZONE 'Asia/Dhaka')::date END,${due}::timestamptz)`;
        if (due)
          await tx.careReminder.create({
            data: {
              animalId,
              ownerId: row.farmerId,
              recordId: record.id,
              dueAt: due,
            },
          });
        await this.event(tx, p, animalId, "CONSULTATION_COMPLETED", {
          appointmentId: id,
          recordId: record.id,
        });
        await OutboxWorkerService.enqueue(tx, {
          topic: "VACCINE_UPDATED",
          dedupeKey: "vaccine:" + record.id,
          aggregateKind: "animal",
          aggregateId: animalId,
          payload: {
            recipientId: row.farmerId,
            linkKind: "animal",
            linkId: animalId,
          },
        });
        return { id, recordId: record.id, version: version + 1 };
      },
    );
  }
  observation(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    note: string,
  ) {
    return this.command(
      p,
      key,
      `animal.observation:${id}`,
      { note },
      async (tx) => {
        await this.lock(tx, id);
        const animal = await this.patient(tx, p, id, true);
        if (animal.status !== "ACTIVE") throw new ConflictException();
        const record = await tx.healthRecord.create({
          data: {
            animalId: id,
            authorId: p.userId,
            source: "FARMER",
            kind: "observation",
            note: note.trim(),
          },
        });
        await this.event(tx, p, id, "OBSERVATION_RECORDED", {
          recordId: record.id,
        });
        return { id: record.id };
      },
    );
  }
  async vets(q: VetsPageDto) {
    const paging = pageInput(q);
    const rows = await this.db.prisma.user.findMany({
      where: {
        status: "ACTIVE",
        ...(q.search
          ? {
              displayName: { contains: q.search, mode: "insensitive" as const },
            }
          : {}),
        vetCredential: {
          status: "VERIFIED",
          ...(q.district || q.species
            ? {
                profile: {
                  ...(q.district
                    ? {
                        district: {
                          equals: q.district,
                          mode: "insensitive" as const,
                        },
                      }
                    : {}),
                  ...(q.species ? { species: { has: q.species } } : {}),
                },
              }
            : {}),
        },
        memberships: {
          some: {
            role: "VET",
            status: "ACTIVE",
            organization: { kind: "CLINIC", status: "ACTIVE" },
          },
        },
        ...paging.where,
      },
      select: {
        id: true,
        displayName: true,
        createdAt: true,
        vetCredential: {
          select: {
            profile: { select: { district: true, species: true, bio: true } },
          },
        },
      },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      take: paging.limit + 1,
    });
    return page(
      rows.map(({ vetCredential, ...row }) => ({
        ...row,
        professional: vetCredential?.profile ?? null,
      })),
      paging.limit,
    );
  }
  async professional(id: string) {
    const row = await this.db.prisma.user.findFirst({
      where: {
        id,
        status: "ACTIVE",
        vetCredential: { status: "VERIFIED" },
        memberships: {
          some: {
            role: "VET",
            status: "ACTIVE",
            organization: { kind: "CLINIC", status: "ACTIVE" },
          },
        },
      },
      select: {
        id: true,
        displayName: true,
        vetCredential: {
          select: {
            profile: {
              select: {
                district: true,
                species: true,
                bio: true,
                version: true,
              },
            },
          },
        },
      },
    });
    if (!row) throw new NotFoundException();
    return {
      id: row.id,
      displayName: row.displayName,
      credentialStatus: "VERIFIED",
      professional: row.vetCredential?.profile ?? null,
    };
  }
  profile(
    p: AccountPrincipal,
    key: string | undefined,
    version: number,
    d: VetProfileDto,
  ) {
    return this.command(p, key, "vet.profile", { version, d }, async (tx) => {
      await this.vet(tx, p);
      await tx.$queryRaw`SELECT user_id FROM palito.vet_credentials WHERE user_id=${p.userId}::uuid FOR UPDATE`;
      const before = await tx.vetProfile.findUnique({
        where: { vetId: p.userId },
      });
      if ((before?.version ?? 0) !== version) throw new ConflictException();
      const data = {
        district: d.district.trim(),
        species: [...new Set(d.species)],
        bio: d.bio.trim(),
        version: version + 1,
      };
      await tx.vetProfile.upsert({
        where: { vetId: p.userId },
        create: { vetId: p.userId, ...data },
        update: data,
      });
      return { version: version + 1 };
    });
  }

  async slots(vetId: string) {
    const vet = await this.db.prisma.vetCredential.findFirst({
      where: {
        userId: vetId,
        status: "VERIFIED",
        user: {
          status: "ACTIVE",
          memberships: {
            some: {
              role: "VET",
              status: "ACTIVE",
              organization: { status: "ACTIVE" },
            },
          },
        },
      },
    });
    if (!vet) throw new NotFoundException();
    return json({
      items: await this.db.prisma.vetSlot.findMany({
        where: { vetId, status: "OPEN", startsAt: { gt: new Date() } },
        select: { id: true, startsAt: true, endsAt: true },
        orderBy: { startsAt: "asc" },
        take: 100,
      }),
    });
  }
  async schedule(p: AccountPrincipal, after?: string) {
    return this.db.prisma.$transaction(async (tx) => {
      await this.vet(tx, p);
      const now = new Date();
      const version = (await tx.vetSchedule.findUnique({ where: { vetId: p.userId } }))?.version ?? 0;
      const slots = await tx.vetSlot.findMany({
        where: {
          vetId: p.userId,
          OR: [{ status: "OPEN", startsAt: { gt: now } }, { status: "BOOKED", endsAt: { gt: now } }],
          ...(after ? { startsAt: { gt: instant(after) } } : {}),
        },
        orderBy: { startsAt: "asc" },
        take: 101,
      });
      return json({
        version, items: slots.slice(0, 100),
        nextAfter: slots.length > 100 ? slots[99]!.startsAt : null,
      });
    });
  }
  availability(
    p: AccountPrincipal,
    key: string | undefined,
    version: number,
    starts: string[],
    action: "replace" | "add" | "withdraw" = "replace",
  ) {
    if (action !== "replace" && !starts.length) throw new BadRequestException();
    const dates = starts.map(instant);
    const now = Date.now();
    if (
      dates.some(
        (d) =>
          d.getTime() <= now ||
          d.getTime() > now + 90 * 86400000 ||
          d.getUTCSeconds() !== 0 ||
          d.getUTCMilliseconds() !== 0,
      )
    )
      throw new BadRequestException();
    dates.sort((a, b) => a.getTime() - b.getTime());
    if (
      dates.some(
        (d, i) => i > 0 && d.getTime() - dates[i - 1]!.getTime() < 1800000,
      )
    )
      throw new ConflictException();
    return this.command(
      p,
      key,
      "vet.availability",
      action === "replace" ? { version, starts } : { version, starts, action },
      async (tx) => {
        await this.vet(tx, p);
        await tx.$queryRaw`SELECT user_id FROM palito.vet_credentials WHERE user_id=${p.userId}::uuid FOR UPDATE`;
        const schedule = await tx.vetSchedule.upsert({
          where: { vetId: p.userId },
          create: { vetId: p.userId },
          update: {},
        });
        if (schedule.version !== version) throw new ConflictException();
        if (action !== "add") {
          const changed = await tx.vetSlot.updateMany({
            where: { vetId: p.userId, status: "OPEN",
              ...(action === "withdraw" ? { startsAt: { in: dates } } : {}) },
            data: { status: "WITHDRAWN" },
          });
          if (action === "withdraw" && changed.count !== dates.length) throw new ConflictException();
        }
        for (const date of action === "withdraw" ? [] : dates) {
          const end = new Date(date.getTime() + 1800000);
          if (action === "add" && await tx.vetSlot.findFirst({
            where: { vetId: p.userId, status: { in: ["OPEN", "BOOKED"] },
              startsAt: { lt: end }, endsAt: { gt: date } }, select: { id: true },
          })) throw new ConflictException();
          const existing = await tx.vetSlot.findUnique({
            where: {
              vetId_startsAt_endsAt: {
                vetId: p.userId,
                startsAt: date,
                endsAt: end,
              },
            },
          });
          if (existing?.status === "BOOKED") continue;
          await tx.vetSlot.upsert({
            where: {
              vetId_startsAt_endsAt: {
                vetId: p.userId,
                startsAt: date,
                endsAt: end,
              },
            },
            create: { vetId: p.userId, startsAt: date, endsAt: end },
            update: { status: "OPEN" },
          });
        }
        await tx.vetSchedule.update({
          where: { vetId: p.userId },
          data: { version: { increment: 1 } },
        });
        return { version: version + 1 };
      },
    );
  }
  private async urgentCriteria(
    tx: Tx, p: AccountPrincipal, animal: { farmId: string; species: string },
  ): Promise<Prisma.VetSlotWhereInput> {
    const farm = await tx.farm.findFirst({
      where: { id: animal.farmId, ownerId: p.userId }, select: { district: true },
    });
    if (!farm) throw new NotFoundException();
    const now = new Date();
    return {
      status: "OPEN",
      startsAt: { gt: now, lte: new Date(now.getTime() + urgentWindowMinutes * 60_000) },
      vetId: { not: p.userId },
      vet: {
        status: "VERIFIED",
        user: {
          status: "ACTIVE",
          memberships: { some: {
            role: "VET", status: "ACTIVE", organization: { kind: "CLINIC", status: "ACTIVE" },
          } },
        },
        profile: {
          district: { equals: farm.district.trim(), mode: "insensitive" },
          species: { has: animal.species },
        },
      },
    };
  }

  async urgentSlots(p: AccountPrincipal, animalId: string) {
    if (!this.config.HEALTHCARE_NO_CHARGE_PILOT) throw new ServiceUnavailableException();
    return this.db.prisma.$transaction(async tx => {
      const animal = await this.patient(tx, p, animalId, true);
      if (animal.status !== "ACTIVE") throw new ConflictException();
      const slots = await tx.vetSlot.findMany({
        where: await this.urgentCriteria(tx, p, animal),
        select: { id: true, startsAt: true, endsAt: true, vet: { select: {
          user: { select: { displayName: true } }, profile: { select: { district: true } },
        } } },
        orderBy: [{ startsAt: "asc" }, { id: "asc" }],
        take: 25,
      });
      return json({ windowMinutes: urgentWindowMinutes,
        items: slots.map(({ vet, ...slot }) => ({
          ...slot, vetName: vet.user.displayName, district: vet.profile?.district,
        })),
      });
    });
  }

  async book(p: AccountPrincipal, key: string | undefined, d: BookingDto) {
    if (!this.config.HEALTHCARE_NO_CHARGE_PILOT)
      throw new ServiceUnavailableException();
    if (d.urgent && d.mode !== "visit") throw new BadRequestException();
    return this.command(p, key, "appointment.book", d, async (tx) => {
      await this.lock(tx, d.animalId);
      const animal = await this.patient(tx, p, d.animalId, true);
      if (animal.status !== "ACTIVE") throw new ConflictException();
      await tx.$queryRaw`SELECT id FROM palito.vet_slots WHERE id=${d.slotId}::uuid FOR UPDATE`;
      const slot = await tx.vetSlot.findFirst({
        where: { id: d.slotId, ...(d.urgent ? await this.urgentCriteria(tx, p, animal) : {}) },
      });
      if (
        !slot ||
        slot.status !== "OPEN" ||
        slot.startsAt.getTime() <= Date.now()
      )
        throw new ConflictException();
      if (
        !(await tx.vetCredential.findFirst({
          where: {
            userId: slot.vetId,
            status: "VERIFIED",
            user: {
              status: "ACTIVE",
              memberships: {
                some: {
                  role: "VET",
                  status: "ACTIVE",
                  organization: { status: "ACTIVE" },
                },
              },
            },
          },
        }))
      )
        throw new NotFoundException();
      const appointment = await tx.appointment.create({
        data: {
          animalId: animal.id,
          farmId: animal.farmId,
          farmerId: p.userId,
          vetId: slot.vetId,
          slotId: slot.id,
          startsAt: slot.startsAt,
          endsAt: slot.endsAt,
          mode: d.mode,
          urgent: d.urgent === true,
          reason: d.reason.trim(),
        },
      });
      await tx.vetSlot.update({
        where: { id: slot.id },
        data: { status: "BOOKED" },
      });
      await tx.careGrant.create({
        data: {
          appointmentId: appointment.id,
          farmerId: p.userId,
          consentVersion: d.consentVersion,
          expiresAt: new Date(slot.endsAt.getTime() + 72 * 3600000),
        },
      });
      await this.event(tx, p, animal.id, "APPOINTMENT_REQUESTED", {
        appointmentId: appointment.id,
      });
      await OutboxWorkerService.enqueue(tx, {
        topic: d.urgent ? "URGENT_VISIT_REQUESTED" : "APPOINTMENT_BOOKED",
        dedupeKey: `appointment-booked:${appointment.id}`,
        aggregateKind: "appointment",
        aggregateId: appointment.id,
        payload: {
          recipientId: slot.vetId,
          linkKind: "appointment",
          linkId: appointment.id,
        },
      });
      return {
        id: appointment.id,
        version: 1,
        payment: { mode: "NO_CHARGE_PILOT", amountMinor: "0", currency: "BDT" },
      };
    });
  }
  async appointments(p: AccountPrincipal, q: PageDto) {
    const paging = pageInput(q);
    let after = Prisma.empty;
    if (q.cursor) {
      const [time, id] = JSON.parse(
        Buffer.from(q.cursor, "base64url").toString(),
      );
      after = Prisma.sql`AND (a.created_at,a.id)>(${new Date(time)}::timestamptz,${id}::uuid)`;
    }
    const isVet = p.memberships.some((m) => m.role === "VET");
    const ids = await this.db.prisma.$queryRaw<
      { id: string }[]
    >(Prisma.sql`SELECT a.id FROM palito.appointments a JOIN palito.animals n ON n.id=a.animal_id
   WHERE ((a.farmer_id=${p.userId}::uuid AND n.owner_id=${p.userId}::uuid) OR
    (${isVet} AND a.vet_id=${p.userId}::uuid AND n.owner_id=a.farmer_id AND a.status NOT IN ('CANCELLED','REJECTED')
     AND EXISTS(SELECT 1 FROM palito.care_grants g WHERE g.appointment_id=a.id AND g.farmer_id=n.owner_id AND g.revoked_at IS NULL AND g.expires_at>CURRENT_TIMESTAMP)
     AND EXISTS(SELECT 1 FROM palito.vet_credentials v JOIN palito.users u ON u.id=v.user_id JOIN palito.memberships m ON m.user_id=u.id JOIN palito.organizations o ON o.id=m.organization_id WHERE v.user_id=a.vet_id AND v.status='VERIFIED' AND u.status='ACTIVE' AND m.role='VET' AND m.status='ACTIVE' AND o.status='ACTIVE')))
     ${after} ORDER BY a.created_at,a.id LIMIT ${paging.limit + 1}`);
    const rows = await this.db.prisma.appointment.findMany({
      where: { id: { in: ids.map((r) => r.id) } },
      orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      include: visitDetails,
    });
    return page(rows.map(publicVisit), paging.limit);
  }
  async appointmentDetail(p: AccountPrincipal, id: string) {
    return json(await this.db.prisma.$transaction(async (tx) => {
      const visit = await this.appointment(tx, p, id);
      // Keep authorization and the displayed details in one snapshot. A transaction has one connection.
      const animal = await tx.animal.findUniqueOrThrow({ where: { id: visit.animalId }, ...visitDetails.animal });
      const farmer = await tx.user.findUniqueOrThrow({ where: { id: visit.farmerId }, ...visitDetails.farmer });
      const clinician = await tx.user.findUniqueOrThrow({ where: { id: visit.vetId }, ...visitDetails.vet.select.user });
      const grant = await tx.careGrant.findUnique({ where: { appointmentId: id }, ...visitDetails.grant });
      return publicVisit({ ...visit, animal, farmer, vet: { user: clinician }, grant });
    }, { isolationLevel: "RepeatableRead" }));
  }
  decision(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
    d: DecisionDto,
  ) {
    return this.command(
      p,
      key,
      `appointment.decision:${id}`,
      { version, d },
      async (tx) => {
        const before = await tx.appointment.findUnique({ where: { id } });
        if (!before) throw new NotFoundException();
        await this.lock(tx, before.animalId);
        await this.vet(tx, p);
        const row = await this.appointment(tx, p, id);
        if (row.vetId !== p.userId) throw new NotFoundException();
        if (row.status !== "REQUESTED") throw new ConflictException();
        if (row.urgent && d.decision === "accept" && row.endsAt.getTime() <= Date.now()) throw new ConflictException();
        const changed = await tx.appointment.updateMany({
          where: { id, version, status: "REQUESTED" },
          data: {
            status: d.decision === "accept" ? "ACCEPTED" : "REJECTED",
            decisionNote: d.note.trim(),
            version: { increment: 1 },
          },
        });
        if (!changed.count) throw new ConflictException();
        if (d.decision === "reject") {
          if (row.slotId)
            await tx.vetSlot.update({
              where: { id: row.slotId },
              data: { status: "OPEN" },
            });
          await tx.careGrant.updateMany({
            where: { appointmentId: id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        }
        await this.event(tx, p, row.animalId, "APPOINTMENT_DECIDED", {
          appointmentId: id,
          decision: d.decision,
        });
        await OutboxWorkerService.enqueue(tx, {
          topic:
            d.decision === "accept"
              ? "APPOINTMENT_ACCEPTED"
              : "APPOINTMENT_REJECTED",
          dedupeKey: `appointment-decided:${id}:${version + 1}`,
          aggregateKind: "appointment",
          aggregateId: id,
          payload: {
            recipientId: row.farmerId,
            linkKind: "appointment",
            linkId: id,
          },
        });
        return { id, version: version + 1 };
      },
    );
  }
  cancel(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
    reason: string,
  ) {
    return this.command(
      p,
      key,
      `appointment.cancel:${id}`,
      { version, reason },
      async (tx) => {
        const before = await tx.appointment.findUnique({ where: { id } });
        if (!before) throw new NotFoundException();
        await this.lock(tx, before.animalId);
        const row = await this.appointment(tx, p, id);
        if (row.vetId === p.userId) await this.vet(tx, p);
        if (!["REQUESTED", "ACCEPTED"].includes(row.status))
          throw new ConflictException();
        const changed = await tx.appointment.updateMany({
          where: { id, version, status: { in: ["REQUESTED", "ACCEPTED"] } },
          data: {
            status: "CANCELLED",
            decisionNote: reason.trim(),
            version: { increment: 1 },
          },
        });
        if (!changed.count) throw new ConflictException();
        if (row.slotId)
          await tx.vetSlot.update({
            where: { id: row.slotId },
            data: { status: "OPEN" },
          });
        await tx.careGrant.updateMany({
          where: { appointmentId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await this.event(tx, p, row.animalId, "APPOINTMENT_CANCELLED", {
          appointmentId: id,
        });
        await OutboxWorkerService.enqueue(tx, {
          topic: "APPOINTMENT_CANCELLED",
          dedupeKey: `appointment-cancelled:${id}:${version + 1}`,
          aggregateKind: "appointment",
          aggregateId: id,
          payload: {
            recipientId: row.farmerId === p.userId ? row.vetId : row.farmerId,
            linkKind: "appointment",
            linkId: id,
          },
        });
        return { id, version: version + 1 };
      },
    );
  }
  reschedule(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
    slotId: string,
  ) {
    return this.command(
      p,
      key,
      `appointment.reschedule:${id}`,
      { version, slotId },
      async (tx) => {
        const before = await tx.appointment.findUnique({ where: { id } });
        if (!before) throw new NotFoundException();
        await this.lock(tx, before.animalId);
        const row = await this.appointment(tx, p, id, true);
        if (!["REQUESTED", "ACCEPTED"].includes(row.status))
          throw new ConflictException();
        const lockIds = [row.slotId, slotId]
          .filter((v): v is string => !!v)
          .sort();
        for (const sid of lockIds)
          await tx.$queryRaw`SELECT id FROM palito.vet_slots WHERE id=${sid}::uuid FOR UPDATE`;
        const next = await tx.vetSlot.findUnique({ where: { id: slotId } });
        if (
          !next ||
          next.status !== "OPEN" ||
          next.vetId !== row.vetId ||
          next.startsAt.getTime() <= Date.now()
        )
          throw new ConflictException();
        const changed = await tx.appointment.updateMany({
          where: { id, version },
          data: {
            slotId,
            startsAt: next.startsAt,
            endsAt: next.endsAt,
            urgent: false,
            status: "REQUESTED",
            version: { increment: 1 },
          },
        });
        if (!changed.count) throw new ConflictException();
        if (row.slotId)
          await tx.vetSlot.update({
            where: { id: row.slotId },
            data: { status: "OPEN" },
          });
        await tx.vetSlot.update({
          where: { id: slotId },
          data: { status: "BOOKED" },
        });
        const grant = await tx.careGrant.findUniqueOrThrow({
          where: { appointmentId: id },
        });
        if (grant.revokedAt || grant.expiresAt.getTime() <= Date.now()) throw new ConflictException();
        await tx.careGrant.update({
          where: { appointmentId: id },
          data: { expiresAt: new Date(next.endsAt.getTime() + 72 * 3600000) },
        });
        await this.event(tx, p, row.animalId, "APPOINTMENT_RESCHEDULED", {
          appointmentId: id,
        });
        return { id, version: version + 1 };
      },
    );
  }
  withdraw(p: AccountPrincipal, id: string, key: string | undefined) {
    return this.command(
      p,
      key,
      `appointment.withdraw:${id}`,
      {},
      async (tx) => {
        const before = await tx.appointment.findUnique({ where: { id } });
        if (!before) throw new NotFoundException();
        await this.lock(tx, before.animalId);
        const row = await this.appointment(tx, p, id, true);
        await tx.careGrant.updateMany({
          where: { appointmentId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
        await this.event(tx, p, row.animalId, "CONSENT_WITHDRAWN", {
          appointmentId: id,
        });
        return { revoked: true };
      },
    );
  }
  start(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
  ) {
    return this.command(
      p,
      key,
      `consultation.start:${id}`,
      { version },
      async (tx) => {
        const before = await tx.appointment.findUnique({ where: { id } });
        if (!before) throw new NotFoundException();
        await this.lock(tx, before.animalId);
        await this.vet(tx, p);
        const row = await this.appointment(tx, p, id);
        if (row.vetId !== p.userId) throw new NotFoundException();
        if (row.status !== "ACCEPTED")
          throw new ConflictException(
            "Only accepted appointments can be started.",
          );
        if (Date.now() < row.startsAt.getTime() - 24 * 3600000)
          throw new ConflictException(
            "Consultations can be started up to 24 hours before the scheduled time.",
          );
        if (Date.now() > row.endsAt.getTime() + 72 * 3600000)
          throw new ConflictException(
            "This appointment window has expired.",
          );
        const changed = await tx.appointment.updateMany({
          where: { id, version, status: "ACCEPTED" },
          data: { status: "IN_PROGRESS", version: { increment: 1 } },
        });
        if (!changed.count) throw new ConflictException();
        await this.event(tx, p, row.animalId, "CONSULTATION_STARTED", {
          appointmentId: id,
        });
        return { id, consultationId: id, version: version + 1 };
      },
    );
  }
  complete(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
    d: CompletionDto,
  ) {
    return this.command(
      p,
      key,
      `consultation.complete:${id}`,
      { version, d },
      async (tx) => {
        const before = await tx.appointment.findUnique({ where: { id } });
        if (!before) throw new NotFoundException();
        await this.lock(tx, before.animalId);
        await this.vet(tx, p);
        const row = await this.appointment(tx, p, id);
        if (row.vetId !== p.userId) throw new NotFoundException();
        if (row.status !== "IN_PROGRESS") throw new ConflictException();
        const changed = await tx.appointment.updateMany({
          where: { id, version, status: "IN_PROGRESS" },
          data: { status: "COMPLETED", version: { increment: 1 } },
        });
        if (!changed.count) throw new ConflictException();
        const record = await tx.healthRecord.create({
          data: {
            animalId: row.animalId,
            authorId: p.userId,
            vetId: p.userId,
            appointmentId: id,
            source: "VET",
            kind: d.kind ?? "checkup",
            note: d.diagnosis.trim(),
            signedAt: new Date(),
          },
        });
        const prescription = await tx.prescription.create({
          data: {
            recordId: record.id,
            animalId: row.animalId,
            vetId: p.userId,
            advice: d.advice.trim(),
            items: {
              create: d.medicines.map((m) => ({
                medicineName: m.name.trim(),
                dose: m.dose.trim(),
                frequency: m.frequency.trim(),
                days: m.days,
              })),
            },
          },
        });
        await tx.prescription.update({
          where: { id: prescription.id },
          data: { signedAt: new Date() },
        });
        if (d.followUpAt) {
          const due = instant(d.followUpAt);
          if (
            due.getTime() <= Date.now() ||
            due.getTime() > Date.now() + 366 * 86400000
          )
            throw new BadRequestException();
          await tx.careReminder.create({
            data: {
              animalId: row.animalId,
              ownerId: row.farmerId,
              recordId: record.id,
              dueAt: due,
            },
          });
        }
        await this.event(tx, p, row.animalId, "CONSULTATION_COMPLETED", {
          appointmentId: id,
          recordId: record.id,
          prescriptionId: prescription.id,
        });
        await OutboxWorkerService.enqueue(tx, {
          topic: "CONSULTATION_COMPLETED",
          dedupeKey: `consultation-completed:${id}`,
          aggregateKind: "prescription",
          aggregateId: prescription.id,
          payload: {
            recipientId: row.farmerId,
            linkKind: "prescription",
            linkId: prescription.id,
          },
        });
        return {
          id,
          version: version + 1,
          recordId: record.id,
          prescriptionId: prescription.id,
        };
      },
    );
  }
  async prescriptions(p: AccountPrincipal, q: PageDto) {
    const { limit, after } = pageInput(q);
    return this.db.prisma.$transaction(async (tx) => {
      const isVet = p.memberships.some(
        (membership) => membership.role === "VET",
      );
      if (isVet) await this.vet(tx, p);
      const cursor = after
        ? Prisma.sql`AND (rx.created_at, rx.id) > (${after.createdAt}, ${after.id}::uuid)`
        : Prisma.empty;
      const rows = await tx.$queryRaw<
        {
          id: string;
          createdAt: Date;
          signedAt: Date;
          animalName: string;
          animalTag: string;
        }[]
      >`
        SELECT rx.id, rx.created_at AS "createdAt", rx.signed_at AS "signedAt",
               animal.name AS "animalName", animal.tag AS "animalTag"
        FROM palito.prescriptions rx
        JOIN palito.animals animal ON animal.id = rx.animal_id
        WHERE rx.signed_at IS NOT NULL AND (
          animal.owner_id = ${p.userId}::uuid OR (
            ${isVet} AND rx.vet_id = ${p.userId}::uuid AND EXISTS (
              SELECT 1 FROM palito.care_grants grant_row
              JOIN palito.appointments visit ON visit.id = grant_row.appointment_id
              WHERE visit.animal_id = animal.id AND visit.vet_id = rx.vet_id
                AND visit.farmer_id = animal.owner_id AND grant_row.farmer_id = animal.owner_id
                AND visit.status NOT IN ('CANCELLED', 'REJECTED')
                AND grant_row.revoked_at IS NULL AND grant_row.expires_at > CURRENT_TIMESTAMP
            )
          )
        ) ${cursor}
        ORDER BY rx.created_at, rx.id
        LIMIT ${limit + 1}`;
      return page(rows, limit);
    });
  }
  async prescription(p: AccountPrincipal, id: string) {
    return this.db.prisma.$transaction(async (tx) => {
      const row = await tx.prescription.findUnique({
        where: { id },
        include: { items: true },
      });
      if (!row) throw new NotFoundException();
      await this.patient(tx, p, row.animalId);
      return json(row);
    });
  }
  amend(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    d: AmendmentDto,
  ) {
    return this.command(p, key, `record.amend:${id}`, d, async (tx) => {
      const row = await tx.healthRecord.findUnique({ where: { id } });
      if (!row) throw new NotFoundException();
      await this.lock(tx, row.animalId);
      await this.vet(tx, p);
      await this.patient(tx, p, row.animalId);
      if (row.source !== "VET" || row.vetId !== p.userId)
        throw new NotFoundException();
      const record = await tx.healthRecord.create({
        data: {
          animalId: row.animalId,
          authorId: p.userId,
          vetId: p.userId,
          appointmentId: row.appointmentId,
          source: "VET",
          kind: row.kind,
          note: d.note.trim(),
          amendsId: id,
          signedAt: new Date(),
        },
      });
      await this.event(tx, p, row.animalId, "CLINICAL_AMENDMENT", {
        recordId: record.id,
        amendsId: id,
        reason: d.reason,
      });
      return { id: record.id, amendsId: id };
    });
  }
  async reminderDetail(p: AccountPrincipal, id: string) {
    const row = await this.db.prisma.careReminder.findFirst({
      where: { id, ownerId: p.userId, animal: { ownerId: p.userId } },
      include: {
        animal: { select: { name: true, tag: true } },
        adherenceEvents: { orderBy: [{ recordedAt: "desc" }, { id: "desc" }], take: 5 },
      },
    });
    if (!row) throw new NotFoundException();
    return json(row);
  }

  async reminders(p: AccountPrincipal, q: PageDto = { limit: 25 }) {
    const { limit } = pageInput(q);
    let after = {};
    if (q.cursor) {
      const [time, id] = JSON.parse(
        Buffer.from(q.cursor, "base64url").toString(),
      );
      after = {
        OR: [
          { dueAt: { gt: new Date(time) } },
          { dueAt: new Date(time), id: { gt: id } },
        ],
      };
    }
    const rows = await this.db.prisma.careReminder.findMany({
      where: { ownerId: p.userId, animal: { ownerId: p.userId }, ...after },
      include: {
        adherenceEvents: {
          orderBy: [{ recordedAt: "desc" }, { id: "desc" }],
          take: 5,
        },
      },
      orderBy: [{ dueAt: "asc" }, { id: "asc" }],
      take: limit + 1,
    });
    const items = rows.slice(0, limit);
    const last = items.at(-1);
    return json({
      items,
      nextCursor:
        rows.length > limit && last
          ? Buffer.from(
              JSON.stringify([last.dueAt.toISOString(), last.id]),
            ).toString("base64url")
          : null,
      delivery: "OUTBOX_WORKER_M5",
    });
  }

  reminder(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    version: number,
    enabled: boolean,
  ) {
    return this.command(
      p,
      key,
      `reminder.edit:${id}`,
      { version, enabled },
      async (tx) => {
        const row = await tx.careReminder.findFirst({
          where: { id, ownerId: p.userId, animal: { ownerId: p.userId } },
        });
        if (!row) throw new NotFoundException();
        const result = await tx.careReminder.updateMany({
          where: { id, version },
          data: { enabled, version: { increment: 1 } },
        });
        if (!result.count) throw new ConflictException();
        return { id, version: version + 1, enabled };
      },
    );
  }
  async upload(p: AccountPrincipal, key: string | undefined, d: UploadDto) {
    return this.command(p, key, "file.upload", d, async (tx) => {
      const animal = await this.patient(tx, p, d.animalId);
      const file = await tx.privateFile.create({
        data: {
          animalId: d.animalId,
          uploaderId: p.userId,
          ownerAtUploadId: animal.ownerId,
          purpose: d.purpose,
          contentType: d.contentType,
          declaredBytes: d.sizeBytes,
          expiresAt: new Date(Date.now() + 15 * 60000),
        },
      });
      return {
        id: file.id,
        uploadPath: `/api/v1/files/${file.id}/content`,
        expiresAt: file.expiresAt,
      };
    });
  }
  async content(
    p: AccountPrincipal,
    id: string,
    contentType: string,
    bytes: Buffer,
  ) {
    const before = await this.db.prisma.privateFile.findFirst({
      where: {
        id,
        uploaderId: p.userId,
        status: "PENDING",
        expiresAt: { gt: new Date() },
      },
    });
    if (!before) throw new NotFoundException();
    await this.db.prisma.$transaction((tx) =>
      this.patient(tx, p, before.animalId),
    );
    if (
      !Buffer.isBuffer(bytes) ||
      bytes.length !== before.declaredBytes ||
      contentType !== before.contentType
    )
      throw new BadRequestException();
    let clean: Buffer;
    try {
      const image = sharp(bytes, {
        limitInputPixels: 20000000,
        failOn: "error",
      });
      const info = await image.metadata();
      if (
        !["png", "jpeg"].includes(info.format ?? "") ||
        `image/${info.format}` !== contentType
      )
        throw Error();
      clean = await image
        .rotate()
        .resize({
          width: 2048,
          height: 2048,
          fit: "inside",
          withoutEnlargement: true,
        })
        .png()
        .toBuffer();
      if (clean.length > 4194304) throw Error();
    } catch {
      throw new BadRequestException();
    }
    const hash = createHash("sha256").update(clean).digest("hex");
    await this.db.prisma.$transaction(async (tx) => {
      await this.lock(tx, before.animalId);
      const animal = await this.patient(tx, p, before.animalId);
      if (animal.ownerId !== before.ownerAtUploadId)
        throw new NotFoundException();
      const changed = await tx.privateFile.updateMany({
        where: {
          id,
          uploaderId: p.userId,
          status: "PENDING",
          expiresAt: { gt: new Date() },
        },
        data: {
          bytes: new Uint8Array(clean),
          sha256: hash,
          status: "QUARANTINED",
        },
      });
      if (!changed.count) throw new ConflictException();
    });
    return { id, sha256: hash, status: "QUARANTINED" };
  }
  fileComplete(
    p: AccountPrincipal,
    id: string,
    key: string | undefined,
    hash: string,
  ) {
    return this.command(p, key, `file.complete:${id}`, { hash }, async (tx) => {
      const file = await tx.privateFile.findFirst({
        where: {
          id,
          uploaderId: p.userId,
          status: "QUARANTINED",
          sha256: hash,
          expiresAt: { gt: new Date() },
        },
      });
      if (!file) throw new NotFoundException();
      await this.lock(tx, file.animalId);
      const animal = await this.patient(tx, p, file.animalId);
      if (animal.ownerId !== file.ownerAtUploadId)
        throw new NotFoundException();
      await tx.privateFile.update({ where: { id }, data: { status: "READY" } });
      if (this.config.PRIVATE_FILE_STORAGE === "s3") {
        await OutboxWorkerService.enqueue(tx, {
          topic: PRIVATE_FILE_STORE_TOPIC, dedupeKey: `private-file-store:${id}`,
          aggregateKind: "private_file", aggregateId: id, payload: {},
        });
      }
      await this.event(tx, p, file.animalId, "PRIVATE_FILE_READY", {
        fileId: id,
      });
      return { id, status: "READY" };
    });
  }
  private async canReadClaimEvidenceFile(
    tx: Tx,
    p: AccountPrincipal,
    fileId: string,
    animalId: string,
  ): Promise<boolean> {
    const links = await tx.claimEvidenceLink.findMany({
      where: { fileId, claim: { animalId } },
      include: { claim: true },
    });
    if (links.length === 0) return false;
    const insurerOrgIds = p.memberships
      .filter((m) => m.role === "INSURER_STAFF")
      .map((m) => m.organizationId);
    if (insurerOrgIds.length > 0) {
      const matchingOrgIds = links
        .map((l) => l.claim.insurerOrganizationId)
        .filter((orgId) => insurerOrgIds.includes(orgId));
      if (matchingOrgIds.length > 0) {
        const activeInsurer = await tx.membership.findFirst({
          where: {
            userId: p.userId,
            role: "INSURER_STAFF",
            status: "ACTIVE",
            organizationId: { in: matchingOrgIds },
            user: { status: "ACTIVE" },
            organization: { kind: "INSURER", status: "ACTIVE" },
          },
        });
        if (activeInsurer) return true;
      }
    }
    if (p.memberships.some((m) => m.role === "VET")) {
      await this.vet(tx, p);
      const claimIds = links.map((l) => l.claimId);
      const referral = await tx.claimReferralGrant.findFirst({
        where: {
          claimId: { in: claimIds },
          animalId,
          vetId: p.userId,
          status: "ACTIVE",
          expiresAt: { gt: new Date() },
        },
      });
      if (referral) return true;
    }
    return false;
  }

  private async fileAccess(tx: Tx, p: AccountPrincipal, id: string) {
    const file = await tx.privateFile.findUnique({ where: { id } });
    if (!file || (file.status !== "READY" && file.uploaderId !== p.userId))
      throw new NotFoundException();
    const animal = await tx.animal.findUnique({ where: { id: file.animalId } });
    if (!animal || animal.ownerId !== file.ownerAtUploadId)
      throw new NotFoundException();
    try {
      await this.patient(tx, p, file.animalId);
      return file;
    } catch (err) {
      if (
        file.status === "READY" &&
        (await this.canReadClaimEvidenceFile(tx, p, file.id, file.animalId))
      ) {
        return file;
      }
      throw err;
    }
  }
  async fileInfo(p: AccountPrincipal, id: string) {
    return this.db.prisma.$transaction(async (tx) => {
      const file = await this.fileAccess(tx, p, id);
      return json({
        id: file.id,
        status: file.status,
        sha256: file.sha256,
        purpose: file.purpose,
        expiresAt: file.expiresAt,
      });
    });
  }
  async download(p: AccountPrincipal, id: string) {
    const file = await this.db.prisma.$transaction(tx => this.fileAccess(tx, p, id));
    if (file.status !== "READY") throw new NotFoundException();
    const bytes = await this.readPrivateContent(file);
    if (file.objectKey) await this.db.prisma.$transaction(tx => this.fileAccess(tx, p, id));
    return bytes;
  }
  private async readPrivateContent(file: PrivateFileContent) {
    try {
      return await this.privateFiles.read(file);
    } catch {
      throw new ServiceUnavailableException("Private file storage is temporarily unavailable.");
    }
  }
}
