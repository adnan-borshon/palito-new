import { Injectable, Inject, UnauthorizedException } from '@nestjs/common';
import { initializeApp, getApps, applicationDefault } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken, type Auth } from 'firebase-admin/auth';
import { APP_CONFIG, type AppConfig } from '../platform/config.js';

export function validateIdentity(token: DecodedIdToken, project: string, now = Date.now() / 1000): DecodedIdToken {
  if (token.aud !== project || token.iss !== `https://securetoken.google.com/${project}` || !token.uid || token.sub !== token.uid || token.uid.length > 128 || !Number.isFinite(token.exp) || !Number.isFinite(token.iat) || token.exp <= now || token.iat > now + 30 || !Number.isFinite(token.auth_time) || token.auth_time > now + 30) throw new UnauthorizedException();
  return token;
}
export function recent(token: DecodedIdToken): void {
  if (Date.now() / 1000 - token.auth_time > 300) throw new UnauthorizedException();
}
@Injectable()
export class FirebaseIdentity {
  private readonly auth?: Auth;
  private readonly revocationVerifiedAt = new Map<string, number>();
  private static readonly REVOCATION_CACHE_MS = 60_000;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    if (config.AUTH_MODE === 'disabled') return;
    const name = `palito-${config.FIREBASE_PROJECT_ID}`;
    const app = getApps().find(app => app.name === name) ?? initializeApp({ projectId: config.FIREBASE_PROJECT_ID, ...(config.AUTH_MODE === 'firebase' ? { credential: applicationDefault() } : {}) }, name);
    this.auth = getAuth(app);
  }
  private enabled(): Auth { if (!this.auth) throw new UnauthorizedException(); return this.auth; }
  async verify(token: string, session = false, checkRevoked = true): Promise<DecodedIdToken> {
    if (token.length > 12000) throw new UnauthorizedException();
    try {
      const auth = this.enabled();
      let decoded = session ? await auth.verifySessionCookie(token, checkRevoked) : await auth.verifyIdToken(token, checkRevoked);
      if (!checkRevoked && this.config.AUTH_MODE === 'firebase') {
        const lastChecked = this.revocationVerifiedAt.get(decoded.uid) ?? 0;
        if (Date.now() - lastChecked >= FirebaseIdentity.REVOCATION_CACHE_MS) {
          decoded = session ? await auth.verifySessionCookie(token, true) : await auth.verifyIdToken(token, true);
          this.revocationVerifiedAt.set(decoded.uid, Date.now());
        }
      }
      // Firebase session cookies use a different issuer; Admin SDK checks their signature/audience.
      if (session) {
        if (decoded.aud !== this.config.FIREBASE_PROJECT_ID || decoded.iss !== `https://session.firebase.google.com/${this.config.FIREBASE_PROJECT_ID}`) throw new UnauthorizedException();
        return validateIdentity({ ...decoded, iss: `https://securetoken.google.com/${this.config.FIREBASE_PROJECT_ID}` }, this.config.FIREBASE_PROJECT_ID);
      }
      return validateIdentity(decoded, this.config.FIREBASE_PROJECT_ID);
    } catch { throw new UnauthorizedException(); }
  }
  async cookie(token: string): Promise<string> { return this.enabled().createSessionCookie(token, { expiresIn: 8 * 60 * 60 * 1000 }); }
  async revoke(uid: string): Promise<void> {
    this.revocationVerifiedAt.delete(uid);
    await this.enabled().revokeRefreshTokens(uid);
  }
  isEnabled(): boolean { return !!this.auth; }
  async getOrCreateEmailUser(email: string, displayName?: string): Promise<{ uid: string; email: string }> {
    const auth = this.enabled();
    const normalized = email.trim().toLowerCase();
    try {
      const existing = await auth.getUserByEmail(normalized);
      if (!existing.emailVerified) {
        await auth.updateUser(existing.uid, { emailVerified: true });
      }
      return { uid: existing.uid, email: existing.email ?? normalized };
    } catch (error) {
      const code = (error as { code?: string } | null)?.code;
      if (code !== 'auth/user-not-found') throw new UnauthorizedException();
      const created = await auth.createUser({
        email: normalized,
        emailVerified: true,
        ...(displayName ? { displayName: displayName.trim().slice(0, 120) } : {}),
      });
      return { uid: created.uid, email: created.email ?? normalized };
    }
  }
}
