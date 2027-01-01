import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { APP_CONFIG, type AppConfig } from '../platform/config.js';
import { DatabaseService } from '../platform/database.js';
import { Accounts } from './accounts.js';
import { FarmerActivation } from './farmer-activation.js';
import { FirebaseIdentity, recent } from './firebase.js';
import {
  OtpDeliveryService,
  buildTotpUri,
  decryptTotpSecret,
  encryptTotpSecret,
  generateOtpCode,
  generateTotpSecret,
  hashOtpCode,
  normalizeDigits,
  resolveOtpPepper,
  verifyOtpHash,
  verifyTotpCode,
} from './otp-delivery.js';
import { Sessions } from './sessions.js';

const OTP_TTL_MS = 5 * 60_000;
const OTP_COOLDOWN_MS = 60_000;
const OTP_HOURLY_LIMIT = 5;
const OTP_MAX_ATTEMPTS = 5;

@Injectable()
export class FreeOtpService {
  constructor(
    private readonly db: DatabaseService,
    private readonly delivery: OtpDeliveryService,
    private readonly firebase: FirebaseIdentity,
    private readonly accounts: Accounts,
    private readonly activations: FarmerActivation,
    private readonly sessions: Sessions,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  authMethods() {
    const phoneOtpEmulatorBridge =
      this.config.NODE_ENV !== 'production' &&
      this.config.AUTH_MODE === 'emulator' &&
      !!process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
    return {
      phoneOtp: this.config.AUTH_MODE !== 'disabled',
      phoneOtpEmulatorBridge,
      emailOtp: this.config.OTP_EMAIL_PROVIDER !== 'disabled',
      emailOtpConsoleDev:
        this.config.NODE_ENV !== 'production' &&
        this.config.OTP_EMAIL_PROVIDER === 'console',
      telegramOtp: !!this.config.TELEGRAM_BOT_TOKEN,
      staffFreeMfa: this.config.STAFF_FREE_MFA_ENABLED,
      staffEmailMfa:
        this.config.STAFF_FREE_MFA_ENABLED &&
        this.config.OTP_EMAIL_PROVIDER !== 'disabled',
      staffTotpMfa: this.config.STAFF_FREE_MFA_ENABLED,
    };
  }

  private emulatorOrigin(): string {
    const emulatorHost = process.env.FIREBASE_AUTH_EMULATOR_HOST?.trim();
    if (
      this.config.NODE_ENV === 'production' ||
      this.config.AUTH_MODE !== 'emulator' ||
      !emulatorHost
    ) {
      throw new ServiceUnavailableException(
        'Phone SMS emulator bridge is only available in local development emulator mode.',
      );
    }
    return emulatorHost.startsWith('http://') || emulatorHost.startsWith('https://')
      ? emulatorHost.replace(/\/+$/, '')
      : `http://${emulatorHost}`;
  }

  async requestEmulatorPhoneOtp(input: { phoneNumber: string }) {
    const origin = this.emulatorOrigin();
    const phoneNumber = input.phoneNumber.trim();
    if (!/^\+8801[3-9]\d{8}$/.test(phoneNumber)) {
      throw new BadRequestException(
        'Enter a valid Bangladesh mobile number (+8801XXXXXXXXX).',
      );
    }
    const response = await fetch(
      `${origin}/identitytoolkit.googleapis.com/v1/accounts:sendVerificationCode?key=synthetic-emulator-key`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber, recaptchaToken: 'emulator' }),
        signal: AbortSignal.timeout(8000),
      },
    );
    const data = (await response.json().catch(() => null)) as {
      sessionInfo?: string;
      error?: { message?: string };
    } | null;
    if (!response.ok || !data?.sessionInfo) {
      throw new BadRequestException(
        data?.error?.message ?? 'Could not request phone verification code.',
      );
    }
    return {
      sessionInfo: data.sessionInfo,
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
    };
  }

  async verifyEmulatorPhoneOtp(
    input: {
      sessionInfo: string;
      code: string;
      mode?: 'login' | 'signup' | 'activate';
      displayName?: string;
      activationCode?: string;
      locale?: 'bn' | 'en';
    },
    request: Request,
    response: Response,
    mobile = false,
  ) {
    const origin = this.emulatorOrigin();
    const code = normalizeDigits(input.code);
    if (!/^\d{6}$/.test(code)) {
      throw new BadRequestException('Enter the 6-digit verification code.');
    }
    const mode = input.mode ?? 'login';
    if (mode === 'signup' && !input.displayName?.trim()) {
      throw new BadRequestException('Enter your display name.');
    }
    if (
      mode === 'activate' &&
      !/^[a-f0-9]{64}$/.test((input.activationCode ?? '').trim().toLowerCase())
    ) {
      throw new BadRequestException('Enter a valid 64-character activation code.');
    }

    const fbRes = await fetch(
      `${origin}/identitytoolkit.googleapis.com/v1/accounts:signInWithPhoneNumber?key=synthetic-emulator-key`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionInfo: input.sessionInfo, code }),
        signal: AbortSignal.timeout(8000),
      },
    );
    const fbData = (await fbRes.json().catch(() => null)) as {
      idToken?: string;
      error?: { message?: string };
    } | null;
    if (!fbRes.ok || !fbData?.idToken) {
      throw new UnauthorizedException('Invalid or expired verification code.');
    }

    const identity = await this.firebase.verify(fbData.idToken);
    recent(identity);
    if (mode === 'signup') {
      await this.accounts.onboard(
        identity,
        input.displayName!.trim(),
        input.locale === 'en' ? 'en' : 'bn',
      );
    } else if (mode === 'activate') {
      await this.activations.redeem(
        identity,
        input.activationCode!.trim().toLowerCase(),
      );
    }
    const principal = await this.accounts.principal(identity);
    const { firebaseUid: _uid, ...safe } = principal;
    void _uid;
    if (mobile) {
      const sessionToken = await this.sessions.issueMobileToken(
        identity.uid,
        'SERVER_OTP',
      );
      return { ...safe, sessionToken };
    }
    await this.sessions.clear(request, response);
    await this.sessions.save(
      await this.firebase.cookie(fbData.idToken),
      identity.uid,
      response,
    );
    return safe;
  }

  async emulatorStaffPasswordSignIn(input: { email: string; password: string }) {
    const origin = this.emulatorOrigin();
    const res = await fetch(
      `${origin}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=synthetic-emulator-key`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: input.email.trim().toLowerCase(),
          password: input.password,
          returnSecureToken: true,
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    const data = (await res.json().catch(() => null)) as {
      idToken?: string;
      email?: string;
      localId?: string;
      error?: { message?: string };
    } | null;
    if (!res.ok || !data?.idToken) {
      const code = data?.error?.message ?? '';
      if (code.includes('MFA') || code.includes('MULTI_FACTOR')) {
        throw new ForbiddenException(
          'This account has Firebase SMS MFA enrolled. Use the SMS MFA flow in a native Dev Build.',
        );
      }
      throw new UnauthorizedException('Invalid staff email or password.');
    }
    return {
      idToken: data.idToken,
      email: data.email ?? input.email.trim().toLowerCase(),
      localId: data.localId ?? '',
    };
  }

  async emulatorStaffPasswordCreate(input: { email: string; password: string }) {
    const origin = this.emulatorOrigin();
    const res = await fetch(
      `${origin}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=synthetic-emulator-key`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: input.email.trim().toLowerCase(),
          password: input.password,
          returnSecureToken: true,
        }),
        signal: AbortSignal.timeout(8000),
      },
    );
    const data = (await res.json().catch(() => null)) as {
      idToken?: string;
      email?: string;
      localId?: string;
      error?: { message?: string };
    } | null;
    if (!res.ok || !data?.idToken) {
      throw new BadRequestException(
        data?.error?.message ?? 'Could not create staff account.',
      );
    }
    return {
      idToken: data.idToken,
      email: data.email ?? input.email.trim().toLowerCase(),
      localId: data.localId ?? '',
    };
  }

  private pepper(): string {
    return resolveOtpPepper(this.config);
  }

  private async enforceRateLimits(
    channel: 'EMAIL' | 'TELEGRAM',
    purpose: 'FARMER_EMAIL_AUTH' | 'STAFF_MFA' | 'TELEGRAM_AUTH',
    target: string,
  ): Promise<void> {
    const now = Date.now();
    const recentChallenges = await this.db.prisma.otpChallenge.findMany({
      where: {
        channel,
        purpose,
        target,
        createdAt: { gte: new Date(now - 3_600_000) },
      },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
      take: OTP_HOURLY_LIMIT + 1,
    });
    const latest = recentChallenges[0];
    if (latest && now - latest.createdAt.getTime() < OTP_COOLDOWN_MS) {
      throw new HttpException(
        'Please wait 60 seconds before requesting another verification code.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
    if (recentChallenges.length >= OTP_HOURLY_LIMIT) {
      throw new HttpException(
        'Hourly verification code limit reached. Please try again later.',
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }

  async requestFarmerEmailOtp(input: {
    email: string;
    locale?: 'bn' | 'en';
  }) {
    if (this.config.OTP_EMAIL_PROVIDER === 'disabled') {
      throw new ServiceUnavailableException('Email OTP is not enabled.');
    }
    const email = input.email.trim().toLowerCase();
    const locale = input.locale === 'en' ? 'en' : 'bn';

    await this.enforceRateLimits('EMAIL', 'FARMER_EMAIL_AUTH', email);

    const existing = await this.db.prisma.user.findUnique({
      where: { emailNormalized: email },
      include: { _count: { select: { memberships: true } }, vetCredential: true },
    });
    if (existing && (existing._count.memberships > 0 || existing.vetCredential)) {
      throw new ForbiddenException(
        'Staff accounts must sign in through the Staff Portal with password and MFA.',
      );
    }
    if (existing && existing.status !== 'ACTIVE') {
      throw new ForbiddenException('Account is not active.');
    }

    const challengeId = randomUUID();
    const code = generateOtpCode();
    const codeHash = hashOtpCode(this.pepper(), challengeId, code);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await this.db.prisma.otpChallenge.create({
      data: {
        id: challengeId,
        channel: 'EMAIL',
        purpose: 'FARMER_EMAIL_AUTH',
        target: email,
        userId: existing?.id ?? null,
        codeHash,
        expiresAt,
      },
    });

    await this.delivery.sendEmailOtp({
      challengeId,
      to: email,
      code,
      locale,
      purpose: 'FARMER_EMAIL_AUTH',
    });

    return {
      challengeId,
      channel: 'EMAIL' as const,
      requiresRegistration: !existing,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
    };
  }

  async verifyFarmerEmailOtp(
    input: {
      challengeId: string;
      email: string;
      code: string;
      displayName?: string;
      locale?: 'bn' | 'en';
    },
    request: Request,
    response: Response,
    mobile = false,
  ) {
    const email = input.email.trim().toLowerCase();
    const code = normalizeDigits(input.code);
    if (!/^\d{6}$/.test(code)) {
      throw new BadRequestException('Enter the 6-digit verification code.');
    }
    const pepper = this.pepper();

    const verifiedChallenge = await this.db.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        {
          id: string;
          target: string;
          code_hash: string;
          attempt_count: number;
          expires_at: Date;
          consumed_at: Date | null;
        }[]
      >`
        SELECT id, target, code_hash, attempt_count, expires_at, consumed_at
        FROM palito.otp_challenges
        WHERE id = ${input.challengeId}::uuid
          AND channel = 'EMAIL'
          AND purpose = 'FARMER_EMAIL_AUTH'
        FOR UPDATE
      `;
      const row = rows[0];
      if (!row || row.target !== email || row.consumed_at || row.expires_at.getTime() <= Date.now()) {
        throw new UnauthorizedException('Verification code expired or invalid.');
      }
      if (row.attempt_count >= OTP_MAX_ATTEMPTS) {
        throw new UnauthorizedException('Too many invalid attempts. Request a new code.');
      }
      const matches = verifyOtpHash(row.code_hash, pepper, row.id, code);
      if (!matches) {
        await tx.otpChallenge.update({
          where: { id: row.id },
          data: { attemptCount: row.attempt_count + 1 },
        });
        throw new UnauthorizedException('Invalid verification code.');
      }
      await tx.otpChallenge.update({
        where: { id: row.id },
        data: { consumedAt: new Date() },
      });
      return row;
    });

    // Resolve or register the farmer user in PostgreSQL
    let user = await this.db.prisma.user.findUnique({
      where: { emailNormalized: email },
      include: { _count: { select: { memberships: true } }, vetCredential: true },
    });

    if (user) {
      if (user.status !== 'ACTIVE') throw new ForbiddenException('Account is not active.');
      if (user._count.memberships > 0 || user.vetCredential) {
        throw new ForbiddenException('Staff accounts must sign in through the Staff Portal.');
      }
      if (!user.firebaseUid) {
        const linkedUid = this.firebase.isEnabled()
          ? (await this.firebase.getOrCreateEmailUser(email, user.displayName)).uid
          : `email:${randomUUID()}`;
        user = await this.db.prisma.user.update({
          where: { id: user.id },
          data: { firebaseUid: linkedUid },
          include: { _count: { select: { memberships: true } }, vetCredential: true },
        });
      }
    } else {
      const cleanName = input.displayName?.trim();
      if (!cleanName) {
        throw new ConflictException('ACCOUNT_REGISTRATION_REQUIRED');
      }
      const locale = input.locale === 'en' ? 'en' : 'bn';
      const uid = this.firebase.isEnabled()
        ? (await this.firebase.getOrCreateEmailUser(email, cleanName)).uid
        : `email:${randomUUID()}`;

      user = await this.db.prisma.user.create({
        data: {
          firebaseUid: uid,
          displayName: cleanName,
          emailNormalized: email,
          locale,
          status: 'ACTIVE',
        },
        include: { _count: { select: { memberships: true } }, vetCredential: true },
      });
    }

    await this.db.prisma.identityAudit.create({
      data: {
        actorId: user.id,
        subjectId: user.id,
        action: 'EMAIL_OTP_SIGNED_IN',
      },
    });

    const now = new Date();
    const principal = await this.accounts.principalFromServerSession(
      user.firebaseUid!,
      now,
    );
    const { firebaseUid: _uid, ...safe } = principal;
    void _uid;
    void verifiedChallenge;
    if (mobile) {
      const sessionToken = await this.sessions.issueMobileToken(
        user.firebaseUid!,
        'SERVER_OTP',
      );
      return { ...safe, sessionToken };
    }
    await this.sessions.clear(request, response);
    await this.sessions.saveServerSession(user.firebaseUid!, response);
    return safe;
  }

  // ==================== Optional Free Telegram Mobile OTP ====================

  async requestTelegramOtp(input: { chatId: string; locale?: 'bn' | 'en' }) {
    if (!this.config.TELEGRAM_BOT_TOKEN) {
      throw new ServiceUnavailableException('Telegram OTP is not enabled.');
    }
    const chatId = input.chatId.trim();
    if (!/^-?[0-9]{5,20}$/.test(chatId)) {
      throw new BadRequestException('Provide a valid numeric Telegram Chat ID.');
    }
    const locale = input.locale === 'en' ? 'en' : 'bn';
    await this.enforceRateLimits('TELEGRAM', 'TELEGRAM_AUTH', chatId);

    const challengeId = randomUUID();
    const code = generateOtpCode();
    const codeHash = hashOtpCode(this.pepper(), challengeId, code);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await this.db.prisma.otpChallenge.create({
      data: {
        id: challengeId,
        channel: 'TELEGRAM',
        purpose: 'TELEGRAM_AUTH',
        target: chatId,
        codeHash,
        expiresAt,
      },
    });
    await this.delivery.sendTelegramOtp({ challengeId, chatId, code, locale });

    return {
      challengeId,
      channel: 'TELEGRAM' as const,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
    };
  }

  async verifyTelegramOtp(
    input: {
      challengeId: string;
      chatId: string;
      code: string;
      displayName?: string;
      locale?: 'bn' | 'en';
    },
    request: Request,
    response: Response,
    mobile = false,
  ) {
    if (!this.config.TELEGRAM_BOT_TOKEN) {
      throw new ServiceUnavailableException('Telegram OTP is not enabled.');
    }
    const chatId = input.chatId.trim();
    const code = normalizeDigits(input.code);
    if (!/^\d{6}$/.test(code)) {
      throw new BadRequestException('Enter the 6-digit verification code.');
    }
    const pepper = this.pepper();

    await this.db.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        {
          id: string;
          target: string;
          code_hash: string;
          attempt_count: number;
          expires_at: Date;
          consumed_at: Date | null;
        }[]
      >`
        SELECT id, target, code_hash, attempt_count, expires_at, consumed_at
        FROM palito.otp_challenges
        WHERE id = ${input.challengeId}::uuid
          AND channel = 'TELEGRAM'
          AND purpose = 'TELEGRAM_AUTH'
        FOR UPDATE
      `;
      const row = rows[0];
      if (!row || row.target !== chatId || row.consumed_at || row.expires_at.getTime() <= Date.now()) {
        throw new UnauthorizedException('Verification code expired or invalid.');
      }
      if (row.attempt_count >= OTP_MAX_ATTEMPTS) {
        throw new UnauthorizedException('Too many invalid attempts. Request a new code.');
      }
      if (!verifyOtpHash(row.code_hash, pepper, row.id, code)) {
        await tx.otpChallenge.update({
          where: { id: row.id },
          data: { attemptCount: row.attempt_count + 1 },
        });
        throw new UnauthorizedException('Invalid verification code.');
      }
      await tx.otpChallenge.update({
        where: { id: row.id },
        data: { consumedAt: new Date() },
      });
    });

    const uid = `telegram:${chatId}`;
    let user = await this.db.prisma.user.findUnique({
      where: { firebaseUid: uid },
      include: { _count: { select: { memberships: true } }, vetCredential: true },
    });
    if (user) {
      if (user.status !== 'ACTIVE' || user._count.memberships > 0 || user.vetCredential) {
        throw new ForbiddenException();
      }
    } else {
      const cleanName = input.displayName?.trim();
      if (!cleanName) throw new ConflictException('ACCOUNT_REGISTRATION_REQUIRED');
      user = await this.db.prisma.user.create({
        data: {
          firebaseUid: uid,
          displayName: cleanName,
          locale: input.locale === 'en' ? 'en' : 'bn',
          status: 'ACTIVE',
        },
        include: { _count: { select: { memberships: true } }, vetCredential: true },
      });
    }

    await this.db.prisma.identityAudit.create({
      data: {
        actorId: user.id,
        subjectId: user.id,
        action: 'TELEGRAM_OTP_SIGNED_IN',
      },
    });
    const now = new Date();
    const principal = await this.accounts.principalFromServerSession(uid, now);
    const { firebaseUid: _uid, ...safe } = principal;
    void _uid;
    if (mobile) {
      const sessionToken = await this.sessions.issueMobileToken(uid, 'SERVER_OTP');
      return { ...safe, sessionToken };
    }
    await this.sessions.clear(request, response);
    await this.sessions.saveServerSession(uid, response);
    return safe;
  }

  // ==================== Free Staff MFA (Email OTP MFA & RFC 6238 TOTP) ====================

  private async verifyStaffPasswordToken(idToken: string) {
    if (!this.config.STAFF_FREE_MFA_ENABLED) {
      throw new ServiceUnavailableException('Free staff MFA is not enabled.');
    }
    const identity = await this.firebase.verify(idToken, false, true);
    recent(identity);
    if (
      identity.firebase.sign_in_provider !== 'password' ||
      identity.email_verified !== true ||
      !identity.email
    ) {
      throw new ForbiddenException(
        'Staff sign-in requires a verified email and password credential.',
      );
    }
    const user = await this.db.prisma.user.findUnique({
      where: { firebaseUid: identity.uid },
      include: {
        memberships: { where: { status: 'ACTIVE', organization: { status: 'ACTIVE' } } },
        staffTotpFactor: true,
      },
    });
    if (!user || user.status !== 'ACTIVE') {
      throw new ForbiddenException('Active staff account not found.');
    }
    if (user.tokensRevokedAfter && identity.auth_time * 1000 <= user.tokensRevokedAfter.getTime()) {
      throw new UnauthorizedException();
    }
    if (user.memberships.length === 0) {
      throw new ForbiddenException('No active staff membership found.');
    }
    return { identity, user };
  }

  async staffMfaStatus(idToken: string) {
    const { user } = await this.verifyStaffPasswordToken(idToken);
    return {
      totpEnrolled: user.staffTotpFactor?.status === 'ACTIVE',
      emailOtpAvailable: this.config.OTP_EMAIL_PROVIDER !== 'disabled',
      email: user.emailNormalized ?? null,
    };
  }

  async requestStaffEmailMfa(idToken: string, locale: 'bn' | 'en' = 'bn') {
    if (this.config.OTP_EMAIL_PROVIDER === 'disabled') {
      throw new ServiceUnavailableException('Email OTP MFA is not enabled.');
    }
    const { identity, user } = await this.verifyStaffPasswordToken(idToken);
    const email = identity.email!.toLowerCase();
    await this.enforceRateLimits('EMAIL', 'STAFF_MFA', email);

    const challengeId = randomUUID();
    const code = generateOtpCode();
    const codeHash = hashOtpCode(this.pepper(), challengeId, code);
    const expiresAt = new Date(Date.now() + OTP_TTL_MS);

    await this.db.prisma.otpChallenge.create({
      data: {
        id: challengeId,
        channel: 'EMAIL',
        purpose: 'STAFF_MFA',
        target: email,
        userId: user.id,
        codeHash,
        expiresAt,
      },
    });

    await this.delivery.sendEmailOtp({
      challengeId,
      to: email,
      code,
      locale,
      purpose: 'STAFF_MFA',
    });

    return {
      challengeId,
      channel: 'EMAIL' as const,
      expiresInSeconds: Math.floor(OTP_TTL_MS / 1000),
      cooldownSeconds: Math.floor(OTP_COOLDOWN_MS / 1000),
    };
  }

  async verifyStaffEmailMfa(
    input: { idToken: string; challengeId: string; code: string },
    request: Request,
    response: Response,
    mobile = false,
  ) {
    const { identity, user } = await this.verifyStaffPasswordToken(input.idToken);
    const email = identity.email!.toLowerCase();
    const code = normalizeDigits(input.code);
    if (!/^\d{6}$/.test(code)) {
      throw new BadRequestException('Enter the 6-digit MFA code.');
    }
    const pepper = this.pepper();

    await this.db.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<
        {
          id: string;
          target: string;
          user_id: string | null;
          code_hash: string;
          attempt_count: number;
          expires_at: Date;
          consumed_at: Date | null;
        }[]
      >`
        SELECT id, target, user_id, code_hash, attempt_count, expires_at, consumed_at
        FROM palito.otp_challenges
        WHERE id = ${input.challengeId}::uuid
          AND channel = 'EMAIL'
          AND purpose = 'STAFF_MFA'
        FOR UPDATE
      `;
      const row = rows[0];
      if (
        !row ||
        row.target !== email ||
        row.user_id !== user.id ||
        row.consumed_at ||
        row.expires_at.getTime() <= Date.now()
      ) {
        throw new UnauthorizedException('MFA code expired or invalid.');
      }
      if (row.attempt_count >= OTP_MAX_ATTEMPTS) {
        throw new UnauthorizedException('Too many invalid MFA attempts.');
      }
      if (!verifyOtpHash(row.code_hash, pepper, row.id, code)) {
        await tx.otpChallenge.update({
          where: { id: row.id },
          data: { attemptCount: row.attempt_count + 1 },
        });
        throw new UnauthorizedException('Invalid MFA code.');
      }
      await tx.otpChallenge.update({
        where: { id: row.id },
        data: { consumedAt: new Date() },
      });
      await tx.identityAudit.create({
        data: {
          actorId: user.id,
          subjectId: user.id,
          action: 'STAFF_EMAIL_MFA_VERIFIED',
        },
      });
    });

    const mfaVerifiedAt = new Date();
    const principal = await this.accounts.principal(identity, mfaVerifiedAt);
    const { firebaseUid: _uid, ...safe } = principal;
    void _uid;
    if (mobile) {
      const sessionToken = await this.sessions.issueMobileToken(
        identity.uid,
        'MOBILE_STAFF_MFA',
        { mfaVerifiedAt },
      );
      return { ...safe, sessionToken };
    }
    await this.sessions.clear(request, response);
    await this.sessions.save(
      await this.firebase.cookie(input.idToken),
      identity.uid,
      response,
      { mfaVerifiedAt },
    );
    return safe;
  }

  async setupStaffTotp(idToken: string) {
    const { identity, user } = await this.verifyStaffPasswordToken(idToken);
    if (user.staffTotpFactor?.status === 'ACTIVE') {
      return { enrolled: true as const };
    }
    const secret = generateTotpSecret();
    const encrypted = encryptTotpSecret(this.pepper(), secret);
    await this.db.prisma.staffTotpFactor.upsert({
      where: { userId: user.id },
      create: {
        userId: user.id,
        secretEncrypted: encrypted,
        status: 'PENDING',
      },
      update: {
        secretEncrypted: encrypted,
        status: 'PENDING',
        lastUsedStep: null,
        verifiedAt: null,
      },
    });
    return {
      enrolled: false as const,
      secret,
      otpauthUri: buildTotpUri(secret, identity.email!.toLowerCase()),
    };
  }

  async verifyStaffTotp(
    input: { idToken: string; code: string },
    request: Request,
    response: Response,
    mobile = false,
  ) {
    const { identity, user } = await this.verifyStaffPasswordToken(input.idToken);
    const pepper = this.pepper();

    await this.db.prisma.$transaction(async (tx) => {
      const factor = await tx.staffTotpFactor.findUnique({
        where: { userId: user.id },
      });
      if (!factor || factor.status === 'REVOKED') {
        throw new ForbiddenException('Authenticator app is not set up for this account.');
      }
      const secret = decryptTotpSecret(pepper, factor.secretEncrypted);
      const result = verifyTotpCode(secret, input.code, Date.now(), factor.lastUsedStep);
      if (!result.valid) {
        throw new UnauthorizedException('Invalid or already-used authenticator code.');
      }
      const now = new Date();
      await tx.staffTotpFactor.update({
        where: { userId: user.id },
        data: {
          status: 'ACTIVE',
          lastUsedStep: result.step,
          verifiedAt: factor.verifiedAt ?? now,
          updatedAt: now,
        },
      });
      await tx.identityAudit.create({
        data: {
          actorId: user.id,
          subjectId: user.id,
          action:
            factor.status === 'PENDING'
              ? 'STAFF_TOTP_ENROLLED'
              : 'STAFF_TOTP_MFA_VERIFIED',
        },
      });
    });

    const mfaVerifiedAt = new Date();
    const principal = await this.accounts.principal(identity, mfaVerifiedAt);
    const { firebaseUid: _uid, ...safe } = principal;
    void _uid;
    if (mobile) {
      const sessionToken = await this.sessions.issueMobileToken(
        identity.uid,
        'MOBILE_STAFF_MFA',
        { mfaVerifiedAt },
      );
      return { ...safe, sessionToken };
    }
    await this.sessions.clear(request, response);
    await this.sessions.save(
      await this.firebase.cookie(input.idToken),
      identity.uid,
      response,
      { mfaVerifiedAt },
    );
    return safe;
  }
}
