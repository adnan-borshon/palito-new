import "reflect-metadata";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Test } from "@nestjs/testing";
import request from "supertest";
import {
  BadRequestException,
  HttpException,
  PayloadTooLargeException,
  ServiceUnavailableException,
} from "@nestjs/common";
import { AppModule } from "../src/app.module.js";
import { configureApplication } from "../src/application.js";
import { DatabaseService } from "../src/platform/database.js";
import { IDENTITY_VERIFIER } from "../src/platform/auth.js";
import { createLogger } from "../src/platform/logger.js";
import {
  MAX_VOICE_AUDIO_BYTES,
  VoiceTranscribeService,
  normalizeVoiceAudioMime,
} from "../src/extensions/voice-transcribe.service.js";
import type { GeminiInteractionRunner } from "../src/extensions/vet-advisory.js";
import type { AccountPrincipal } from "../src/identity/accounts.js";
import { testConfig } from "./helpers.js";

const farmerPrincipal: AccountPrincipal = {
  userId: "00000000-0000-4000-8000-000000000101",
  firebaseUid: "farmer-voice-uid",
  displayName: "Rahim Farmer",
  locale: "bn",
  status: "ACTIVE",
  memberships: [],
  capabilities: ["profile:read"],
};

test("normalizeVoiceAudioMime allows standard browser/mobile audio types and rejects non-audio", () => {
  assert.equal(normalizeVoiceAudioMime("audio/webm;codecs=opus"), "audio/webm");
  assert.equal(normalizeVoiceAudioMime("audio/mp4"), "audio/mp4");
  assert.equal(normalizeVoiceAudioMime("audio/m4a"), "audio/mp4");
  assert.equal(normalizeVoiceAudioMime("audio/x-m4a"), "audio/mp4");
  assert.equal(normalizeVoiceAudioMime("audio/ogg; codecs=opus"), "audio/ogg");
  assert.equal(normalizeVoiceAudioMime("audio/wav"), "audio/wav");
  assert.equal(normalizeVoiceAudioMime("audio/mpeg"), "audio/mpeg");
  assert.equal(normalizeVoiceAudioMime("image/png"), null);
  assert.equal(normalizeVoiceAudioMime("application/json"), null);
  assert.equal(normalizeVoiceAudioMime("text/plain"), null);
  assert.equal(normalizeVoiceAudioMime(undefined), null);
});

test("VoiceTranscribeService transcribes field-aware Bangla & English audio via Gemini with store=false and no audio logging", async () => {
  const logs: string[] = [];
  const config = testConfig({
    BANGLA_VOICE_ENABLED: "true",
    AUTH_MODE: "firebase",
    FIREBASE_PROJECT_ID: "palito-voice-test",
    AI_ADVISORY_PROVIDER: "gemini",
    GEMINI_API_KEY: "test-gemini-key-0000000000000001",
    GEMINI_MODEL: "gemini-3.5-flash-lite",
  });
  const service = new VoiceTranscribeService(
    config,
    createLogger(
      { ...config, LOG_LEVEL: "info" },
      { write: (line: string) => logs.push(line) },
    ),
  );

  const calls: Array<Record<string, unknown>> = [];
  const fakeAudio = Buffer.alloc(512, 0x41);

  const districtRunner: GeminiInteractionRunner = {
    async create(params) {
      calls.push(params);
      return { output_text: JSON.stringify({ text: "  রংপুর  " }) };
    },
  };

  const districtResult = await service.transcribe(
    farmerPrincipal,
    {
      audio: fakeAudio,
      contentType: "audio/webm;codecs=opus",
      locale: "bn",
      fieldKind: "district",
      fieldLabel: "জেলা",
    },
    districtRunner,
  );
  assert.deepEqual(districtResult, { text: "রংপুর", locale: "bn" });
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.model, "gemini-3.5-flash-lite");
  assert.equal(calls[0]!.store, false);
  assert.match(String(calls[0]!.system_instruction), /রংপুর\/Rangpur/);
  const inputParts = calls[0]!.input as Array<Record<string, unknown>>;
  assert.equal(inputParts[1]!.type, "audio");
  assert.equal(inputParts[1]!.mime_type, "audio/webm");
  // Raw base64 audio must never appear in logs
  assert.ok(!logs.join("").includes(fakeAudio.toString("base64")));

  const numericRunner: GeminiInteractionRunner = {
    async create() {
      return { output_text: JSON.stringify({ text: "৳৫০,০০০" }) };
    },
  };
  const currencyResult = await service.transcribe(
    farmerPrincipal,
    {
      audio: fakeAudio,
      contentType: "audio/x-m4a",
      locale: "bn",
      fieldKind: "currency_bdt",
    },
    numericRunner,
  );
  assert.deepEqual(currencyResult, { text: "50000", locale: "bn" });

  const chatRunner: GeminiInteractionRunner = {
    async create() {
      return {
        output_text: JSON.stringify({
          text: "আমার গরুর গতকাল থেকে তীব্র জ্বর হয়েছে।",
        }),
      };
    },
  };
  const chatResult = await service.transcribe(
    farmerPrincipal,
    {
      audio: fakeAudio,
      contentType: "audio/mp4",
      locale: "bn",
      fieldKind: "ai_chat",
    },
    chatRunner,
  );
  assert.deepEqual(chatResult, {
    text: "আমার গরুর গতকাল থেকে তীব্র জ্বর হয়েছে।",
    locale: "bn",
  });
});

test("VoiceTranscribeService enforces validation, feature flags, error safety, and daily quota", async () => {
  const disabledConfig = testConfig({ BANGLA_VOICE_ENABLED: "false" });
  const silentLogger = createLogger(disabledConfig);
  const disabledService = new VoiceTranscribeService(disabledConfig, silentLogger);
  await assert.rejects(
    () =>
      disabledService.transcribe(farmerPrincipal, {
        audio: Buffer.alloc(256, 1),
        contentType: "audio/webm",
      }),
    ServiceUnavailableException,
  );

  const activeConfig = testConfig({
    BANGLA_VOICE_ENABLED: "true",
    AUTH_MODE: "firebase",
    FIREBASE_PROJECT_ID: "palito-voice-test",
    AI_ADVISORY_PROVIDER: "gemini",
    GEMINI_API_KEY: "test-gemini-key-0000000000000001",
    GEMINI_MODEL: "gemini-3.5-flash-lite",
  });
  const activeService = new VoiceTranscribeService(activeConfig, silentLogger);

  // Unsupported MIME
  await assert.rejects(
    () =>
      activeService.transcribe(farmerPrincipal, {
        audio: Buffer.alloc(256, 1),
        contentType: "image/jpeg",
      }),
    BadRequestException,
  );

  // Too short (< 100 bytes)
  await assert.rejects(
    () =>
      activeService.transcribe(farmerPrincipal, {
        audio: Buffer.alloc(20, 1),
        contentType: "audio/webm",
      }),
    BadRequestException,
  );

  // Oversized (> 2 MiB)
  await assert.rejects(
    () =>
      activeService.transcribe(farmerPrincipal, {
        audio: Buffer.alloc(MAX_VOICE_AUDIO_BYTES + 1, 1),
        contentType: "audio/webm",
      }),
    PayloadTooLargeException,
  );

  // Upstream failure returns safe 503 without leaking upstream secret
  const failingRunner: GeminiInteractionRunner = {
    async create() {
      throw new Error("upstream apiKey=secret-never-leak");
    },
  };
  await assert.rejects(
    () =>
      activeService.transcribe(
        farmerPrincipal,
        { audio: Buffer.alloc(256, 1), contentType: "audio/webm" },
        failingRunner,
      ),
    (err: unknown) =>
      err instanceof ServiceUnavailableException &&
      !err.message.includes("secret-never-leak"),
  );

  // Daily quota cap (150/day) rejects 151st call with 429
  const quotaUser: AccountPrincipal = {
    ...farmerPrincipal,
    userId: "00000000-0000-4000-8000-000000000999",
  };
  const fastRunner: GeminiInteractionRunner = {
    async create() {
      return { output_text: JSON.stringify({ text: "শাপলা" }) };
    },
  };
  const sample = Buffer.alloc(256, 2);
  for (let i = 0; i < 150; i++) {
    await activeService.transcribe(
      quotaUser,
      { audio: sample, contentType: "audio/webm" },
      fastRunner,
    );
  }
  await assert.rejects(
    () =>
      activeService.transcribe(
        quotaUser,
        { audio: sample, contentType: "audio/webm" },
        fastRunner,
      ),
    (err: unknown) => err instanceof HttpException && err.getStatus() === 429,
  );
});

test("POST /api/v1/ai/transcribe HTTP boundary requires auth, rejects bad queries/MIME, and bounds body size", async () => {
  const config = testConfig({ BANGLA_VOICE_ENABLED: "true" });
  const logger = createLogger(config);
  const module = await Test.createTestingModule({
    imports: [AppModule.register(config, logger)],
  })
    .overrideProvider(DatabaseService)
    .useValue({ ping: async () => {} })
    .overrideProvider(IDENTITY_VERIFIER)
    .useValue({
      verifyIdToken: async (token: string) =>
        token === "valid-farmer" ? farmerPrincipal : null,
    })
    .compile();

  const app = module.createNestApplication({ bodyParser: false, logger: false });
  configureApplication(app, config, logger);
  await app.init();

  try {
    // Unauthenticated must be 401
    await request(app.getHttpServer())
      .post("/api/v1/ai/transcribe")
      .set("Content-Type", "audio/webm")
      .send(Buffer.alloc(256, 1))
      .expect(401);

    // Invalid locale query param rejected with 400
    await request(app.getHttpServer())
      .post("/api/v1/ai/transcribe?locale=fr")
      .set("Authorization", "Bearer valid-farmer")
      .set("Content-Type", "audio/webm")
      .send(Buffer.alloc(256, 1))
      .expect(400);

    // Non-audio JSON body rejected with 400
    await request(app.getHttpServer())
      .post("/api/v1/ai/transcribe?locale=bn&fieldKind=district")
      .set("Authorization", "Bearer valid-farmer")
      .set("Content-Type", "application/json")
      .send({ text: "not audio" })
      .expect(400);

    // Oversized audio payload rejected with 413 by express.raw
    await request(app.getHttpServer())
      .post("/api/v1/ai/transcribe?locale=bn")
      .set("Authorization", "Bearer valid-farmer")
      .set("Content-Type", "audio/webm")
      .send(Buffer.alloc(MAX_VOICE_AUDIO_BYTES + 1024, 1))
      .expect(413);
  } finally {
    await app.close();
  }
});
