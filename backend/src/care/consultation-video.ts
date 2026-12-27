import {
  ConflictException, Controller, ForbiddenException, Get, Header, HttpCode, Inject,
  Injectable, NotFoundException, Param, ParseUUIDPipe, Post, Req, ServiceUnavailableException,
} from "@nestjs/common";
import { AccessToken, RoomServiceClient, TrackSource, TwirpError } from "livekit-server-sdk";
import { Prisma } from "../generated/prisma/client.js";
import type { AccountPrincipal } from "../identity/accounts.js";
import type { AuthRequest } from "../platform/auth.js";
import { APP_CONFIG, type AppConfig } from "../platform/config.js";
import { DatabaseService } from "../platform/database.js";

type Tx = Prisma.TransactionClient;
export const VIDEO_ROOM_CLOSED = "CONSULTATION_VIDEO_CLOSED";
const JOIN_TOKEN_SECONDS = 60;
const ROOM_JOIN_SCOPE = Prisma.sql`
  a.mode = 'video' AND a.status IN ('ACCEPTED', 'IN_PROGRESS')
  AND a.starts_at <= CURRENT_TIMESTAMP + INTERVAL '5 minutes'
  AND a.ends_at + INTERVAL '5 minutes' > CURRENT_TIMESTAMP
  AND n.owner_id = a.farmer_id AND n.status = 'ACTIVE'
  AND f.status = 'ACTIVE' AND v_user.status = 'ACTIVE' AND v.status = 'VERIFIED'
  AND g.farmer_id = a.farmer_id AND g.revoked_at IS NULL AND g.expires_at > CURRENT_TIMESTAMP
  AND EXISTS (
    SELECT 1 FROM palito.memberships m JOIN palito.organizations o ON o.id = m.organization_id
    WHERE m.user_id = a.vet_id AND m.role = 'VET' AND m.status = 'ACTIVE'
      AND o.kind = 'CLINIC' AND o.status = 'ACTIVE'
  )
`;
const APPOINTMENT_JOINS = Prisma.sql`
  JOIN palito.animals n ON n.id = a.animal_id
  JOIN palito.users f ON f.id = a.farmer_id
  JOIN palito.users v_user ON v_user.id = a.vet_id
  JOIN palito.vet_credentials v ON v.user_id = a.vet_id
  JOIN palito.care_grants g ON g.appointment_id = a.id
`;

const roomName = (id: string) => `palito-${id}`;
function roomService(config: AppConfig) {
  if (!config.LIVEKIT_URL || !config.LIVEKIT_API_KEY || !config.LIVEKIT_API_SECRET) {
    throw new Error("LIVEKIT_CREDENTIALS_REQUIRED");
  }
  const url = new URL(config.LIVEKIT_URL);
  url.protocol = "https:";
  return new RoomServiceClient(url.origin, config.LIVEKIT_API_KEY, config.LIVEKIT_API_SECRET, {
    requestTimeout: 4, failover: false,
  });
}

export async function closeIneligibleVideoRooms(db: DatabaseService, config: AppConfig) {
  await db.prisma.$executeRaw`
    UPDATE palito.consultation_video_rooms r SET closed_at = clock_timestamp()
    WHERE r.id IN (
      SELECT r.id FROM palito.consultation_video_rooms r
      WHERE r.closed_at IS NULL AND (
        ${config.CONSULTATION_VIDEO_PROVIDER !== "livekit"} OR r.closes_at <= CURRENT_TIMESTAMP
        OR NOT EXISTS (
          SELECT 1 FROM palito.appointments a ${APPOINTMENT_JOINS}
          WHERE a.id = r.appointment_id AND ${ROOM_JOIN_SCOPE}
        )
      )
      ORDER BY r.closes_at, r.id LIMIT 50 FOR UPDATE SKIP LOCKED
    )
  `;
}

export async function revokeVideoRoom(config: AppConfig, id: string) {
  const client = roomService(config);
  // A cutoff just ahead of now also invalidates tokens refreshed in the current second.
  const cutoff = BigInt(Math.floor(Date.now() / 1000) + 5);
  const results = await Promise.allSettled(["farmer", "veterinarian"].map(identity =>
    client.removeParticipant(roomName(id), identity, { revokeTokenTs: cutoff }),
  ));
  if (results.some(result => result.status === "rejected" &&
      !(result.reason instanceof TwirpError && result.reason.code === "not_found"))) {
    throw new Error("LIVEKIT_ROOM_REVOCATION_FAILED");
  }
}

@Injectable()
export class ConsultationVideoService {
  constructor(
    @Inject(DatabaseService) private readonly db: DatabaseService,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  private ensureEnabled() {
    if (this.config.CONSULTATION_VIDEO_PROVIDER !== "livekit") {
      throw new ServiceUnavailableException("Consultation video is unavailable.");
    }
  }

  private async authorize(tx: Tx, p: AccountPrincipal, id: string) {
    const appointment = await tx.appointment.findUnique({
      where: { id }, select: { animalId: true, farmerId: true, vetId: true },
    });
    if (!appointment || (appointment.farmerId !== p.userId && appointment.vetId !== p.userId)) {
      throw new NotFoundException();
    }
    const farmer = appointment.farmerId === p.userId;
    if (!farmer && !p.memberships.some(member => member.role === "VET")) throw new ForbiddenException();
    // Care mutations take this same lock before withdrawing consent or transferring an animal.
    await tx.$queryRaw`SELECT id FROM palito.animals WHERE id = ${appointment.animalId}::uuid FOR UPDATE`;
    const [allowed] = await tx.$queryRaw<{ closesAt: Date }[]>`
      SELECT LEAST(a.ends_at + INTERVAL '5 minutes', g.expires_at) AS "closesAt"
      FROM palito.appointments a ${APPOINTMENT_JOINS}
      WHERE a.id = ${id}::uuid AND ${ROOM_JOIN_SCOPE}
    `;
    if (!allowed) throw new ConflictException("Video access requires an active video appointment, an open time window, and care consent.");
    return { identity: farmer ? "farmer" : "veterinarian", closesAt: allowed.closesAt };
  }

  async join(p: AccountPrincipal, id: string) {
    this.ensureEnabled();
    const room = await this.db.prisma.$transaction(async tx => {
      const { closesAt } = await this.authorize(tx, p, id);
      const existing = await tx.consultationVideoRoom.findFirst({ where: { appointmentId: id, closedAt: null } });
      if (existing) return existing;
      return tx.consultationVideoRoom.create({ data: { appointmentId: id, closesAt } });
    });
    try {
      await roomService(this.config).createRoom({
        name: roomName(room.id), maxParticipants: 2, emptyTimeout: 120, departureTimeout: 120,
      });
    } catch {
      throw new ServiceUnavailableException("The video provider is temporarily unavailable.");
    }
    return this.db.prisma.$transaction(async tx => {
      const { identity, closesAt } = await this.authorize(tx, p, id);
      await this.requireRoom(tx, id, room.id);
      const until = Math.min(room.closesAt.getTime(), closesAt.getTime());
      const ttl = Math.min(JOIN_TOKEN_SECONDS, Math.floor((until - Date.now()) / 1_000));
      if (ttl < 1) throw new ConflictException("The video appointment has ended.");
      const token = new AccessToken(this.config.LIVEKIT_API_KEY, this.config.LIVEKIT_API_SECRET, { identity, ttl });
      token.addGrant({
        room: roomName(room.id), roomJoin: true, canSubscribe: true, canPublish: true,
        canPublishData: false, canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE],
      });
      return {
        roomId: room.id, serverUrl: this.config.LIVEKIT_URL!, token: await token.toJwt(),
        closesAt: new Date(until).toISOString(),
      };
    });
  }

  async access(p: AccountPrincipal, id: string, roomId: string) {
    this.ensureEnabled();
    return this.db.prisma.$transaction(async tx => {
      await this.authorize(tx, p, id);
      await this.requireRoom(tx, id, roomId);
      return { allowed: true };
    });
  }

  private async requireRoom(tx: Tx, appointmentId: string, id: string) {
    if (!await tx.consultationVideoRoom.findFirst({
      where: { id, appointmentId, closedAt: null, closesAt: { gt: new Date() } },
      select: { id: true },
    })) throw new ConflictException("This video session has ended.");
  }
}

@Controller("consultations")
export class ConsultationVideoController {
  constructor(@Inject(ConsultationVideoService) private readonly video: ConsultationVideoService) {}

  @Post(":id/video")
  @HttpCode(200)
  @Header("Cache-Control", "no-store")
  join(@Req() request: AuthRequest, @Param("id", ParseUUIDPipe) id: string) {
    return this.video.join(request.principal, id);
  }

  @Get(":id/video/:roomId")
  @Header("Cache-Control", "no-store")
  access(
    @Req() request: AuthRequest,
    @Param("id", ParseUUIDPipe) id: string,
    @Param("roomId", ParseUUIDPipe) roomId: string,
  ) {
    return this.video.access(request.principal, id, roomId);
  }
}
