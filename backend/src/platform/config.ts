import { z } from 'zod';

const integer = (fallback: number, min: number, max: number) =>
  z.preprocess(value => value === undefined ? fallback : value, z.coerce.number().int().min(min).max(max));
const origin = z.string().url().refine(value => {
  if (!URL.canParse(value)) return false;
  const url = new URL(value);
  return ['http:', 'https:'].includes(url.protocol) && url.origin === value && !url.username && !url.password;
});
const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DEPLOYMENT_TIER: z.enum(['development', 'test', 'staging', 'production']).optional(),
  HOST: z.enum(['127.0.0.1', '0.0.0.0', '::1']).default('127.0.0.1'),
  PORT: integer(4000, 1, 65535),
  DATABASE_URL: z.string().url().refine(value => URL.canParse(value) && ['postgres:', 'postgresql:'].includes(new URL(value).protocol)),
  CORS_ORIGINS: z.string().default('').transform(value => value ? value.split(',').map(item => item.trim()) : []).pipe(z.array(origin)),
  LOG_LEVEL: z.enum(['silent', 'error', 'warn', 'info', 'debug']).default('info'),
  BODY_LIMIT_BYTES: integer(262144, 1024, 1048576),
  RATE_LIMIT_MAX: integer(120, 1, 10000),
  SYNC_RATE_LIMIT_MAX: integer(600, 1, 10000),
  RATE_LIMIT_WINDOW_MS: integer(60000, 1000, 3600000),
  DATABASE_TIMEOUT_MS: integer(2000, 100, 10000),
  SWAGGER_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  AUTH_MODE: z.enum(['disabled', 'firebase', 'emulator']).default('disabled'),
  FIREBASE_PROJECT_ID: z.string().regex(/^[a-z][a-z0-9-]{4,62}$/).default('demo-palito'),
  WEB_ORIGIN: origin.default('http://localhost:3000'),
  PUSH_PILOT_ENABLED:z.enum(['true','false']).default('false').transform(value=>value==='true'),
  PUSH_PROVIDER:z.enum(['disabled','expo']).default('disabled'),
  EXPO_ACCESS_TOKEN:z.string().regex(/^\S{12,512}$/).optional(),
  EXPO_PUSH_PROJECT_ID:z.uuid().optional(),
  CALVES_ENABLED: z.enum(['true','false']).default('false').transform(value=>value==='true'),
  VACCINES_ENABLED: z.enum(['true','false']).default('false').transform(value=>value==='true'),
  AREA_ALERTS_ENABLED: z.enum(['true','false']).default('false').transform(value=>value==='true'),
  PARTNERSHIPS_ENABLED: z.enum(['true','false']).default('false').transform(value=>value==='true'),
  BANGLA_VOICE_ENABLED: z.enum(['true','false']).default('false').transform(value=>value==='true'),
  HEALTHCARE_NO_CHARGE_PILOT: z.enum(['true','false']).default('false').transform(value=>value==='true'),
  FINANCE_SANDBOX_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  PAYMENT_PROVIDER: z.enum(['disabled', 'sandbox']).default('disabled'),
  SANDBOX_WEBHOOK_SECRET: z.string().min(16).max(256).optional(),
  NOTIFICATION_CHANNEL_MODE: z.enum(['in-app-only', 'sandbox']).default('in-app-only'),
  WORKER_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  WORKER_POLL_MS: integer(5000, 500, 60000),
  WORKER_BATCH_SIZE: integer(25, 1, 100),
  EXTENSIONS_SANDBOX_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  TELEMETRY_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  AI_ADVISORY_PROVIDER: z.enum(['disabled', 'openai', 'gemini']).default('disabled'),
  OPENAI_API_KEY: z.string().regex(/^\S{16,512}$/).optional(),
  OPENAI_ADVISORY_MODEL: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{1,59}$/).optional(),
  GEMINI_API_KEY: z.string().regex(/^\S{16,512}$/).optional(),
  GEMINI_MODEL: z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._-]{1,59}$/).default('gemini-helium'),
  AI_CHAT_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  OTP_EMAIL_PROVIDER: z.enum(['disabled', 'console', 'smtp']).default('disabled'),
  OTP_SECRET_PEPPER: z.string().min(16).max(256).optional(),
  SMTP_HOST: z.string().regex(/^[A-Za-z0-9.-]{1,253}$/).optional(),
  SMTP_PORT: integer(465, 1, 65535),
  SMTP_SECURE: z.enum(['true', 'false']).default('true').transform(value => value === 'true'),
  SMTP_USER: z.string().min(1).max(254).optional(),
  SMTP_PASS: z.string().min(1).max(512).optional(),
  SMTP_FROM: z.string().min(3).max(254).optional(),
  TELEGRAM_BOT_TOKEN: z.string().regex(/^[0-9]{6,15}:[A-Za-z0-9_-]{20,128}$/).optional(),
  STAFF_FREE_MFA_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  CONSULTATION_VIDEO_PROVIDER: z.enum(['disabled', 'livekit']).default('disabled'),
  LIVEKIT_URL: z.string().url().refine(raw => {
    const url = new URL(raw);
    return url.origin === raw && url.protocol === 'wss:' && !url.username && !url.password && !url.port &&
      /^[a-z0-9-]+\.livekit\.cloud$/.test(url.hostname);
  }).optional(),
  LIVEKIT_API_KEY: z.string().regex(/^\S{8,128}$/).optional(),
  LIVEKIT_API_SECRET: z.string().regex(/^\S{16,512}$/).optional(),
  PRIVATE_FILE_STORAGE: z.enum(['postgresql', 's3']).default('postgresql'),
  PRIVATE_FILE_BACKFILL_ENABLED: z.enum(['true', 'false']).default('false').transform(value => value === 'true'),
  PRIVATE_FILE_S3_BUCKET: z.string().regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/).optional(),
  PRIVATE_FILE_S3_REGION: z.string().regex(/^[a-z][a-z0-9-]{1,31}$/).optional(),
  PRIVATE_FILE_S3_ENDPOINT: origin.optional(),
  DEMO_MODE: z.literal('false').default('false'),
});

export type DeploymentTier = 'development' | 'test' | 'staging' | 'production';
export type AppConfig = Readonly<
  Omit<z.infer<typeof schema>, 'CORS_ORIGINS' | 'DEPLOYMENT_TIER'> & {
    CORS_ORIGINS: readonly string[];
    DEPLOYMENT_TIER: DeploymentTier;
  }
>;
export const APP_CONFIG = Symbol('APP_CONFIG');
export class ConfigurationError extends Error {}

export function loadConfig(env: NodeJS.ProcessEnv): AppConfig {
  const result = schema.safeParse(env);
  if (!result.success) {
    const fields = [...new Set(result.error.issues.map(issue => issue.path[0]))].join(', ');
    throw new ConfigurationError(`Invalid configuration fields: ${fields}`);
  }
  const config = result.data;
  const deploymentTier: DeploymentTier = config.DEPLOYMENT_TIER ?? config.NODE_ENV;
  if (config.TELEMETRY_ENABLED && (config.AUTH_MODE === 'disabled' || config.EXTENSIONS_SANDBOX_ENABLED)) {
    throw new ConfigurationError('Physical sensor telemetry requires authenticated accounts and a dedicated deployment mode');
  }
  if (config.AI_ADVISORY_PROVIDER === 'openai' &&
      (!config.OPENAI_API_KEY || !config.OPENAI_ADVISORY_MODEL || config.AUTH_MODE === 'disabled')) {
    throw new ConfigurationError('OpenAI advisory requires provider credentials, an approved model and authenticated accounts');
  }
  if (config.AI_ADVISORY_PROVIDER === 'gemini') {
    if (!config.GEMINI_API_KEY || config.AUTH_MODE === 'disabled') {
      throw new ConfigurationError('Gemini AI requires GEMINI_API_KEY and authenticated accounts');
    }
    if (/^gemini-(?:1\.5|2\.0|2\.5)-/i.test(config.GEMINI_MODEL)) {
      throw new ConfigurationError('Deprecated Gemini model selected; use gemini-helium, gemini-3.5-flash-lite, or gemini-4-neon');
    }
  }
  if (config.AI_CHAT_ENABLED && config.NODE_ENV === 'production' && config.AI_ADVISORY_PROVIDER === 'disabled') {
    throw new ConfigurationError('Production AI chat requires an active AI provider (gemini)');
  }
  if (config.OTP_EMAIL_PROVIDER === 'console' && config.NODE_ENV === 'production') {
    throw new ConfigurationError('Production forbids console OTP delivery; configure SMTP');
  }
  if (config.OTP_EMAIL_PROVIDER === 'smtp' &&
      (!config.SMTP_HOST || !config.SMTP_USER || !config.SMTP_PASS || !config.SMTP_FROM)) {
    throw new ConfigurationError('SMTP OTP delivery requires SMTP_HOST, SMTP_USER, SMTP_PASS and SMTP_FROM');
  }
  if (config.NODE_ENV === 'production' &&
      (config.OTP_EMAIL_PROVIDER === 'smtp' || config.STAFF_FREE_MFA_ENABLED || !!config.TELEGRAM_BOT_TOKEN) &&
      (!config.OTP_SECRET_PEPPER || config.OTP_SECRET_PEPPER.length < 32)) {
    throw new ConfigurationError('Production OTP/TOTP requires OTP_SECRET_PEPPER of at least 32 characters');
  }
  if (config.CONSULTATION_VIDEO_PROVIDER === 'livekit' &&
      (!config.LIVEKIT_URL || !config.LIVEKIT_API_KEY || !config.LIVEKIT_API_SECRET || config.AUTH_MODE === 'disabled')) {
    throw new ConfigurationError('Consultation video requires LiveKit Cloud credentials and authenticated accounts');
  }
  const storageEndpoint = config.PRIVATE_FILE_S3_ENDPOINT ? new URL(config.PRIVATE_FILE_S3_ENDPOINT) : undefined;
  const needsS3Config = config.PRIVATE_FILE_STORAGE === 's3' ||
    config.PRIVATE_FILE_S3_BUCKET || config.PRIVATE_FILE_S3_REGION || storageEndpoint;
  if (needsS3Config && (!config.PRIVATE_FILE_S3_BUCKET || !config.PRIVATE_FILE_S3_REGION)) {
    throw new ConfigurationError('Private object storage requires a bucket and region');
  }
  if (config.PRIVATE_FILE_BACKFILL_ENABLED && config.PRIVATE_FILE_STORAGE !== 's3') {
    throw new ConfigurationError('Private file backfill requires the S3 storage mode');
  }
  if (storageEndpoint) {
    const local = ['localhost', '127.0.0.1', '[::1]'].includes(storageEndpoint.hostname);
    const hosted = ['production', 'staging'].includes(deploymentTier);
    if ((hosted && local) || (storageEndpoint.protocol !== 'https:' && (hosted || !local))) {
      throw new ConfigurationError('Private object storage requires HTTPS outside loopback development and test');
    }
  }
  if (config.PUSH_PILOT_ENABLED && (!config.EXPO_ACCESS_TOKEN || deploymentTier === 'production' || config.NOTIFICATION_CHANNEL_MODE === 'sandbox')) {
    throw new ConfigurationError('Push pilot requires explicit credentials and a non-production, non-simulated tier');
  }
  if (config.PUSH_PROVIDER === 'expo' && (!config.EXPO_ACCESS_TOKEN || !config.EXPO_PUSH_PROJECT_ID ||
    config.AUTH_MODE === 'disabled' || config.PUSH_PILOT_ENABLED || config.NOTIFICATION_CHANNEL_MODE === 'sandbox')) {
    throw new ConfigurationError('Expo push requires a project ID, access token, authenticated accounts and exclusive live configuration');
  }
  if (config.NODE_ENV === 'production' && !['staging', 'production'].includes(deploymentTier)) {
    throw new ConfigurationError('Production NODE_ENV allows only staging or production DEPLOYMENT_TIER');
  }
  if (config.NODE_ENV !== 'production' && deploymentTier !== config.NODE_ENV) {
    throw new ConfigurationError('DEPLOYMENT_TIER must match NODE_ENV outside production builds');
  }
  const emulator = env.FIREBASE_AUTH_EMULATOR_HOST;
  if (config.AUTH_MODE === 'emulator' && (config.NODE_ENV === 'production' || !config.FIREBASE_PROJECT_ID.startsWith('demo-') || !emulator || !/^(127\.0\.0\.1|localhost):[0-9]{2,5}$/.test(emulator))) throw new ConfigurationError('Emulator requires a local demo project');
  if (config.AUTH_MODE !== 'emulator' && emulator) throw new ConfigurationError('Unexpected Firebase emulator configuration');
  if (config.AUTH_MODE === 'firebase' && config.FIREBASE_PROJECT_ID.startsWith('demo-')) throw new ConfigurationError('Live Firebase requires a real project ID');
  if (config.NODE_ENV === 'production' && !config.WEB_ORIGIN.startsWith('https://')) throw new ConfigurationError('Production requires HTTPS web origin');
  if (config.NODE_ENV !== 'test' && new URL(config.DATABASE_URL).username !== 'palito_runtime') {
    throw new ConfigurationError('DATABASE_URL must use the dedicated palito_runtime role');
  }
  if (config.NODE_ENV === 'production') {
    if (
      deploymentTier === 'production' &&
      (
        config.SWAGGER_ENABLED ||
        env.FIREBASE_AUTH_EMULATOR_HOST ||
        config.PAYMENT_PROVIDER === 'sandbox' ||
        config.FINANCE_SANDBOX_ENABLED ||
        config.NOTIFICATION_CHANNEL_MODE === 'sandbox' ||
        config.SANDBOX_WEBHOOK_SECRET ||
        config.PARTNERSHIPS_ENABLED ||
        config.EXTENSIONS_SANDBOX_ENABLED
      )
    ) {
      throw new ConfigurationError('Production forbids development documentation, emulators and sandbox providers');
    }
    if (deploymentTier === 'staging' && (config.SWAGGER_ENABLED || env.FIREBASE_AUTH_EMULATOR_HOST)) {
      throw new ConfigurationError('Staging forbids development documentation and emulators');
    }
    if (config.CORS_ORIGINS.some(value => !value.startsWith('https://'))) throw new ConfigurationError('Production requires HTTPS CORS origins');
    if (new URL(config.DATABASE_URL).searchParams.get('sslmode') !== 'verify-full') {
      throw new ConfigurationError('Production database requires sslmode=verify-full');
    }
  }
  return Object.freeze({ ...config, DEPLOYMENT_TIER: deploymentTier, CORS_ORIGINS: Object.freeze(config.CORS_ORIGINS) });
}

export function pushEnabled(config: AppConfig) {
  return config.PUSH_PROVIDER === 'expo' || config.PUSH_PILOT_ENABLED;
}
