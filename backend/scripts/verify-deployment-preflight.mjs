/* global process, console */
import { verifyDeploymentPreflight } from "../dist/platform/deployment-preflight.js";
import { ConfigurationError, loadConfig } from "../dist/platform/config.js";

/**
 * M10 deployment preflight verifier.
 * Validates environment tier rules, least-privilege palito_runtime / palito_migrator separation,
 * TLS sslmode=verify-full on hosted tiers, and immutable SHA-256 checksums for the original nine migrations and reviewed additions.
 * Never prints secrets or raw environment values.
 */
try {
  const requireMigrationUrl = process.argv.includes("--require-migration-url");
  const report = verifyDeploymentPreflight(process.env, { requireMigrationUrl });
  if (process.argv.includes("--check-release-data")) {
    const { DatabaseService } = await import("../dist/platform/database.js");
    const { createLogger } = await import("../dist/platform/logger.js");
    const { assertReleaseData } = await import("../dist/platform/release-data.js");
    const config = loadConfig(process.env);
    const db = new DatabaseService(config, createLogger(config));
    try {
      await assertReleaseData(db.prisma);
    } finally {
      await db.onApplicationShutdown();
    }
    console.log(JSON.stringify({ ...report, releaseDataChecked: true }));
  } else {
    console.log(JSON.stringify(report));
  }
} catch (error) {
  const message =
    error instanceof ConfigurationError ? error.message : "Check deployment configuration, migrations and database availability";
  process.stderr.write(`Deployment preflight error: ${message}\n`);
  process.exitCode = 1;
}
