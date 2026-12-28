import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

function storageConfig() {
  if (!["development", "test"].includes(process.env.NODE_ENV ?? "development") ||
      !["development", "test"].includes(process.env.DEPLOYMENT_TIER ?? "development")) {
    throw new Error("Object rehearsal requires a local development or test environment");
  }
  const endpoint = process.env.PRIVATE_FILE_S3_ENDPOINT;
  const bucket = process.env.PRIVATE_FILE_S3_BUCKET;
  const region = process.env.PRIVATE_FILE_S3_REGION;
  const url = endpoint ? new URL(endpoint) : null;
  if (!url || !["http:", "https:"].includes(url.protocol) || endpoint !== url.origin ||
      !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) ||
      !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(bucket ?? "") ||
      !/^[a-z][a-z0-9-]{1,31}$/.test(region ?? "")) {
    throw new Error("Object recovery requires a loopback storage origin, region and bucket");
  }
  if (!process.env.AWS_ACCESS_KEY_ID || !process.env.AWS_SECRET_ACCESS_KEY || process.env.AWS_PROFILE) {
    throw new Error("Use dedicated local storage credentials without an AWS profile");
  }
  return { PRIVATE_FILE_S3_ENDPOINT: endpoint, PRIVATE_FILE_S3_BUCKET: bucket, PRIVATE_FILE_S3_REGION: region };
}

async function* references(db) {
  let cursor = null;
  for (;;) {
    const { rows } = await db.query(`
      SELECT id, sha256, object_key AS "objectKey", object_store AS "objectStore"
      FROM palito.private_files WHERE object_key IS NOT NULL AND ($1::uuid IS NULL OR id > $1)
      ORDER BY id LIMIT 25
    `, [cursor]);
    if (!rows.length) return;
    for (const row of rows) {
      if (!/^[0-9a-f-]{36}$/.test(row.id) || row.objectKey !== `palito/private/v1/${row.id}.png`) {
        throw new Error("Invalid private object reference");
      }
      yield row;
    }
    cursor = rows.at(-1).id;
  }
}

// Capture the bytes while the connection still holds pg_dump's exported snapshot.
export async function backupObjects(db, directory) {
  let source;
  let count = 0;
  for await (const row of references(db)) {
    if (!source) {
      const config = storageConfig();
      const { PrivateFileStorage } = await import("../dist/platform/private-file-storage.js");
      source = new PrivateFileStorage(config);
    }
    const bytes = await source.read(row);
    await writeFile(join(directory, row.id + ".png"), bytes, { flag: "wx", mode: 0o600 });
    count++;
  }
  return count;
}

// Only archive files and restored metadata are inputs to the recovery phase.
// The destination has a new store identity. Never change the immutable database references.
export async function restoreObjects(db, directory, expected) {
  if (expected === 0) {
    if (!(await references(db).next()).done) throw new Error("Missing private object archive");
    return 0;
  }
  const config = storageConfig();
  const bucket = "palito-restore-" + randomUUID();
  if (bucket === config.PRIVATE_FILE_S3_BUCKET) throw new Error("Recovery bucket must be isolated");
  const endpoint = config.PRIVATE_FILE_S3_ENDPOINT;
  const region = config.PRIVATE_FILE_S3_REGION;
  const { PrivateFileStorage } = await import("../dist/platform/private-file-storage.js");
  const { S3Client, CreateBucketCommand, DeleteObjectCommand, DeleteBucketCommand } = await import("@aws-sdk/client-s3");
  const control = new S3Client({ endpoint, region, forcePathStyle: true, ignoreConfiguredEndpointUrls: true, maxAttempts: 1 });
  const send = command => control.send(command, { abortSignal: AbortSignal.timeout(8000) });
  const destination = new PrivateFileStorage({ ...config, PRIVATE_FILE_S3_BUCKET: bucket });
  const keys = [];
  let created = false;
  try {
    await send(new CreateBucketCommand({ Bucket: bucket }));
    created = true;
    for await (const row of references(db)) {
      const bytes = await readFile(join(directory, row.id + ".png"));
      keys.push(row.objectKey);
      const restored = await destination.store({ ...row, objectKey: null, objectStore: null, bytes });
      if (restored.objectKey !== row.objectKey || restored.objectStore === row.objectStore) {
        throw new Error("Object recovery location mismatch");
      }
      const recovered = await destination.read({ ...row, ...restored, bytes: null });
      if (!recovered.equals(bytes)) throw new Error("Restored private file content differs");
      const anonymous = await fetch(`${endpoint}/${bucket}/${row.objectKey}`, {
        method: "HEAD", redirect: "error", signal: AbortSignal.timeout(8000),
      });
      if (![401, 403].includes(anonymous.status)) throw new Error("Expected anonymous access denial");
    }
    if (keys.length !== expected) throw new Error("Restored private file count differs");
    return keys.length;
  } catch {
    throw new Error("Private file recovery failed. Check archived bytes, checksums and local bucket permissions.");
  } finally {
    let failed = false;
    if (created) {
      for (const key of keys) {
        try { await send(new DeleteObjectCommand({ Bucket: bucket, Key: key })); }
        catch { failed = true; }
      }
      try { await send(new DeleteBucketCommand({ Bucket: bucket })); }
      catch { failed = true; }
    }
    control.destroy();
    if (failed) throw new Error("Temporary recovery bucket cleanup failed: " + bucket);
  }
}
