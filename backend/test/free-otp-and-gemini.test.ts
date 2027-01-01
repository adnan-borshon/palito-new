import 'reflect-metadata';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import request from 'supertest';
import { loadConfig } from '../src/platform/config.js';
import { createLogger } from '../src/platform/logger.js';
import {
  buildTotpUri,
  computeTotpCode,
  decryptTotpSecret,
  encryptTotpSecret,
  generateOtpCode,
  generateTotpSecret,
  hashOtpCode,
  normalizeDigits,
  verifyOtpHash,
  verifyTotpCode,
} from '../src/identity/otp-delivery.js';
import {
  requestAdvisory,
  type GeminiInteractionRunner,
} from '../src/extensions/vet-advisory.js';
import { AiChatService } from '../src/extensions/ai-chat.service.js';
import type { DatabaseService } from '../src/platform/database.js';
import type { AccountPrincipal } from '../src/identity/accounts.js';
import { harness, testConfig } from './helpers.js';

const pepper = 'test-otp-pepper-at-least-32-chars-long-0001';

test('Phase 2: OTP hashing, Bangla digit normalization, and timing-safe verification', () => {
  const code = generateOtpCode();
  assert.match(code, /^\d{6}$/);
  assert.equal(normalizeDigits('০১২ ৩৪৫'), '012345');

  const hash = hashOtpCode(pepper, 'challenge-1', '482910');
  assert.match(hash, /^[a-f0-9]{64}$/);
  assert.equal(verifyOtpHash(hash, pepper, 'challenge-1', '482910'), true);
  assert.equal(verifyOtpHash(hash, pepper, 'challenge-1', '482911'), false);
  assert.equal(verifyOtpHash(hash, pepper, 'challenge-2', '482910'), false);
});

test('Phase 2: RFC 6238 TOTP generation, anti-replay, URI, and AES-256-GCM secret encryption', () => {
  const secret = generateTotpSecret();
  assert.match(secret, /^[A-Z2-7]{32}$/);
  const uri = buildTotpUri(secret, 'vet@clinic.example');
  assert.ok(uri.startsWith('otpauth://totp/Palito%3Avet%40clinic.example?secret='));

  const encrypted = encryptTotpSecret(pepper, secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptTotpSecret(pepper, encrypted), secret);
  // Tampered ciphertext must throw
  const tampered = `${encrypted.slice(0, -1)}${encrypted.endsWith('0') ? '1' : '0'}`;
  assert.throws(() => decryptTotpSecret(pepper, tampered));

  const now = 1_767_000_000_000;
  const step = Math.floor(now / 30_000);
  const validCode = computeTotpCode(secret, step);
  assert.match(validCode, /^\d{6}$/);

  const first = verifyTotpCode(secret, validCode, now, null);
  assert.equal(first.valid, true);
  if (first.valid) {
    assert.equal(first.step, BigInt(step));
    // Replaying the same step must be rejected
    const replay = verifyTotpCode(secret, validCode, now, first.step);
    assert.equal(replay.valid, false);
  }
  assert.equal(verifyTotpCode(secret, '000000', now, null).valid, false);
});

test('Phase 2 & 3: config validates free OTP, SMTP, TOTP pepper, and Gemini models strictly', () => {
  const prodBase = {
    NODE_ENV: 'production',
    DEPLOYMENT_TIER: 'staging',
    WEB_ORIGIN: 'https://palito.example',
    CORS_ORIGINS: 'https://palito.example',
    DATABASE_URL:
      'postgresql://palito_runtime:runtime-secret-123456@db.palito.internal/palito?sslmode=verify-full',
    AUTH_MODE: 'firebase',
    FIREBASE_PROJECT_ID: 'palito-real-01',
  };

  assert.throws(
    () => loadConfig({ ...prodBase, OTP_EMAIL_PROVIDER: 'console' }),
    /Production forbids console OTP delivery/,
  );
  assert.throws(
    () => loadConfig({ ...prodBase, OTP_EMAIL_PROVIDER: 'smtp' }),
    /SMTP OTP delivery requires/,
  );
  assert.throws(
    () =>
      loadConfig({
        ...prodBase,
        OTP_EMAIL_PROVIDER: 'smtp',
        SMTP_HOST: 'smtp.gmail.com',
        SMTP_USER: 'palito@gmail.com',
        SMTP_PASS: 'app-password-secret',
        SMTP_FROM: 'Palito <palito@gmail.com>',
      }),
    /OTP_SECRET_PEPPER/,
  );
  const validSmtp = loadConfig({
    ...prodBase,
    OTP_EMAIL_PROVIDER: 'smtp',
    SMTP_HOST: 'smtp.gmail.com',
    SMTP_USER: 'palito@gmail.com',
    SMTP_PASS: 'app-password-secret',
    SMTP_FROM: 'Palito <palito@gmail.com>',
    OTP_SECRET_PEPPER: pepper,
    STAFF_FREE_MFA_ENABLED: 'true',
  });
  assert.equal(validSmtp.OTP_EMAIL_PROVIDER, 'smtp');
  assert.equal(validSmtp.STAFF_FREE_MFA_ENABLED, true);

  // Gemini config validation: blocks deprecated models and missing API key
  assert.throws(
    () => loadConfig({ ...prodBase, AI_ADVISORY_PROVIDER: 'gemini' }),
    /Gemini AI requires GEMINI_API_KEY/,
  );
  for (const deprecated of ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-1.5-pro']) {
    assert.throws(
      () =>
        loadConfig({
          ...prodBase,
          AI_ADVISORY_PROVIDER: 'gemini',
          GEMINI_API_KEY: 'AIzaSy-test-key-1234567890',
          GEMINI_MODEL: deprecated,
        }),
      /Deprecated Gemini model/,
    );
  }
  assert.throws(
    () => loadConfig({ ...prodBase, AI_CHAT_ENABLED: 'true' }),
    /Production AI chat requires an active AI provider/,
  );
  const validGemini = loadConfig({
    ...prodBase,
    AI_ADVISORY_PROVIDER: 'gemini',
    GEMINI_API_KEY: 'AIzaSy-test-key-1234567890',
    GEMINI_MODEL: 'gemini-helium',
    AI_CHAT_ENABLED: 'true',
  });
  assert.equal(validGemini.AI_ADVISORY_PROVIDER, 'gemini');
  assert.equal(validGemini.GEMINI_MODEL, 'gemini-helium');
  assert.equal(validGemini.AI_CHAT_ENABLED, true);
});

test('Phase 3: Gemini multimodal vet advisory passes base64 image + JSON schema and fails closed on bad output', async () => {
  const capturedCalls: Record<string, unknown>[] = [];
  const runner: GeminiInteractionRunner = {
    async create(params) {
      capturedCalls.push(params);
      return {
        id: 'inter-1',
        output_text: JSON.stringify({
          priority: 'urgent_contact',
          observations: ['breathing', 'appetite'],
        }),
      };
    },
  };

  const result = await requestAdvisory(
    {
      AI_ADVISORY_PROVIDER: 'gemini',
      OPENAI_API_KEY: undefined,
      GEMINI_API_KEY: 'AIzaSy-test-key-1234567890',
      GEMINI_MODEL: 'gemini-helium',
    },
    {
      model: 'gemini-helium',
      observations: 'Cow breathing heavily and stopped eating since morning',
      locale: 'bn',
      photo: { bytes: Uint8Array.from([137, 80, 78, 71]), contentType: 'image/png' },
    },
    5_000,
    fetch,
    runner,
  );

  assert.ok(result);
  assert.match(result, /যত দ্রুত সম্ভব পশুচিকিৎসকের সঙ্গে যোগাযোগ করুন/);
  assert.match(result, /শ্বাসপ্রশ্বাসে পরিবর্তন/);
  assert.equal(capturedCalls.length, 1);
  assert.equal(capturedCalls[0]?.model, 'gemini-helium');
  assert.equal(capturedCalls[0]?.store, false);
  const inputBlocks = capturedCalls[0]?.input as Array<Record<string, unknown>>;
  assert.equal(inputBlocks.length, 2);
  assert.equal(inputBlocks[1]?.type, 'image');
  assert.equal(inputBlocks[1]?.mime_type, 'image/png');

  // Bad JSON fails closed with null
  const badResult = await requestAdvisory(
    {
      AI_ADVISORY_PROVIDER: 'gemini',
      OPENAI_API_KEY: undefined,
      GEMINI_API_KEY: 'AIzaSy-test-key-1234567890',
      GEMINI_MODEL: 'gemini-helium',
    },
    { model: 'gemini-helium', observations: 'test', locale: 'en' },
    5_000,
    fetch,
    { async create() { return { output_text: 'not-json' }; } },
  );
  assert.equal(badResult, null);
});

test('Phase 3: AiChatService enforces ownership, daily quota, PII redaction, and multi-turn Gemini previous_interaction_id', async () => {
  const farmer: AccountPrincipal = {
    userId: 'farmer-1',
    displayName: 'Rahim',
    locale: 'bn',
    status: 'ACTIVE',
    memberships: [],
    capabilities: ['profile:read', 'profile:rename'],
    firebaseUid: 'fb-farmer-1',
  };

  let savedCount = 0;
  let storedLastInteractionId: string | null = null;
  const geminiRequests: Record<string, unknown>[] = [];
  const runner: GeminiInteractionRunner = {
    async create(params) {
      geminiRequests.push(params);
      return {
        id: `gemini-turn-${geminiRequests.length}`,
        output_text: JSON.stringify({
          reply: 'পশুটির তাপমাত্রা লক্ষ্য রাখুন এবং দ্রুত পশুচিকিৎসকের সাথে যোগাযোগ করুন।',
          urgency: 'urgent_vet',
          suggestedActions: ['urgent_visit', 'book_vet'],
        }),
      };
    },
  };

  const mockDb = {
    prisma: {
      animal: {
        count: async () => 1,
        findUnique: async ({ where }: { where: { id: string } }) =>
          where.id === 'animal-own'
            ? {
                id: 'animal-own',
                ownerId: 'farmer-1',
                name: 'Shapla',
                tag: 'LOCAL-1',
                species: 'cattle',
                breed: 'Local',
                weightKg: { toString: () => '280' },
                status: 'ACTIVE',
                farm: { name: 'Shapla Farm', district: 'Dhaka' },
                records: [],
                reminders: [],
              }
            : where.id === 'animal-foreign'
              ? {
                  id: 'animal-foreign',
                  ownerId: 'other-farmer',
                  name: 'Foreign Cow',
                  tag: 'OTHER-1',
                  species: 'cattle',
                  breed: 'Local',
                  weightKg: { toString: () => '300' },
                  status: 'ACTIVE',
                  farm: { name: 'Other Farm', district: 'Bogra' },
                  records: [],
                  reminders: [],
                }
              : null,
      },
      farm: { count: async () => 1 },
      appointment: { count: async () => 0 },
      aiChatThread: {
        findFirst: async ({ where }: { where: { id: string; ownerId: string } }) =>
          where.id === 'thread-1' && where.ownerId === 'farmer-1'
            ? { id: 'thread-1', animalId: 'animal-own', lastInteractionId: storedLastInteractionId }
            : null,
        create: async () => ({ id: 'thread-1' }),
        update: async ({ data }: { data: { lastInteractionId?: string | null } }) => {
          if (data.lastInteractionId !== undefined) {
            storedLastInteractionId = data.lastInteractionId;
          }
          return { id: 'thread-1' };
        },
      },
      aiChatMessage: {
        count: async () => savedCount,
        create: async ({ data }: { data: { sender: string; content: string; urgency?: string; model?: string } }) => {
          if (data.sender === 'USER') savedCount++;
          return {
            id: `msg-${savedCount}-${data.sender}`,
            sender: data.sender,
            content: data.content,
            urgency: data.urgency ?? null,
            model: data.model ?? null,
            createdAt: new Date(),
          };
        },
      },
      $transaction: async <T>(fn: (tx: unknown) => Promise<T>) =>
        fn({
          $executeRaw: async () => 1,
          aiChatThread: mockDb.prisma.aiChatThread,
          aiChatMessage: mockDb.prisma.aiChatMessage,
        }),
    },
  } as unknown as DatabaseService;

  const config = testConfig({
    AUTH_MODE: 'emulator',
    FIREBASE_PROJECT_ID: 'demo-palito',
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    AI_ADVISORY_PROVIDER: 'gemini',
    GEMINI_API_KEY: 'AIzaSy-test-key-1234567890',
    GEMINI_MODEL: 'gemini-helium',
    AI_CHAT_ENABLED: 'true',
  });
  const service = new AiChatService(mockDb, config, createLogger(config));

  // 1. Cross-owner animal ID must be rejected (404) before calling Gemini
  await assert.rejects(
    service.sendMessage(
      farmer,
      { animalId: 'animal-foreign', message: 'Is this cow healthy?', locale: 'en' },
      runner,
    ),
    /not accessible/,
  );
  assert.equal(geminiRequests.length, 0);

  // 2. Turn 1 succeeds, strips phone/email PII from prompt, saves interaction ID
  const turn1 = await service.sendMessage(
    farmer,
    {
      animalId: 'animal-own',
      message: 'My cow has fever, call +8801712345678 or test@example.com',
      locale: 'bn',
    },
    runner,
  );
  assert.equal(turn1.provider, 'gemini');
  assert.equal(turn1.model, 'gemini-helium');
  assert.equal(turn1.assistantMessage.urgency, 'urgent_vet');
  assert.deepEqual(turn1.suggestedActions, ['urgent_visit', 'book_vet']);
  assert.equal(storedLastInteractionId, 'gemini-turn-1');
  const turn1Prompt = JSON.stringify(geminiRequests[0]?.input);
  assert.ok(!turn1Prompt.includes('01712345678'));
  assert.ok(!turn1Prompt.includes('test@example.com'));

  // 3. Turn 2 chains previous_interaction_id automatically
  await service.sendMessage(
    farmer,
    { threadId: 'thread-1', message: 'Should I isolate her now?', locale: 'bn' },
    runner,
  );
  assert.equal(geminiRequests[1]?.previous_interaction_id, 'gemini-turn-1');

  // 4. Daily quota (30/day) blocks 31st turn
  savedCount = 30;
  await assert.rejects(
    service.sendMessage(farmer, { message: 'One more question', locale: 'en' }, runner),
    /limit \(30\/day\) reached/,
  );

  // 5. Non-farmer stakeholders (Vet/Bank/Insurer/Admin) are forbidden from AI Assistant
  const vetPrincipal: AccountPrincipal = {
    ...farmer,
    userId: 'vet-1',
    memberships: [{ id: 'm-1', organizationId: 'org-1', role: 'VET' }],
  };
  await assert.rejects(
    service.listThreads(vetPrincipal),
    /farmer accounts only/i,
  );
  await assert.rejects(
    service.sendMessage(vetPrincipal, { message: 'Hello', locale: 'en' }, runner),
    /farmer accounts only/i,
  );

  // 6. Banglish fever query in local-grounded mode returns urgent fever guidance without leaking backend/.env
  savedCount = 0;
  const localConfig = testConfig({
    AUTH_MODE: 'emulator',
    FIREBASE_PROJECT_ID: 'demo-palito',
    FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
    AI_ADVISORY_PROVIDER: 'disabled',
    AI_CHAT_ENABLED: 'true',
  });
  const localService = new AiChatService(mockDb, localConfig, createLogger(localConfig));
  const banglishReply = await localService.sendMessage(farmer, {
    animalId: 'animal-own',
    message: 'gorom hoye jacche or shorir',
    locale: 'bn',
  });
  assert.equal(banglishReply.assistantMessage.urgency, 'urgent_vet');
  assert.ok(banglishReply.suggestedActions.includes('urgent_visit'));
  assert.match(banglishReply.assistantMessage.content, /জ্বরের লক্ষণ|জরুরি ভিজিট/);
  assert.ok(!banglishReply.assistantMessage.content.includes('backend/.env'));
});

test('Phase 1-3 HTTP harness: /auth/methods works, OTP requires CSRF, batch collateral & AI chat fail closed with 401', async () => {
  const { app } = await harness({
    env: {
      OTP_EMAIL_PROVIDER: 'console',
      STAFF_FREE_MFA_ENABLED: 'true',
      AI_CHAT_ENABLED: 'true',
      FINANCE_SANDBOX_ENABLED: 'true',
    },
  });
  try {
    const server = app.getHttpServer();

    const methods = await request(server).get('/api/v1/auth/methods').expect(200);
    assert.equal(methods.body.emailOtp, true);
    assert.equal(methods.body.staffFreeMfa, true);
    assert.equal(methods.body.phoneOtpEmulatorBridge, false);

    // Mobile emulator phone bridge fails closed (503) when AUTH_MODE is not emulator
    await request(server)
      .post('/api/v1/auth/phone-otp/request')
      .set('X-Palito-Client', 'mobile')
      .send({ phoneNumber: '+8801714829310' })
      .expect(503);
    await request(server)
      .post('/api/v1/auth/staff-mfa/password-login')
      .set('X-Palito-Client', 'mobile')
      .send({ email: 'vet@palito.example', password: 'PalitoLocalStaff#2026' })
      .expect(503);

    // Email OTP request without CSRF must be blocked (403)
    await request(server)
      .post('/api/v1/auth/email-otp/request')
      .send({ email: 'farmer@example.com', locale: 'bn' })
      .expect(403);

    // Browser cross-origin request spoofing X-Palito-Client: mobile must still be blocked (403)
    await request(server)
      .post('/api/v1/auth/email-otp/request')
      .set('Origin', 'http://localhost:3000')
      .set('X-Palito-Client', 'mobile')
      .send({ email: 'farmer@example.com', locale: 'bn' })
      .expect(403);

    // Forged mobile bearer token (palito_otp.* / palito_staff.*) must fail closed (401)
    await request(server)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer palito_otp.forged-invalid-token')
      .expect(401);
    await request(server)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer palito_staff.forged-invalid-token')
      .expect(401);

    // Batch collateral eligibility and AI chat endpoints require authentication (401)
    await request(server).get('/api/v1/animals/collateral-eligibility').expect(401);
    await request(server).get('/api/v1/ai/chat/threads').expect(401);
    await request(server)
      .post('/api/v1/ai/chat/messages')
      .send({ message: 'Hello' })
      .expect(401);
  } finally {
    await app.close();
  }
});
