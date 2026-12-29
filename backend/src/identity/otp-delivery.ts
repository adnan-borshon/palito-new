import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  timingSafeEqual,
} from 'node:crypto';
import {
  Inject,
  Injectable,
  ServiceUnavailableException,
} from '@nestjs/common';
import nodemailer from 'nodemailer';
import type { Logger } from 'pino';
import { APP_CONFIG, type AppConfig } from '../platform/config.js';
import { APP_LOGGER } from '../platform/logger.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BANGLA_DIGITS = '০১২৩৪৫৬৭৮৯';

export function normalizeDigits(raw: string): string {
  return raw
    .trim()
    .replace(/[০-৯]/g, (ch) => String(BANGLA_DIGITS.indexOf(ch)))
    .replace(/[\s-]/g, '');
}

export function generateOtpCode(): string {
  return randomInt(0, 1_000_000).toString().padStart(6, '0');
}

export function resolveOtpPepper(config: Pick<AppConfig, 'OTP_SECRET_PEPPER' | 'NODE_ENV' | 'FIREBASE_PROJECT_ID'>): string {
  if (config.OTP_SECRET_PEPPER) return config.OTP_SECRET_PEPPER;
  if (config.NODE_ENV === 'production') {
    throw new ServiceUnavailableException('OTP cryptographic secret is not configured');
  }
  return `palito-local-dev-otp-pepper:${config.FIREBASE_PROJECT_ID}`;
}

export function hashOtpCode(pepper: string, challengeId: string, code: string): string {
  return createHmac('sha256', pepper)
    .update(`${challengeId}:${code}`)
    .digest('hex');
}

export function verifyOtpHash(
  expectedHash: string,
  pepper: string,
  challengeId: string,
  code: string,
): boolean {
  const actual = hashOtpCode(pepper, challengeId, code);
  if (actual.length !== expectedHash.length) return false;
  return timingSafeEqual(Buffer.from(actual, 'utf8'), Buffer.from(expectedHash, 'utf8'));
}

export function maskEmail(email: string): string {
  const [local = '', domain = ''] = email.split('@');
  const shown = local.slice(0, 2);
  return `${shown}***@${domain}`;
}

// ==================== RFC 6238 TOTP (Zero external dependencies) ====================

function encodeBase32(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = '';
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32_ALPHABET[(value >>> (bits - 5)) & 31]!;
      bits -= 5;
    }
  }
  if (bits > 0) {
    out += BASE32_ALPHABET[(value << (5 - bits)) & 31]!;
  }
  return out;
}

function decodeBase32(input: string): Buffer {
  const clean = input.toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];
  for (const char of clean) {
    const idx = BASE32_ALPHABET.indexOf(char);
    if (idx < 0) throw new Error('Invalid base32 character');
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

export function generateTotpSecret(): string {
  return encodeBase32(randomBytes(20));
}

export function computeTotpCode(secretBase32: string, step: number): string {
  const key = decodeBase32(secretBase32);
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const hmac = createHmac('sha1', key).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0x0f;
  const binary =
    ((hmac[offset]! & 0x7f) << 24) |
    ((hmac[offset + 1]! & 0xff) << 16) |
    ((hmac[offset + 2]! & 0xff) << 8) |
    (hmac[offset + 3]! & 0xff);
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotpCode(
  secretBase32: string,
  rawCode: string,
  nowMs = Date.now(),
  lastUsedStep?: bigint | null,
): { valid: true; step: bigint } | { valid: false } {
  const code = normalizeDigits(rawCode);
  if (!/^\d{6}$/.test(code)) return { valid: false };
  const currentStep = Math.floor(nowMs / 30_000);
  for (const delta of [-1, 0, 1]) {
    const step = currentStep + delta;
    if (step < 0) continue;
    if (lastUsedStep !== undefined && lastUsedStep !== null && BigInt(step) <= lastUsedStep) {
      continue;
    }
    const expected = computeTotpCode(secretBase32, step);
    if (timingSafeEqual(Buffer.from(code, 'utf8'), Buffer.from(expected, 'utf8'))) {
      return { valid: true, step: BigInt(step) };
    }
  }
  return { valid: false };
}

export function buildTotpUri(secretBase32: string, email: string, issuer = 'Palito'): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const encodedIssuer = encodeURIComponent(issuer);
  return `otpauth://totp/${label}?secret=${secretBase32}&issuer=${encodedIssuer}&algorithm=SHA1&digits=6&period=30`;
}

export function encryptTotpSecret(pepper: string, secretBase32: string): string {
  const key = createHash('sha256').update(`totp-enc:${pepper}`).digest();
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(secretBase32, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}.${tag.toString('hex')}.${encrypted.toString('hex')}`;
}

export function decryptTotpSecret(pepper: string, payload: string): string {
  const parts = payload.split('.');
  if (parts.length !== 3) throw new Error('Malformed TOTP ciphertext');
  const key = createHash('sha256').update(`totp-enc:${pepper}`).digest();
  const iv = Buffer.from(parts[0]!, 'hex');
  const tag = Buffer.from(parts[1]!, 'hex');
  const ciphertext = Buffer.from(parts[2]!, 'hex');
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
}

// ==================== Free OTP Delivery Service (SMTP / Console / Telegram) ====================

export interface DevOtpCaptureEntry {
  challengeId: string;
  channel: 'EMAIL' | 'TELEGRAM';
  purpose: string;
  target: string;
  code: string;
  createdAt: string;
}

@Injectable()
export class OtpDeliveryService {
  private readonly devCaptures: DevOtpCaptureEntry[] = [];

  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    @Inject(APP_LOGGER) private readonly logger: Logger,
  ) {}

  /** Only populated in non-production `console` mode for local testing. */
  getDevCaptures(): readonly DevOtpCaptureEntry[] {
    if (this.config.NODE_ENV === 'production') return [];
    return this.devCaptures;
  }

  private recordDevCapture(entry: DevOtpCaptureEntry): void {
    if (this.config.NODE_ENV === 'production') return;
    this.devCaptures.unshift(entry);
    if (this.devCaptures.length > 20) this.devCaptures.length = 20;
  }

  async sendEmailOtp(input: {
    challengeId: string;
    to: string;
    code: string;
    locale: 'bn' | 'en';
    purpose: 'FARMER_EMAIL_AUTH' | 'STAFF_MFA';
  }): Promise<void> {
    const provider = this.config.OTP_EMAIL_PROVIDER;
    if (provider === 'disabled') {
      throw new ServiceUnavailableException(
        'Email OTP is not enabled. Set OTP_EMAIL_PROVIDER=smtp (or console in local development).',
      );
    }

    if (provider === 'console') {
      if (this.config.NODE_ENV === 'production') {
        throw new ServiceUnavailableException('Console OTP delivery is forbidden in production');
      }
      this.recordDevCapture({
        challengeId: input.challengeId,
        channel: 'EMAIL',
        purpose: input.purpose,
        target: input.to,
        code: input.code,
        createdAt: new Date().toISOString(),
      });
      this.logger.info({
        event: 'dev_email_otp_dispatched',
        target: maskEmail(input.to),
        purpose: input.purpose,
      });
      process.stdout.write(
        `\n[Palito Local Dev OTP] ${input.purpose} -> ${maskEmail(input.to)} : ${input.code}\n`,
      );
      return;
    }

    const isBn = input.locale === 'bn';
    const subject =
      input.purpose === 'STAFF_MFA'
        ? isBn
          ? 'পালিতো স্টাফ নিরাপত্তা যাচাইকরণ কোড (MFA)'
          : 'Palito Staff Security Verification Code (MFA)'
        : isBn
          ? 'পালিতো সাইন-ইন যাচাইকরণ কোড (OTP)'
          : 'Palito Sign-In Verification Code (OTP)';

    const text = isBn
      ? `আপনার পালিতো যাচাইকরণ কোড: ${input.code}\n\nএই কোডটি ৫ মিনিটের জন্য বৈধ। কোডটি কারো সাথে শেয়ার করবেন না।\n\n(Your Palito verification code is ${input.code}. Valid for 5 minutes.)`
      : `Your Palito verification code is: ${input.code}\n\nThis code expires in 5 minutes. Never share this code with anyone.`;

    const html = `
      <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e2e8f0; border-radius: 16px; background: #ffffff;">
        <div style="font-size: 18px; font-weight: 700; color: #0f602d; margin-bottom: 12px;">পালিতো · Palito</div>
        <p style="font-size: 14px; color: #334155; line-height: 1.6; margin: 0 0 16px;">
          ${isBn ? 'আপনার ৬-অঙ্কের যাচাইকরণ কোড নিচে দেওয়া হলো। এটি ৫ মিনিটের মধ্যে ব্যবহার করুন:' : 'Use the 6-digit verification code below within 5 minutes:'}
        </p>
        <div style="font-size: 32px; font-weight: 800; letter-spacing: 8px; text-align: center; padding: 16px; border-radius: 12px; background: #ebf4ee; color: #0f602d; margin-bottom: 16px;">
          ${input.code}
        </div>
        <p style="font-size: 12px; color: #64748b; margin: 0;">
          ${isBn ? 'আপনি এই কোড অনুরোধ না করে থাকলে ইমেইলটি উপেক্ষা করুন এবং কোডটি কাউকে বলবেন না।' : 'If you did not request this code, ignore this email and never share it with anyone.'}
        </p>
      </div>
    `;

    const transporter = nodemailer.createTransport({
      host: this.config.SMTP_HOST,
      port: this.config.SMTP_PORT,
      secure: this.config.SMTP_SECURE,
      connectionTimeout: 10_000,
      greetingTimeout: 10_000,
      socketTimeout: 10_000,
      auth: {
        user: this.config.SMTP_USER,
        pass: this.config.SMTP_PASS,
      },
    });

    await transporter.sendMail({
      from: this.config.SMTP_FROM,
      to: input.to,
      subject,
      text,
      html,
    });
    this.logger.info({
      event: 'smtp_email_otp_dispatched',
      target: maskEmail(input.to),
      purpose: input.purpose,
    });
  }

  async sendTelegramOtp(
    input: {
      challengeId: string;
      chatId: string;
      code: string;
      locale: 'bn' | 'en';
    },
    sendFetch: typeof fetch = fetch,
  ): Promise<void> {
    const token = this.config.TELEGRAM_BOT_TOKEN;
    if (!token) {
      throw new ServiceUnavailableException('Telegram OTP is not configured on this server');
    }
    const text =
      input.locale === 'bn'
        ? `পালিতো (Palito) যাচাইকরণ কোড: ${input.code}\n৫ মিনিটের জন্য বৈধ। কারো সাথে শেয়ার করবেন না।`
        : `Palito verification code: ${input.code}\nValid for 5 minutes. Never share this code.`;

    const response = await sendFetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10_000),
      body: JSON.stringify({ chat_id: input.chatId, text }),
    });
    if (!response.ok) {
      throw new ServiceUnavailableException('Could not deliver Telegram verification code');
    }
    this.logger.info({
      event: 'telegram_otp_dispatched',
      purpose: 'TELEGRAM_AUTH',
    });
  }
}
