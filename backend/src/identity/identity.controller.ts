import { APP_CONFIG, pushEnabled, type AppConfig } from '../platform/config.js';
import { Inject, Body, Controller, Delete, Get, Post, Req, Res, ForbiddenException } from '@nestjs/common';
import { IsIn, IsOptional, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import type { Request, Response } from 'express';
import { Public, type AuthRequest } from '../platform/auth.js';
import { FirebaseIdentity, recent } from './firebase.js';
import { Accounts } from './accounts.js';
import { DatabaseService } from '../platform/database.js';
import { MOBILE_STAFF_PREFIX, SERVER_OTP_PREFIX, Sessions } from './sessions.js';
class TokenDto { @IsString() @MinLength(1) @MaxLength(12000) idToken!: string; }
class RevokeAllDto { @IsOptional() @IsString() @MinLength(1) @MaxLength(12000) idToken?: string; }
class OnboardDto extends TokenDto {
  @IsString() @MinLength(1) @MaxLength(120) @Matches(/\S/) displayName!: string;
  @IsIn(['bn', 'en']) locale!: 'bn' | 'en';
}
@Controller()
export class IdentityController {
  constructor(private readonly firebase: FirebaseIdentity, private readonly accounts: Accounts, private readonly sessions: Sessions, private readonly db: DatabaseService, @Inject(APP_CONFIG) private readonly config: AppConfig) {}
  @Public() @Get('sessions/csrf') csrf(@Req() request: Request, @Res({ passthrough: true }) response: Response) { return this.sessions.csrf(request, response); }
  @Public() @Post('sessions') async exchange(@Body() body: TokenDto, @Req() request: Request, @Res({ passthrough: true }) response: Response) {
    if (this.sessions.isNativeMobileRequest(request)) {
      const identity = await this.firebase.verify(body.idToken); recent(identity);
      const principal = await this.accounts.principal(identity);
      const isStaff = principal.memberships.length > 0;
      if (!isStaff) {
        const account = await this.db.prisma.user.findUnique({
          where: { id: principal.userId },
          include: {
            _count: { select: { memberships: true } },
            vetCredential: { select: { status: true } },
          },
        });
        if (!account || account._count.memberships > 0 || account.vetCredential) {
          throw new ForbiddenException();
        }
      }
      const sessionToken = await this.sessions.issueMobileToken(
        identity.uid,
        isStaff ? 'MOBILE_STAFF_MFA' : 'SERVER_OTP',
        isStaff ? { mfaVerifiedAt: new Date() } : undefined,
      );
      const { firebaseUid: _uid, ...safe } = principal; void _uid;
      return { ...safe, sessionToken };
    }
    this.sessions.checkCsrf(request);
    const identity = await this.firebase.verify(body.idToken); recent(identity);
    const principal = await this.accounts.principal(identity);
    await this.sessions.clear(request, response);
    await this.sessions.save(await this.firebase.cookie(body.idToken), identity.uid, response);
    const { firebaseUid: _uid, ...safe } = principal; void _uid;
    return safe;
  }
  @Public() @Delete('sessions/current') async logout(@Req() request: Request, @Res({ passthrough: true }) response: Response) {
    if (this.sessions.isNativeMobileRequest(request)) {
      const match = /^Bearer ([^\s]+)$/.exec(request.headers.authorization ?? '');
      const token = match?.[1];
      if (token && (token.startsWith(SERVER_OTP_PREFIX) || token.startsWith(MOBILE_STAFF_PREFIX))) {
        await this.sessions.revokeToken(token);
      }
      return { signedOut: true };
    }
    this.sessions.checkCsrf(request); await this.sessions.clear(request, response); return { signedOut: true };
  }
  @Post('sessions/revoke-all') async revoke(@Req() request: AuthRequest, @Body() body: RevokeAllDto) {
    const uid = request.principal.firebaseUid;
    if (body.idToken) {
      const identity = await this.firebase.verify(body.idToken); recent(identity);
      if (identity.uid !== uid) throw new ForbiddenException();
      await this.accounts.stepUp(identity);
    } else {
      const authHeader = request.headers.authorization ?? '';
      const isSharedServerSession =
        authHeader.startsWith(`Bearer ${SERVER_OTP_PREFIX}`) ||
        authHeader.startsWith(`Bearer ${MOBILE_STAFF_PREFIX}`) ||
        (request.headers.cookie ?? '').includes(SERVER_OTP_PREFIX);
      if (!isSharedServerSession) throw new ForbiddenException();
    }
    await this.db.prisma.$transaction(async tx=>{
      await tx.user.update({where:{id:request.principal.userId},data:{tokensRevokedAfter:new Date()}});
      await tx.webSession.updateMany({where:{firebaseUid:uid,revokedAt:null},data:{revokedAt:new Date()}});
      await tx.pushDevice.deleteMany({where:{userId:request.principal.userId}});
      await tx.identityAudit.create({data:{actorId:request.principal.userId,subjectId:request.principal.userId,action:'ALL_SESSIONS_REVOKED'}});
    });
    if (this.firebase.isEnabled() && !uid.startsWith('email:') && !uid.startsWith('telegram:')) {
      await this.firebase.revoke(uid).catch(() => {});
    }
    return { signedOut: true };
  }
  @Public() @Post('onboarding') async onboard(@Body() body: OnboardDto) {
    const identity = await this.firebase.verify(body.idToken); recent(identity);
    return this.accounts.onboard(identity, body.displayName.trim(), body.locale);
  }
  @Get('me') me(@Req() request: AuthRequest) { const { firebaseUid: _uid, ...safe } = request.principal; void _uid;
    const c = this.config;
    const isFarmer = request.principal.memberships.length === 0;
    return { ...safe, features: {
      push: pushEnabled(c), calves: c.CALVES_ENABLED, vaccines: c.VACCINES_ENABLED, alerts: c.AREA_ALERTS_ENABLED,
      partnerships: c.PARTNERSHIPS_ENABLED, voice: isFarmer && c.BANGLA_VOICE_ENABLED,
      financeSandbox: c.FINANCE_SANDBOX_ENABLED,
      appointmentBooking: c.HEALTHCARE_NO_CHARGE_PILOT,
      extensionsSandbox: c.EXTENSIONS_SANDBOX_ENABLED,
      educationalContent: true,
      vetAdvisory: c.AI_ADVISORY_PROVIDER === 'openai' || c.AI_ADVISORY_PROVIDER === 'gemini',
      aiChat: isFarmer && c.AI_CHAT_ENABLED,
      aiProvider: c.AI_ADVISORY_PROVIDER,
      emailOtp: c.OTP_EMAIL_PROVIDER !== 'disabled',
      telegramOtp: !!c.TELEGRAM_BOT_TOKEN,
      staffFreeMfa: c.STAFF_FREE_MFA_ENABLED,
      consultationVideo: c.CONSULTATION_VIDEO_PROVIDER === 'livekit',
      telemetry: c.TELEMETRY_ENABLED,
    } }; }
  @Get('me/memberships') memberships(@Req() request: AuthRequest) { return { items: request.principal.memberships, nextCursor: null }; }
}
