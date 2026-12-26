import { randomBytes } from 'node:crypto';
import {
  Body, ConflictException, Controller, ForbiddenException, Get, Inject, Injectable,
  Param, ParseUUIDPipe, Post, Req,
} from '@nestjs/common';
import { IsIn, IsString, IsUUID, Length, Matches } from 'class-validator';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { Prisma } from '../generated/prisma/client.js';
import { Public, type AuthRequest } from '../platform/auth.js';
import { DatabaseService } from '../platform/database.js';
import type { AccountPrincipal } from './accounts.js';
import { FirebaseIdentity, recent } from './firebase.js';
import { fingerprint } from './sessions.js';
import { administrator } from './staff.js';

const phonePattern = /^\+8801[3-9]\d{8}$/;
const approvalWindow = 48 * 60 * 60 * 1000;
const redemptionWindow = 24 * 60 * 60 * 1000;

class PendingFarmerDto {
  @IsString() @Length(1, 120) @Matches(/\S/) displayName!: string;
  @IsString() @Matches(phonePattern) phone!: string;
  @IsIn(['bn', 'en']) locale!: 'bn' | 'en';
}

class ActivationRequestDto {
  @IsUUID() userId!: string;
  @IsString() @Matches(/^[A-Za-z0-9._-]{3,64}$/) caseReference!: string;
}

class ActivationRedeemDto {
  @IsString() @Length(1, 12000) idToken!: string;
  @IsString() @Matches(/^[a-f0-9]{64}$/) activationCode!: string;
}

@Injectable()
export class FarmerActivation {
  constructor(@Inject(DatabaseService) private readonly db: DatabaseService) {}

  private async requireAdministrators(tx: Prisma.TransactionClient, ids: string[]) {
    const rows = await tx.$queryRaw<{ id: string }[]> `
      SELECT u.id FROM palito.users u
      JOIN palito.memberships m ON m.user_id = u.id
      JOIN palito.organizations o ON o.id = m.organization_id
      WHERE u.id IN (${Prisma.join(ids.map(id => Prisma.sql`${id}::uuid`))})
        AND u.status = 'ACTIVE' AND m.role = 'ADMIN' AND m.status = 'ACTIVE'
        AND o.kind = 'PLATFORM' AND o.status = 'ACTIVE'
      ORDER BY u.id, m.id
      FOR SHARE OF u, m, o
    `;
    if (new Set(rows.map(row => row.id)).size !== ids.length) throw new ForbiddenException();
  }

  private lockTarget(tx: Prisma.TransactionClient, userId: string) {
    return tx.$queryRaw`SELECT id FROM palito.users WHERE id = ${userId}::uuid FOR UPDATE`;
  }

  private async pendingFarmer(tx: Prisma.TransactionClient, id: string) {
    const row = await tx.user.findFirst({
      where: {
        id, firebaseUid: null, status: 'PENDING', emailNormalized: null,
        memberships: { none: {} }, vetCredential: null,
      },
      select: { id: true, phoneE164: true },
    });
    if (!row?.phoneE164 || !phonePattern.test(row.phoneE164)) throw new ForbiddenException();
    return { id: row.id, phone: row.phoneE164 };
  }

  async provision(actor: AccountPrincipal, input: PendingFarmerDto) {
    administrator(actor);
    return this.db.prisma.$transaction(async tx => {
      await this.requireAdministrators(tx, [actor.userId]);
      const user = await tx.user.create({
        data: { displayName: input.displayName.trim(), phoneE164: input.phone, locale: input.locale, status: 'PENDING' },
        select: { id: true, displayName: true, status: true },
      });
      await tx.identityAudit.create({
        data: { actorId: actor.userId, subjectId: user.id, action: 'UNLINKED_FARMER_CREATED' },
      });
      return user;
    });
  }

  async pendingAccounts(actor: AccountPrincipal) {
    administrator(actor);
    const users = await this.db.prisma.user.findMany({
      where: { firebaseUid: null, status: 'PENDING', phoneE164: { not: null }, memberships: { none: {} }, vetCredential: null },
      select: { id: true, displayName: true, phoneE164: true },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    return users.map(({ phoneE164, ...user }) => ({ ...user, phoneEnding: phoneE164?.slice(-4) }));
  }

  async list(actor: AccountPrincipal) {
    administrator(actor);
    const rows = await this.db.prisma.farmerActivation.findMany({
      select: {
        id: true, userId: true, caseReference: true, requestedById: true, approvedAt: true,
        phoneE164: true, expiresAt: true, consumedAt: true, cancelledAt: true,
        user: { select: { displayName: true } },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: 100,
    });
    return rows.map(({ phoneE164, user, requestedById, approvedAt, consumedAt, cancelledAt, ...row }) => ({
      ...row,
      displayName: user.displayName,
      phoneEnding: phoneE164.slice(-4),
      requestedByYou: requestedById === actor.userId,
      status: consumedAt ? 'ACTIVATED' : cancelledAt ? 'CANCELLED'
        : row.expiresAt <= new Date() ? 'EXPIRED' : approvedAt ? 'APPROVED' : 'PENDING',
    }));
  }

  async request(actor: AccountPrincipal, input: ActivationRequestDto) {
    administrator(actor);
    return this.db.prisma.$transaction(async tx => {
      await this.requireAdministrators(tx, [actor.userId]);
      await this.lockTarget(tx, input.userId);
      const subject = await this.pendingFarmer(tx, input.userId);
      const now = new Date();
      const closed = await tx.farmerActivation.updateMany({
        where: { userId: subject.id, consumedAt: null, cancelledAt: null, expiresAt: { lte: now } },
        data: { cancelledAt: now },
      });
      if (closed.count) await tx.identityAudit.create({
        data: { actorId: actor.userId, subjectId: subject.id, action: 'FARMER_ACTIVATION_EXPIRED' },
      });
      const row = await tx.farmerActivation.create({
        data: {
          userId: subject.id,
          phoneE164: subject.phone,
          caseReference: input.caseReference,
          requestedById: actor.userId,
          createdAt: now,
          expiresAt: new Date(now.getTime() + approvalWindow),
        },
        select: { id: true, expiresAt: true },
      });
      await tx.identityAudit.create({
        data: { actorId: actor.userId, subjectId: subject.id, action: 'FARMER_ACTIVATION_REQUESTED' },
      });
      return row;
    });
  }

  async approve(actor: AccountPrincipal, id: string) {
    administrator(actor);
    return this.db.prisma.$transaction(async tx => {
      const candidate = await tx.farmerActivation.findUnique({ where: { id } });
      if (!candidate || candidate.requestedById === actor.userId) throw new ForbiddenException();
      await this.requireAdministrators(tx, [actor.userId, candidate.requestedById]);
      await this.lockTarget(tx, candidate.userId);
      const subject = await this.pendingFarmer(tx, candidate.userId);
      if (subject.phone !== candidate.phoneE164) throw new ForbiddenException();
      const now = new Date();
      const activationCode = randomBytes(32).toString('hex');
      const expiresAt = new Date(now.getTime() + redemptionWindow);
      const approved = await tx.farmerActivation.updateMany({
        where: { id, approvedAt: null, consumedAt: null, cancelledAt: null, expiresAt: { gt: now } },
        data: { approvedById: actor.userId, approvedAt: now, codeHash: fingerprint(activationCode), expiresAt },
      });
      if (approved.count !== 1) throw new ConflictException();
      await tx.identityAudit.create({
        data: { actorId: actor.userId, subjectId: subject.id, action: 'FARMER_ACTIVATION_APPROVED' },
      });
      return { id, activationCode, expiresAt };
    });
  }

  async cancel(actor: AccountPrincipal, id: string) {
    administrator(actor);
    return this.db.prisma.$transaction(async tx => {
      const row = await tx.farmerActivation.findUnique({ where: { id }, select: { userId: true } });
      if (!row) throw new ForbiddenException();
      await this.requireAdministrators(tx, [actor.userId]);
      await this.lockTarget(tx, row.userId);
      const closed = await tx.farmerActivation.updateMany({
        where: { id, cancelledAt: null, consumedAt: null },
        data: { cancelledAt: new Date() },
      });
      if (closed.count !== 1) throw new ConflictException();
      await tx.identityAudit.create({
        data: { actorId: actor.userId, subjectId: row.userId, action: 'FARMER_ACTIVATION_CANCELLED' },
      });
      return { cancelled: true };
    });
  }

  async redeem(identity: DecodedIdToken, code: string) {
    recent(identity);
    const phone = identity.firebase.sign_in_provider === 'phone' ? identity.phone_number : undefined;
    if (!phone || !phonePattern.test(phone)) throw new ForbiddenException();
    try {
      return await this.db.prisma.$transaction(async tx => {
        const candidate = await tx.farmerActivation.findUnique({
          where: { codeHash: fingerprint(code) },
        });
        if (!candidate?.approvedById || candidate.phoneE164 !== phone ||
            candidate.consumedAt || candidate.cancelledAt || candidate.expiresAt <= new Date()) {
          throw new ForbiddenException();
        }
        await this.requireAdministrators(tx, [candidate.requestedById, candidate.approvedById]);
        await this.lockTarget(tx, candidate.userId);
        const subject = await this.pendingFarmer(tx, candidate.userId);
        if (subject.phone !== phone) throw new ForbiddenException();
        const now = new Date();
        const consumed = await tx.farmerActivation.updateMany({
          where: { id: candidate.id, consumedAt: null, cancelledAt: null, expiresAt: { gt: now } },
          data: { consumedAt: now },
        });
        if (consumed.count !== 1) throw new ForbiddenException();
        const linked = await tx.user.update({
          where: { id: subject.id },
          data: { firebaseUid: identity.uid, status: 'ACTIVE' },
          select: { id: true, status: true },
        });
        await tx.identityAudit.create({
          data: { actorId: linked.id, subjectId: linked.id, action: 'FARMER_ACCOUNT_ACTIVATED' },
        });
        return linked;
      });
    } catch (error) {
      if ((error as { code?: string } | null)?.code === 'P2002') throw new ForbiddenException();
      throw error;
    }
  }
}

@Controller()
export class FarmerActivationController {
  constructor(
    @Inject(FarmerActivation) private readonly activations: FarmerActivation,
    @Inject(FirebaseIdentity) private readonly firebase: FirebaseIdentity,
  ) {}

  @Get('staff/unlinked-farmers')
  pendingAccounts(@Req() request: AuthRequest) {
    return this.activations.pendingAccounts(request.principal);
  }

  @Post('staff/unlinked-farmers')
  provision(@Req() request: AuthRequest, @Body() body: PendingFarmerDto) {
    return this.activations.provision(request.principal, body);
  }

  @Get('staff/farmer-activations')
  list(@Req() request: AuthRequest) {
    return this.activations.list(request.principal);
  }

  @Post('staff/farmer-activations')
  request(@Req() request: AuthRequest, @Body() body: ActivationRequestDto) {
    return this.activations.request(request.principal, body);
  }

  @Post('staff/farmer-activations/:id/approve')
  approve(@Req() request: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.activations.approve(request.principal, id);
  }

  @Post('staff/farmer-activations/:id/cancel')
  cancel(@Req() request: AuthRequest, @Param('id', ParseUUIDPipe) id: string) {
    return this.activations.cancel(request.principal, id);
  }

  @Public()
  @Post('onboarding/activate')
  async redeem(@Body() body: ActivationRedeemDto) {
    return this.activations.redeem(await this.firebase.verify(body.idToken), body.activationCode);
  }
}
