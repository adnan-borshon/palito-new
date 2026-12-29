import { Injectable, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { staffIdentity } from './staff.js';
import { recent } from './firebase.js';
import { fingerprint } from './sessions.js';
import { DatabaseService } from '../platform/database.js';

// Scope optimistic edits to the account that supplied the form, including across cookie changes.
export function profileTag(row: { id: string; displayName: string; locale: string; updatedAt: Date }) {
  return '"' + fingerprint(JSON.stringify([row.id, row.displayName, row.locale, row.updatedAt])) + '"';
}

@Injectable()
export class Accounts {
  constructor(private readonly db: DatabaseService) {}
  async principal(identity: DecodedIdToken, sessionMfaVerifiedAt?: Date | null) {
    const user = await this.db.prisma.user.findUnique({ where: { firebaseUid: identity.uid }, include: { memberships: { where: { status: 'ACTIVE', organization: { status: 'ACTIVE' } }, orderBy: { id: 'asc' }, take: 100 }, vetCredential: true, _count: { select: { memberships: true } } } });
    if (!user || user.status !== 'ACTIVE') throw new ForbiddenException();
    if(user.tokensRevokedAfter && identity.auth_time*1000<=user.tokensRevokedAfter.getTime())throw new UnauthorizedException();
    // Memberships are read from PostgreSQL every time; custom claims never grant a role.
    const firebaseMfa =
      (identity.firebase.sign_in_second_factor === 'phone' || identity.firebase.sign_in_second_factor === 'totp') &&
      Date.now() / 1000 - identity.auth_time <= 300;
    const serverMfa =
      !!sessionMfaVerifiedAt &&
      Date.now() - sessionMfaVerifiedAt.getTime() <= 8 * 3600_000;
    const privileged =
      identity.firebase.sign_in_provider === 'password' &&
      identity.email_verified === true &&
      (firebaseMfa || serverMfa);
    const memberships = privileged ? user.memberships.filter(m => m.role !== 'VET' || user.vetCredential?.status === 'VERIFIED').map(m => ({ id: m.id, organizationId: m.organizationId, role: m.role })) : [];
    const membershipCount = user._count?.memberships ?? user.memberships.length;
    const canRename = (!!user.phoneE164 || !!user.emailNormalized) && !user.vetCredential && membershipCount === 0;
    return {
      userId: user.id, displayName: user.displayName, locale: user.locale,
      profileTag: profileTag(user), status: user.status, memberships,
      capabilities: ['profile:read', ...(canRename ? ['profile:rename'] : []),
        ...(memberships.some(m => m.role === 'ADMIN') ? ['identity:admin'] : [])],
      firebaseUid: identity.uid,
    };
  }
  async principalFromServerSession(firebaseUid: string, sessionCreatedAt: Date) {
    const user = await this.db.prisma.user.findUnique({
      where: { firebaseUid },
      include: {
        memberships: { where: { status: 'ACTIVE', organization: { status: 'ACTIVE' } }, orderBy: { id: 'asc' }, take: 100 },
        vetCredential: true,
        _count: { select: { memberships: true } },
      },
    });
    if (!user || user.status !== 'ACTIVE') throw new ForbiddenException();
    if (user.tokensRevokedAfter && sessionCreatedAt.getTime() <= user.tokensRevokedAfter.getTime()) {
      throw new UnauthorizedException();
    }
    // Server OTP sessions are strictly non-privileged farmer sessions (staff must use password + MFA).
    const membershipCount = user._count?.memberships ?? user.memberships.length;
    if (membershipCount > 0 || user.vetCredential) throw new ForbiddenException();
    const canRename = !!user.phoneE164 || !!user.emailNormalized;
    return {
      userId: user.id,
      displayName: user.displayName,
      locale: user.locale,
      profileTag: profileTag(user),
      status: user.status,
      memberships: [] as { id: string; organizationId: string; role: 'ADMIN' | 'BANK_STAFF' | 'INSURER_STAFF' | 'VET' }[],
      capabilities: ['profile:read', ...(canRename ? ['profile:rename'] : [])],
      firebaseUid,
    };
  }
  async principalFromStaffMobileSession(
    firebaseUid: string,
    sessionCreatedAt: Date,
    mfaVerifiedAt: Date | null,
  ) {
    const user = await this.db.prisma.user.findUnique({
      where: { firebaseUid },
      include: {
        memberships: { where: { status: 'ACTIVE', organization: { status: 'ACTIVE' } }, orderBy: { id: 'asc' }, take: 100 },
        vetCredential: true,
        _count: { select: { memberships: true } },
      },
    });
    if (!user || user.status !== 'ACTIVE') throw new ForbiddenException();
    if (user.tokensRevokedAfter && sessionCreatedAt.getTime() <= user.tokensRevokedAfter.getTime()) {
      throw new UnauthorizedException();
    }
    const mfaValid = !!mfaVerifiedAt && Date.now() - mfaVerifiedAt.getTime() <= 8 * 3600_000;
    const memberships = mfaValid
      ? user.memberships
          .filter(m => m.role !== 'VET' || user.vetCredential?.status === 'VERIFIED')
          .map(m => ({ id: m.id, organizationId: m.organizationId, role: m.role }))
      : [];
    return {
      userId: user.id,
      displayName: user.displayName,
      locale: user.locale,
      profileTag: profileTag(user),
      status: user.status,
      memberships,
      capabilities: [
        'profile:read',
        ...(memberships.some(m => m.role === 'ADMIN') ? ['identity:admin'] : []),
      ],
      firebaseUid,
    };
  }
  async stepUp(identity: DecodedIdToken) {
    recent(identity);
    const user=await this.db.prisma.user.findUnique({where:{firebaseUid:identity.uid},include:{memberships:{where:{status:'ACTIVE'}}}});
    if(!user || user.status!=='ACTIVE')throw new ForbiddenException();
    if(user.memberships.length)staffIdentity(identity);
  }
  async onboard(identity: DecodedIdToken, displayName: string, locale: 'bn' | 'en') {
    const phone = identity.firebase.sign_in_provider === 'phone' ? identity.phone_number : undefined;
    if (!phone || !/^\+8801[3-9]\d{8}$/.test(phone)) throw new ForbiddenException();
    // UID is the only linking key. Never link by editable phone/email or import demo identities.
    const findVerifiedAccount = () => this.db.prisma.user.findUnique({
      where: { firebaseUid: identity.uid },
      select: { id: true, status: true, tokensRevokedAfter: true },
    });
    const existing = await findVerifiedAccount();
    if (existing) return registeredFarmer(existing, identity.auth_time);

    try {
      return await this.db.prisma.user.create({
        data: { firebaseUid: identity.uid, displayName, locale, phoneE164: phone, status: 'ACTIVE' },
        select: { id: true, status: true },
      });
    } catch (error) {
      // Two signup submissions may race. Only the verified UID can recover the winning row.
      if ((error as { code?: string } | null)?.code !== 'P2002') throw error;
      const registered = await findVerifiedAccount();
      if (!registered) throw error;
      return registeredFarmer(registered, identity.auth_time);
    }
  }
}

function registeredFarmer(
  account: { id: string; status: string; tokensRevokedAfter: Date | null },
  authTime: number,
) {
  if (account.tokensRevokedAfter && authTime * 1000 <= account.tokensRevokedAfter.getTime()) {
    throw new UnauthorizedException();
  }
  if (account.status !== 'ACTIVE') throw new ForbiddenException();
  return { id: account.id, status: account.status };
}

// Internal service calls require account identity and grants. The edit tag belongs to the HTTP profile.
export type AccountPrincipal = Omit<Awaited<ReturnType<Accounts['principal']>>, 'profileTag'>;
