import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ConfigurationError,
  loadConfig,
  type DeploymentTier,
} from './config.js';

export interface MigrationManifestEntry {
  readonly id: string;
  readonly sha256: string;
}

export const EXPECTED_MIGRATION_MANIFEST: readonly MigrationManifestEntry[] = Object.freeze([
  {
    id: '20261115000100_core',
    sha256: 'a85d31e37053b6d1e73a104d7d761e0eaa5cad8c6ebd9b6fe59fa6aee4041c72',
  },
  {
    id: '20261115000200_integrity',
    sha256: '32a52d22a25bbc40f0f7029e1e779184ef88a3ae34ef0a1ffe4dc3d51a48ef41',
  },
  {
    id: '20261115000300_sessions',
    sha256: 'd95e11ff5e74a7b8e803c7ea14785e188d02c6978ed7db5512ee9e6dc02a90dc',
  },
  {
    id: '20261115000400_identity_administration',
    sha256: '66f09fe0ee59c7e22d9788fc4634894c2156810f7e8b4fe283341475e4e60b5e',
  },
  {
    id: '20261115000500_healthcare',
    sha256: 'e74325d9bbcd10d236b38999508015f5ec98c53a34e4c98fc4ffb108a56bd9c5',
  },
  {
    id: '20261115000600_jobs_notifications_ops',
    sha256: 'b61209e5378f8891978a591c299ba43a0b69c84946d2fe56b639792fca62ac9c',
  },
  {
    id: '20261115000700_lending_ledger_sandbox',
    sha256: 'c4b6bc85361f0a9149aca04b307f4cb3c8c6e56e3b8bf3c41839488223c79309',
  },
  {
    id: '20261115000800_insurance_claim_settlement_sandbox',
    sha256: '208866db3c9d12fadfb294a27e6b6d2b01ee1d95f8fbf118483627300c984930',
  },
  {
    id: '20261115000900_extensions_iot_ai_commerce_content',
    sha256: 'dedd9b12299678b0b7a8600418ac8ad3b2231147f977ddf29f26693bfb497cb1',
  },
  {
    id: '20261222001000_calf_growth',
    sha256: 'ec82d8430fbb949d0755d95e1798b7d71480ce4ef3c6ca840147be7acaedd74e',
  },
  { id: '20261222001100_vaccine_cards', sha256: 'da6ee162824a06f6d170be7aa595a81a949a041b9a73aa6bcb9ed922bfd64b9c' },
  { id: '20261222001200_area_warnings', sha256: '204f699825968c1f9c7b357079a8e950cf12857cfc485b3280033e13a72bdfb5' },
  { id: '20261222001300_local_partnerships', sha256: 'b3256d10434e31a812d4823618eaaaec954ba5513a9b73111f670be67b4ee033' },
  { id: '20261222001400_opt_in_push', sha256: 'daf429665bfd2533bd0b7ec6fd766c86877ce43f33bb6053b78242982f6e1074' },
  { id: '20261227001500_workspace_revisions', sha256: '99db904fac1af91a686b9fc391bb0b6162fc6a8964571f2aac686b77cb0771f4' },
  { id: '20261227001600_farmer_account_activation', sha256: '03c00afe5c7ab13728a68c1cc3b7261557ead659d8ff7761aad15aaeb87b9df3' },
  { id: '20261227001700_veterinary_advisory', sha256: 'e05b10c3661c0c36d81f6440f5dbed7785225086c2cffc52d28767725c431bdd' },
  { id: '20261227001800_consultation_video', sha256: 'a86eb2c1f29e89046e1d3ccfbd9e9ff9afb68a6217ff402e690385929b3429a7' },
  { id: '20261227001900_private_object_storage', sha256: 'f42445c36990462a8cbc7be5415fe91df8cca96f719219b4ac5b8dcafe003dbc' },
  { id: '20261227002000_physical_sensor_telemetry', sha256: '179599549dfce3e0163c91a557291c72899e073b1743d82fc2039e13bb3b9cf0' },
  { id: '20261228002100_expo_push_receipts', sha256: 'e77b6c6a755ead44df346d87581f333cbc6f213fc3f41ca50d086978756de76c' },
  { id: '20261228002200_valuation_requests', sha256: '616dc2fe9ad5ad262b3a396ccfd502ca872150bd890e44ab8a7713656ff21862' },
  { id: '20261228002300_urgent_visits', sha256: 'c4dc90b95bcfc9d1dc1ae00fee73c7512134edc0a4cb87ff563cc21bb9e4e8f4' },
  { id: '20261228002400_support_requests', sha256: '47dbf4c893371bb7d132bc0f7e0ae9495d181e35974a8bbe9316206bcc4a9ce4' },
  { id: '20261229002500_free_otp_and_gemini_chat', sha256: 'e48ebad486cab84d5fa08c36f427d9a784a6be9e2aca96e108625580f8104ea4' },
  { id: '20261229002600_otp_and_chat_runtime_grants', sha256: 'a7aeb1756cbbc73c48b8cc483540763e3e3781946d9cb7a65ee2f2e19ff31273' },
  { id: '20261230002700_mobile_shared_sessions', sha256: 'fffcf359831c750515aff2d96d7f97b7f27dc0e4ca729e29914bc12e79e55d71' },
  { id: '20270101002800_farm_photos', sha256: '7333fbc29ae765e091ec76dfa5586c4b337b249caca4335dc0da2bf38357fb2b' },
]);

export const PILOT_OWNERS = Object.freeze({
  productPolicy: 'product-owner',
  engineeringApiDb: 'backend-engineering-owner',
  frontendClients: 'client-engineering-owner',
  qaSecurity: 'security-qa-reviewer',
  operationsOnCall: 'platform-operations-owner',
});

export const PILOT_SLO_TARGETS = Object.freeze({
  readP95Ms: 500,
  writeP95Ms: 800,
  queueStartMaxSeconds: 60,
  candidateRpoHours: 1,
  candidateRtoHours: 4,
});

function defaultMigrationsDirectory(): string {
  const here = fileURLToPath(new URL('.', import.meta.url));
  return resolve(here, '../../prisma/migrations');
}

export function verifyMigrationHistory(migrationsDir = defaultMigrationsDirectory()): {
  readonly migrationCount: number;
  readonly verifiedIds: readonly string[];
  readonly strategy: 'expand-backfill-contract-forward-repair';
} {
  if (!existsSync(migrationsDir)) {
    throw new ConfigurationError('Prisma migrations directory not found');
  }
  const actualDirs = readdirSync(migrationsDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const expectedIds = EXPECTED_MIGRATION_MANIFEST.map((entry) => entry.id);
  if (
    actualDirs.length !== expectedIds.length ||
    actualDirs.some((id, idx) => id !== expectedIds[idx])
  ) {
    throw new ConfigurationError(
      `Migration history mismatch: expected ${expectedIds.length} reviewed migrations`,
    );
  }

  for (const expected of EXPECTED_MIGRATION_MANIFEST) {
    const sqlPath = join(migrationsDir, expected.id, 'migration.sql');
    if (!existsSync(sqlPath)) {
      throw new ConfigurationError(`Missing migration.sql in ${expected.id}`);
    }
    const normalizedSql = readFileSync(sqlPath, 'utf8').replace(/\r\n/g, '\n');
    if (
      /\bGRANT\b[^;]*?_prisma_migrations[^;]*?\bTO\b[^;]*?\bpalito_runtime\b/i.test(
        normalizedSql,
      )
    ) {
      throw new ConfigurationError(
        `Forbidden _prisma_migrations grant to palito_runtime in ${expected.id}`,
      );
    }
    if (/\bDROP\s+SCHEMA\b|\bTRUNCATE\s+TABLE\b/i.test(normalizedSql)) {
      throw new ConfigurationError(
        `Forbidden destructive DDL detected in ${expected.id}`,
      );
    }
    const digest = createHash('sha256').update(normalizedSql, 'utf8').digest('hex');
    if (digest !== expected.sha256) {
      throw new ConfigurationError(
        `Immutable migration checksum mismatch in ${expected.id}`,
      );
    }
  }

  return Object.freeze({
    migrationCount: EXPECTED_MIGRATION_MANIFEST.length,
    verifiedIds: Object.freeze([...expectedIds]),
    strategy: 'expand-backfill-contract-forward-repair',
  });
}

export interface DeploymentPreflightOptions {
  readonly migrationsDir?: string;
  readonly requireMigrationUrl?: boolean;
}

export interface DeploymentPreflightReport {
  readonly ready: true;
  readonly tier: DeploymentTier;
  readonly nodeEnv: 'development' | 'test' | 'production';
  readonly migrationCount: number;
  readonly migrationStrategy: 'expand-backfill-contract-forward-repair';
  readonly featureGates: {
    readonly authMode: 'disabled' | 'firebase' | 'emulator';
    readonly healthcareNoChargePilot: boolean;
    readonly workerEnabled: boolean;
    readonly notificationChannelMode: 'in-app-only' | 'sandbox';
    readonly pushProvider: 'disabled' | 'expo';
    readonly financeSandboxEnabled: boolean;
    readonly paymentProvider: 'disabled' | 'sandbox';
    readonly extensionsSandboxEnabled: boolean;
    readonly aiAdvisoryProvider: 'disabled' | 'openai' | 'gemini';
    readonly consultationVideoProvider: 'disabled' | 'livekit';
    readonly privateFileStorage: 'postgresql' | 's3';
    readonly telemetryEnabled: boolean;
    readonly swaggerEnabled: boolean;
  };
  readonly sloTargets: typeof PILOT_SLO_TARGETS;
  readonly owners: typeof PILOT_OWNERS;
  readonly rollbackTriggers: readonly string[];
}

function isLoopbackHost(hostname: string): boolean {
  return ['localhost', '127.0.0.1', '[::1]'].includes(hostname.toLowerCase());
}

export function verifyDeploymentPreflight(
  env: NodeJS.ProcessEnv,
  options: DeploymentPreflightOptions = {},
): DeploymentPreflightReport {
  const config = loadConfig(env);
  const tier = config.DEPLOYMENT_TIER;
  const isHostedTier = tier === 'staging' || tier === 'production';

  if (isHostedTier) {
    if (env.SEED_SYNTHETIC === 'true') {
      throw new ConfigurationError(
        'Synthetic seed is forbidden in staging and production',
      );
    }
    if (env.DATABASE_ADMIN_URL && !options.requireMigrationUrl) {
      throw new ConfigurationError(
        'DATABASE_ADMIN_URL must not be present in API or worker runtime environments',
      );
    }
    if (config.AUTH_MODE !== 'firebase') {
      throw new ConfigurationError(
        'Staging and production require AUTH_MODE=firebase',
      );
    }
    if (config.CORS_ORIGINS.length === 0) {
      throw new ConfigurationError(
        'Staging and production require at least one explicit HTTPS CORS origin',
      );
    }
    const dbUrl = new URL(config.DATABASE_URL);
    if (isLoopbackHost(dbUrl.hostname)) {
      throw new ConfigurationError(
        'Staging and production forbid loopback DATABASE_URL',
      );
    }
    if (decodeURIComponent(dbUrl.password).length < 16) {
      throw new ConfigurationError(
        'Hosted palito_runtime password must be at least 16 characters',
      );
    }
  }

  const migrationUrlRaw = env.MIGRATION_DATABASE_URL;
  if (options.requireMigrationUrl && !migrationUrlRaw) {
    throw new ConfigurationError(
      'MIGRATION_DATABASE_URL is required for migration preflight',
    );
  }
  if (migrationUrlRaw) {
    if (!URL.canParse(migrationUrlRaw)) {
      throw new ConfigurationError('Invalid MIGRATION_DATABASE_URL');
    }
    const migrationUrl = new URL(migrationUrlRaw);
    const runtimeUrl = new URL(config.DATABASE_URL);
    if (!['postgres:', 'postgresql:'].includes(migrationUrl.protocol)) {
      throw new ConfigurationError(
        'MIGRATION_DATABASE_URL must use postgres or postgresql protocol',
      );
    }
    if (decodeURIComponent(migrationUrl.username) !== 'palito_migrator') {
      throw new ConfigurationError(
        'MIGRATION_DATABASE_URL must use the dedicated palito_migrator role',
      );
    }
    const migrationPassword = decodeURIComponent(migrationUrl.password);
    const runtimePassword = decodeURIComponent(runtimeUrl.password);
    if (migrationPassword.length < 16) {
      throw new ConfigurationError(
        'palito_migrator password must be at least 16 characters',
      );
    }
    if (migrationPassword === runtimePassword) {
      throw new ConfigurationError(
        'Migration and runtime database credentials must be distinct',
      );
    }
    if (
      migrationUrl.host !== runtimeUrl.host ||
      migrationUrl.pathname !== runtimeUrl.pathname
    ) {
      throw new ConfigurationError(
        'MIGRATION_DATABASE_URL and DATABASE_URL must target the same database',
      );
    }
    if (
      isHostedTier &&
      migrationUrl.searchParams.get('sslmode') !== 'verify-full'
    ) {
      throw new ConfigurationError(
        'Hosted MIGRATION_DATABASE_URL requires sslmode=verify-full',
      );
    }
  }

  const migrations = verifyMigrationHistory(options.migrationsDir);

  return Object.freeze({
    ready: true,
    tier,
    nodeEnv: config.NODE_ENV,
    migrationCount: migrations.migrationCount,
    migrationStrategy: migrations.strategy,
    featureGates: Object.freeze({
      authMode: config.AUTH_MODE,
      healthcareNoChargePilot: config.HEALTHCARE_NO_CHARGE_PILOT,
      workerEnabled: config.WORKER_ENABLED,
      notificationChannelMode: config.NOTIFICATION_CHANNEL_MODE,
      pushProvider: config.PUSH_PROVIDER,
      financeSandboxEnabled: config.FINANCE_SANDBOX_ENABLED,
      paymentProvider: config.PAYMENT_PROVIDER,
      extensionsSandboxEnabled: config.EXTENSIONS_SANDBOX_ENABLED,
      aiAdvisoryProvider: config.AI_ADVISORY_PROVIDER,
      consultationVideoProvider: config.CONSULTATION_VIDEO_PROVIDER,
      privateFileStorage: config.PRIVATE_FILE_STORAGE,
      telemetryEnabled: config.TELEMETRY_ENABLED,
      swaggerEnabled: config.SWAGGER_ENABLED,
    }),
    sloTargets: PILOT_SLO_TARGETS,
    owners: PILOT_OWNERS,
    rollbackTriggers: Object.freeze([
      'UNBALANCED_LEDGER_DETECTED',
      'OUTBOX_DEAD_LETTER_NONZERO',
      'READINESS_PROBE_503_SUSTAINED',
      'MIGRATION_PREFLIGHT_MISMATCH',
      'UNAUTHORIZED_CROSS_SCOPE_ALERT',
    ]),
  });
}

export interface PilotOperationalHealthInput {
  readonly tier: DeploymentTier;
  readonly workerEnabled: boolean;
  readonly outbox: {
    readonly pending: number;
    readonly processing: number;
    readonly completed: number;
    readonly deadLetter: number;
    readonly staleLeases: number;
  };
  readonly unbalancedLedgerCount?: number;
}

export interface PilotOperationalEvaluation {
  readonly healthy: boolean;
  readonly severity: 'OK' | 'WARNING' | 'ROLLBACK_REQUIRED';
  readonly activeTriggers: readonly string[];
  readonly recommendedActions: readonly string[];
  readonly owners: typeof PILOT_OWNERS;
}

export function evaluatePilotOperationalHealth(
  input: PilotOperationalHealthInput,
): PilotOperationalEvaluation {
  const activeTriggers: string[] = [];
  const recommendedActions: string[] = [];
  let rollbackRequired = false;

  if ((input.unbalancedLedgerCount ?? 0) > 0) {
    rollbackRequired = true;
    activeTriggers.push('UNBALANCED_LEDGER_DETECTED');
    recommendedActions.push(
      'Freeze FINANCE_SANDBOX_ENABLED / EXTENSIONS_SANDBOX_ENABLED immediately and run GET /api/v1/admin/ledger/reconciliation with finance & operations owners.',
    );
  }
  if (input.outbox.deadLetter > 0) {
    rollbackRequired = true;
    activeTriggers.push('OUTBOX_DEAD_LETTER_NONZERO');
    recommendedActions.push(
      'Inspect GET /api/v1/admin/outbox/dead-letter, resolve downstream failure, and retry via POST /api/v1/admin/outbox/:id/retry.',
    );
  }
  if (input.outbox.staleLeases > 0) {
    activeTriggers.push('OUTBOX_STALE_LEASES_DETECTED');
    recommendedActions.push(
      'Verify worker process health; worker lease reclamation will recover expired PROCESSING locks.',
    );
  }
  if (input.outbox.pending >= 100) {
    activeTriggers.push('OUTBOX_BACKLOG_HIGH');
    recommendedActions.push(
      'Outbox pending count exceeds pilot threshold (100); inspect worker throughput and database latency.',
    );
  }
  if (!input.workerEnabled && input.outbox.pending > 0) {
    activeTriggers.push('WORKER_DISABLED_WITH_PENDING_OUTBOX');
    recommendedActions.push(
      'Enable WORKER_ENABLED=true or start dedicated worker process (npm run worker --workspace @palito/backend).',
    );
  }

  const severity: 'OK' | 'WARNING' | 'ROLLBACK_REQUIRED' = rollbackRequired
    ? 'ROLLBACK_REQUIRED'
    : activeTriggers.length > 0
      ? 'WARNING'
      : 'OK';

  return Object.freeze({
    healthy: severity === 'OK',
    severity,
    activeTriggers: Object.freeze(activeTriggers),
    recommendedActions: Object.freeze(recommendedActions),
    owners: PILOT_OWNERS,
  });
}
