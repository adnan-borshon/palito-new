import pg from "pg";
import { randomUUID } from "node:crypto";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { backupObjects, restoreObjects } from "./rehearse-private-objects.mjs";

const requiredTables = [
  "_prisma_migrations", "users", "memberships", "farms", "animals",
  "ownership_history", "health_records", "private_files", "audit_events",
  "farmer_activations", "vet_advisory_requests", "consultation_video_rooms",
  "workspace_revisions", "outbox_events", "job_attempts",
  "devices", "device_bindings", "telemetry_readings", "device_alerts",
  "notification_preferences", "notifications", "push_devices", "push_tickets",
  "ledger_transactions", "ledger_entries", "support_requests",
];

function localDatabase(value) {
  const url = new URL(value);
  if (!["postgres:", "postgresql:"].includes(url.protocol) ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)) {
    throw new Error("Rehearsal accepts loopback PostgreSQL instances only");
  }
  return {
    host: url.hostname.replace(/^\[|\]$/g, ""),
    port: Number(url.port || 5432),
    database: decodeURIComponent(url.pathname.slice(1)),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
  };
}

function runUtility(command, options, connection) {
  const env = Object.fromEntries(Object.entries(process.env)
    .filter(([key]) => !key.toUpperCase().startsWith("PG")));
  const result = spawnSync(command, [
    "--no-password", "--host", connection.host, "--port", String(connection.port),
    "--username", connection.user, ...options,
  ], { env: { ...env, PGPASSWORD: connection.password }, encoding: "utf8", windowsHide: true });
  if (result.status !== 0) {
    const detail = result.error?.code ?? result.signal ?? result.status;
    throw new Error(`${command} failed (${detail}). Check the local client version and database permissions.`);
  }
}

async function inspect(client) {
  await client.query("SET LOCAL TIME ZONE 'UTC'");
  await client.query("SET LOCAL bytea_output = 'hex'");
  const summary = new Map();
  const { rows } = await client.query(`
    SELECT tablename FROM pg_catalog.pg_tables WHERE schemaname = 'palito' ORDER BY tablename
  `);
  for (const table of requiredTables) {
    if (!rows.some(row => row.tablename === table)) throw new Error(`Required table missing: ${table}`);
  }
  for (const { tablename: table } of rows) {
    const result = await client.query(`
      SELECT count(*)::text AS count,
        encode(sha256(convert_to(coalesce(string_agg(digest, '' ORDER BY digest), ''), 'UTF8')), 'hex') AS digest
      FROM (
        SELECT encode(sha256(convert_to(to_jsonb(record)::text, 'UTF8')), 'hex') AS digest
        FROM palito.${pg.escapeIdentifier(table)} AS record
      ) AS fingerprints
    `);
    summary.set(table, result.rows[0]);
  }
  const { rows: [ledger] } = await client.query(`
    SELECT count(*)::text AS unbalanced FROM (
      SELECT t.id FROM palito.ledger_transactions t
      LEFT JOIN palito.ledger_entries e ON e.transaction_id = t.id
      GROUP BY t.id
      HAVING count(e.id) < 2
          OR coalesce(sum(e.amount_minor) FILTER (WHERE e.direction = 'DEBIT'), 0)
          <> coalesce(sum(e.amount_minor) FILTER (WHERE e.direction = 'CREDIT'), 0)
    ) AS discrepancies
  `);
  if (ledger.unbalanced !== "0") throw new Error("Unbalanced ledger transactions found during rehearsal");
  const { rows: [privileges] } = await client.query(`
    SELECT
      has_table_privilege('palito_runtime', 'palito.private_files', 'SELECT') AS read_files,
      has_table_privilege('palito_runtime', 'palito._prisma_migrations', 'SELECT') AS read_migrations,
      has_table_privilege('palito_runtime', 'palito.ledger_entries', 'DELETE') AS delete_ledger,
      has_column_privilege('palito_runtime', 'palito.push_tickets', 'receipt_status', 'UPDATE') AS update_receipt,
      has_column_privilege('palito_runtime', 'palito.push_tickets', 'ticket', 'UPDATE') AS replace_ticket,
      has_column_privilege('palito_runtime', 'palito.support_requests', 'reply', 'UPDATE') AS answer_support,
      has_column_privilege('palito_runtime', 'palito.support_requests', 'message', 'UPDATE') AS rewrite_support
  `);
  if (!privileges.read_files || privileges.read_migrations || privileges.delete_ledger ||
      !privileges.update_receipt || privileges.replace_ticket ||
      !privileges.answer_support || privileges.rewrite_support) {
    throw new Error("Runtime database privileges do not match the restore requirements");
  }
  return summary;
}

async function rehearse() {
  if (!["development", "test"].includes(process.env.NODE_ENV ?? "development") ||
      !["development", "test"].includes(process.env.DEPLOYMENT_TIER ?? "development")) {
    throw new Error("Backup/restore rehearsal is forbidden outside development/test");
  }
  if (!process.env.DATABASE_ADMIN_URL || !process.env.DATABASE_URL) {
    throw new Error("Rehearsal requires loopback DATABASE_ADMIN_URL and DATABASE_URL");
  }
  const admin = localDatabase(process.env.DATABASE_ADMIN_URL);
  const source = localDatabase(process.env.DATABASE_URL);
  if (admin.host !== source.host || admin.port !== source.port ||
      !/^(palito_dev|palito_test)[a-zA-Z0-9_]*$/.test(source.database)) {
    throw new Error("Rehearsal requires a Palito development/test database on the specified administrator's instance");
  }
  const started = Date.now();
  const workdir = mkdtempSync(join(tmpdir(), "palito-rehearsal-"));
  const dumpFile = join(workdir, "palito.dump");
  const restoreDb = `palito_restore_rehearsal_${randomUUID().replaceAll("-", "")}`;
  const restoreIdentifier = pg.escapeIdentifier(restoreDb);
  const adminClient = new pg.Client(admin);
  let created = false;
  try {
    const sourceAdmin = { ...admin, database: source.database };
    const sourceClient = new pg.Client(sourceAdmin);
    let expected, objectCount;
    try {
      await sourceClient.connect();
      await sourceClient.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const { rows: [{ snapshot }] } = await sourceClient.query("SELECT pg_export_snapshot() AS snapshot");
      expected = await inspect(sourceClient);
      runUtility("pg_dump", [
        "--format=custom", "--file", dumpFile,
        "--dbname", source.database, "--snapshot", snapshot,
      ], sourceAdmin);
      objectCount = await backupObjects(sourceClient, workdir);
      await sourceClient.query("COMMIT");
    } finally {
      await sourceClient.end();
    }

    await adminClient.connect();
    await adminClient.query(`CREATE DATABASE ${restoreIdentifier} TEMPLATE template0`);
    created = true;
    await adminClient.query(`REVOKE ALL ON DATABASE ${restoreIdentifier} FROM PUBLIC`);
    await adminClient.query(`GRANT CONNECT ON DATABASE ${restoreIdentifier} TO palito_runtime, palito_migrator`);
    const restore = { ...admin, database: restoreDb };
    runUtility("pg_restore", ["--dbname", restoreDb, "--single-transaction", dumpFile], restore);
    const verifyClient = new pg.Client(restore);
    let verifiedObjects;
    try {
      await verifyClient.connect();
      await verifyClient.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
      const actual = await inspect(verifyClient);
      if (actual.size !== expected.size) throw new Error("Restored table inventory differs");
      for (const [table, original] of expected) {
        const restored = actual.get(table);
        if (restored?.count !== original.count || restored.digest !== original.digest) {
          throw new Error(`Restored contents differ from the backup snapshot for ${table}`);
        }
      }
      verifiedObjects = await restoreObjects(verifyClient, workdir, objectCount);
      await verifyClient.query("COMMIT");
    } finally {
      await verifyClient.end();
    }
    await adminClient.query(`DROP DATABASE ${restoreIdentifier} WITH (FORCE)`);
    created = false;
    console.log(JSON.stringify({
      rehearsal: "ok",
      elapsedMs: Date.now() - started,
      verifiedTables: expected.size,
      matchedRows: Object.fromEntries(Array.from(expected, ([table, row]) => [table, row.count])),
      archivedObjects: objectCount,
      unbalancedTransactions: 0,
      verifiedObjects,
    }));
  } finally {
    try {
      if (created) await adminClient.query(`DROP DATABASE ${restoreIdentifier} WITH (FORCE)`);
    } finally {
      await adminClient.end();
      rmSync(workdir, { recursive: true, force: true });
    }
  }
}

try {
  await rehearse();
} catch (error) {
  // Report controlled errors only. SQL and utility output can contain private values.
  const message = ["SyntaxError", "TypeError"].includes(error.name) || error.code
    ? "Check the local database URLs, migrated schema and administrator permissions."
    : error.message;
  process.stderr.write(`Backup/restore rehearsal failed. ${message}\n`);
  process.exitCode = 1;
}
