import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import pg from 'pg';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../src/generated/prisma/client.js';
import { seedSynthetic, SYNTHETIC_IDS as ids } from '../../src/database/synthetic.js';
import { ExtensionsService } from '../../src/extensions/extensions.service.js';
import { ADVISORY_TOPIC } from '../../src/extensions/vet-advisory.js';
import type { AccountPrincipal } from '../../src/identity/accounts.js';
import { OutboxWorkerService } from '../../src/ops/outbox.worker.js';
import { loadConfig } from '../../src/platform/config.js';
import { DatabaseService } from '../../src/platform/database.js';
import { assertReleaseData } from '../../src/platform/release-data.js';
import { createLogger } from '../../src/platform/logger.js';
import { ConsultationVideoService, VIDEO_ROOM_CLOSED } from '../../src/care/consultation-video.js';
import { TokenVerifier } from 'livekit-server-sdk';
import { CareService } from '../../src/care/care.service.js';
import { PRIVATE_FILE_STORE_TOPIC, PrivateFileStorage } from '../../src/platform/private-file-storage.js';
import sharp from 'sharp';

const backendDir = fileURLToPath(new URL('../../../', import.meta.url));
const cli = join(dirname(createRequire(import.meta.url).resolve('prisma/package.json')), 'build/index.js');
const adminUrl = process.env.TEST_DATABASE_URL;
assert.ok(adminUrl, 'TEST_DATABASE_URL must reference a disposable local PostgreSQL test administrator');
assert.ok(['127.0.0.1','localhost','[::1]'].includes(new URL(adminUrl).hostname),'Schema tests refuse nonlocal PostgreSQL targets');
const suffix = randomUUID().replaceAll('-','');
const databaseName = `palito_test_m2_${suffix}`;
const upgradeName = `palito_m2_upgrade_${suffix}`;
const names = [databaseName, upgradeName];
const admin = new pg.Client({ connectionString: adminUrl });
let runtime: pg.Client;
let migrator: pg.Client;
let prisma: PrismaClient;

function urls(name: string) {
  const control = new URL(adminUrl!); control.pathname = `/${name}`;
  function password(key: string, user: string, fallback: string) {
    const configured=process.env[key];
    if (!configured) return fallback;
    const url=new URL(configured);
    return url.host===control.host && url.username===user ? decodeURIComponent(url.password) : fallback;
  }
  const migration = new URL(control); migration.username='palito_migrator'; migration.password=password('MIGRATION_DATABASE_URL','palito_migrator','synthetic-m2-migration-only'); migration.searchParams.set('schema','palito');
  const api = new URL(control); api.username='palito_runtime'; api.password=password('DATABASE_URL','palito_runtime','synthetic-m2-runtime-only'); api.searchParams.set('schema','palito');
  return { DATABASE_ADMIN_URL: control.toString(), MIGRATION_DATABASE_URL: migration.toString(), DATABASE_URL: api.toString(), NODE_ENV: 'test', SEED_SYNTHETIC: 'true' };
}

function runPrisma(args: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(process.execPath, [cli, ...args], { cwd: backendDir, env: { ...process.env, ...env }, encoding: 'utf8', timeout: 60000 });
  assert.equal(result.status, 0, result.stderr + result.stdout);
  return result.stdout;
}

function bootstrap(env: NodeJS.ProcessEnv) {
  const result=spawnSync(process.execPath,[join(backendDir,'scripts/bootstrap-db.mjs')],{ cwd:backendDir,env:{...process.env,...env},encoding:'utf8',timeout:30000 });
  assert.equal(result.status,0,result.stderr);
}

async function rejected(sql: string, values: unknown[], code: string, client=runtime) {
  await assert.rejects(client.query(sql, values), error => (error as {code?:string}).code === code);
}

before(async () => {
  await admin.connect();
  for (const name of names) await admin.query(`CREATE DATABASE ${pg.escapeIdentifier(name)}`);
  const env=urls(databaseName); bootstrap(env); runPrisma(['migrate','deploy'],env);
  runtime=new pg.Client({connectionString:env.DATABASE_URL}); migrator=new pg.Client({connectionString:env.MIGRATION_DATABASE_URL});
  await runtime.connect(); await migrator.connect();
  prisma=new PrismaClient({adapter:new PrismaPg({connectionString:env.DATABASE_URL},{schema:'palito'})});
  await seedSynthetic(prisma,env); await seedSynthetic(prisma,env);
});

after(async () => {
  await prisma?.$disconnect(); await runtime?.end(); await migrator?.end();
  for(const name of names) await admin.query(`DROP DATABASE IF EXISTS ${pg.escapeIdentifier(name)} WITH (FORCE)`);
  await admin.end();
});

test('clean official migrations and idempotent synthetic seed expose typed Prisma data with exact money/date values', async () => {
  const rows=await migrator.query('SELECT migration_name FROM palito._prisma_migrations ORDER BY migration_name');
  assert.equal(rows.rowCount,24); assert.equal(await prisma.user.count(),4);
  const animal=await prisma.animal.findUniqueOrThrow({where:{id:ids.animalA}});
  assert.equal(animal.estimateMinor,14000000n); assert.equal(animal.birthDate.toISOString(),'2020-01-01T00:00:00.000Z');
  assert.equal(animal.weightKg.toFixed(3),'450.000');
  assert.equal((await prisma.vetCredential.findUniqueOrThrow({where:{userId:ids.vet}})).status,'PENDING');
  const role=await runtime.query('SELECT current_user'); assert.equal(role.rows[0].current_user,'palito_runtime');
});

test('production startup rejects seeded data and leaves development records intact', async () => {
  const config = loadConfig({ ...urls(databaseName), LOG_LEVEL: 'silent' });
  const service = new DatabaseService({ ...config, DEPLOYMENT_TIER: 'production' }, createLogger(config));
  try {
    await assert.rejects(service.onModuleInit(), /^Error: Release data check failed for sample_accounts, sample_records$/);
    await assert.rejects(service.ping(), /shutting down/);
    assert.equal(await prisma.user.count(), 4);
  } finally {
    await service.onApplicationShutdown();
  }
});

function localObjectStorage() {
  const endpoint = process.env.TEST_PRIVATE_FILE_S3_ENDPOINT;
  if (!endpoint) return;
  assert.equal(new URL(endpoint).hostname, '127.0.0.1', 'Storage tests use a disposable loopback S3 service');
  return { PRIVATE_FILE_STORAGE: 's3', PRIVATE_FILE_S3_ENDPOINT: endpoint,
    PRIVATE_FILE_S3_BUCKET: 'palito-test-private', PRIVATE_FILE_S3_REGION: 'us-east-1' } as const;
}

test('private object storage keeps access scoped and retries an interrupted promotion exactly once', {
  skip: !process.env.TEST_PRIVATE_FILE_S3_ENDPOINT,
}, async () => {
  const config = loadConfig({ ...urls(databaseName), ...localObjectStorage(), LOG_LEVEL: 'silent', PARTNERSHIPS_ENABLED: 'true' });
  const db = { prisma } as DatabaseService;
  const care = new CareService(db, config);
  const worker = new OutboxWorkerService(db, config, createLogger(config));
  const farmer = { userId: ids.farmerB, firebaseUid: 'synthetic-m2-farmer-b', displayName: 'Synthetic farmer',
    locale: 'en', status: 'ACTIVE', memberships: [], capabilities: [] } satisfies AccountPrincipal;
  const other = { ...farmer, userId: ids.farmerA };
  const image = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#286644' } }).png().toBuffer();
  const upload = await care.upload(farmer, randomUUID(), {
    animalId: ids.animalB, purpose: 'animal-photo', contentType: 'image/png', sizeBytes: image.length,
  });
  const { sha256 } = await care.content(farmer, upload.id, 'image/png', image);
  await assert.rejects(care.download(farmer, upload.id), { status: 404 });
  await care.fileComplete(farmer, upload.id, randomUUID(), sha256);
  const staged = await care.download(farmer, upload.id);
  assert.equal(createHash('sha256').update(staged).digest('hex'), sha256);
  await assert.rejects(care.download(other, upload.id), { status: 404 });
  let wroteObject = false;
  const interrupted = await worker.processBatch('object-storage-interrupted', {
    faultHook({ topic, stage }) {
      if (topic === PRIVATE_FILE_STORE_TOPIC && stage === 'after_send') {
        wroteObject = true;
        throw new Error('TEST_INTERRUPTED');
      }
    },
  });
  assert.ok(wroteObject);
  assert.equal(interrupted.failed, 1);
  assert.deepEqual(await care.download(farmer, upload.id), staged);
  assert.equal((await prisma.privateFile.findUniqueOrThrow({ where: { id: upload.id } })).objectKey, null);
  const event = await prisma.outboxEvent.findUniqueOrThrow({ where: { dedupeKey: `private-file-store:${upload.id}` } });
  await worker.processBatch('object-storage-retry', { now: event.nextAttemptAt });
  const stored = await prisma.privateFile.findUniqueOrThrow({ where: { id: upload.id } });
  assert.equal(stored.bytes, null);
  assert.equal(stored.objectKey, `palito/private/v1/${upload.id}.png`);
  assert.deepEqual(await care.download(farmer, upload.id), staged);
  await assert.rejects(care.download(other, upload.id), { status: 404 });
  const projectId = randomUUID();
  await runtime.query(`INSERT INTO palito.projects(id,farmer_id,farm_id,district,title,requested,contribution,terms,months,photo_id)
    VALUES($1,$2,$3,'Storage test district','Storage test partnership',100,0,'External payment',1,$4)`,
  [projectId, farmer.userId, ids.farmB, upload.id]);
  const thumbnail = await sharp(await care.projectPhoto(farmer, projectId)).metadata();
  assert.equal(thumbnail.width, 2);
  await assert.rejects(care.projectPhoto(other, projectId), { status: 404 });
  await assert.rejects(new PrivateFileStorage(config).read({ ...stored, sha256: '0'.repeat(64) }), {
    message: 'PRIVATE_STORAGE_CONTENT_MISMATCH',
  });
  await rejected("UPDATE palito.private_files SET object_store=repeat('f',64) WHERE id=$1", [upload.id], '23514');
  const anonymous = await fetch(`${config.PRIVATE_FILE_S3_ENDPOINT}/${config.PRIVATE_FILE_S3_BUCKET}/${stored.objectKey}`);
  assert.ok([401, 403].includes(anonymous.status));
  await anonymous.body?.cancel();
});

test('OpenAI advisory queues consented requests once, projects scoped results and clears inputs on completion or lease expiry', async t => {
  const storage = localObjectStorage();
  const config = loadConfig({
    ...urls(databaseName), AUTH_MODE: 'firebase', FIREBASE_PROJECT_ID: 'palito-test-advisory',
    AI_ADVISORY_PROVIDER: 'openai', OPENAI_API_KEY: 'palito-synthetic-openai-key',
    OPENAI_ADVISORY_MODEL: 'approved-test-model', LOG_LEVEL: 'silent', ...storage,
    PRIVATE_FILE_BACKFILL_ENABLED: storage ? 'true' : 'false',
  });
  const db = { prisma } as DatabaseService;
  const api = new ExtensionsService(db, config);
  const worker = new OutboxWorkerService(db, config, createLogger(config));
  const farmer = {
    userId: ids.farmerB, firebaseUid: 'synthetic-m2-farmer-b', displayName: 'Synthetic farmer',
    locale: 'en', status: 'ACTIVE', memberships: [], capabilities: [],
  } satisfies AccountPrincipal;
  const other = { ...farmer, userId: ids.farmerA, firebaseUid: 'synthetic-m2-farmer-a' };
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aEFEAAAAASUVORK5CYII=', 'base64');
  const photo = await prisma.privateFile.create({ data: {
    animalId: ids.animalB, uploaderId: farmer.userId, ownerAtUploadId: farmer.userId,
    purpose: 'animal-photo', contentType: 'image/png', declaredBytes: image.length,
    status: 'READY', sha256: createHash('sha256').update(image).digest('hex'), bytes: image,
    expiresAt: new Date(Date.now() + 3600000),
  } });
  if (storage) {
    await worker.runCycle('object-storage-backfill');
    const stored = await prisma.privateFile.findUniqueOrThrow({ where: { id: photo.id } });
    assert.ok(stored.objectKey);
    assert.equal(stored.bytes, null);
  }
  const request = {
    animalId: ids.animalB, modality: 'PHOTO', promptText: 'Reduced appetite. +8801700000055 test@example.test',
    mediaFileId: photo.id, providerConsentVersion: 'openai-advisory-v1', locale: 'en',
  } as const;
  await assert.rejects(api.createAiRequest(farmer, randomUUID(), { ...request, providerConsentVersion: undefined }));
  await assert.rejects(api.createAiRequest(farmer, randomUUID(), { ...request, mediaFileId: randomUUID() }));
  await assert.rejects(api.createAiRequest(other, randomUUID(), request));
  const key = randomUUID();
  const queued = await api.createAiRequest(farmer, key, request);
  assert.equal(queued.status, 'QUEUED');
  assert.equal((await api.createAiRequest(farmer, key, request)).id, queued.id);
  assert.equal(await prisma.outboxEvent.count({ where: { topic: ADVISORY_TOPIC, aggregateId: queued.id } }), 1);
  assert.deepEqual((await api.listAiRequests(other)).items, []);

  let outage = false;
  const sent = t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    assert.equal(url, 'https://api.openai.com/v1/responses');
    const body = String(init.body);
    assert.doesNotMatch(body, /1700000055|test@example\.test|Synthetic farmer/);
    assert.ok(!body.includes(farmer.userId));
    if (outage) return new Response(null, { status: 429 });
    assert.ok(body.includes(image.toString('base64')));
    return Response.json({
      status: 'completed', output: [{ type: 'message', content: [
        { type: 'output_text', text: '{"priority":"contact_vet","observations":["appetite"]}' },
      ] }],
    });
  });
  await worker.processBatch('advisory-test');
  assert.equal(sent.mock.callCount(), 1);
  const completed = (await api.listAiRequests(farmer)).items[0]!;
  assert.equal(completed.status, 'COMPLETED');
  assert.equal((await api.createAiRequest(farmer, key, request)).status, 'COMPLETED');
  assert.match(completed.guidanceText!, /Changes in feed or water intake/);
  assert.equal((await prisma.vetAdvisoryRequest.findUniqueOrThrow({ where: { id: queued.id } })).observations, null);
  await rejected("UPDATE palito.vet_advisory_requests SET guidance_text='Changed' WHERE id=$1", [queued.id], '23514');

  outage = true;
  const text = { ...request, modality: 'TEXT' as const, mediaFileId: undefined };
  const unavailable = await api.createAiRequest(farmer, randomUUID(), text);
  await worker.processBatch('advisory-test');
  assert.equal((await prisma.vetAdvisoryRequest.findUniqueOrThrow({ where: { id: unavailable.id } })).status, 'UNAVAILABLE');
  assert.equal(sent.mock.callCount(), 2);

  await prisma.vetAdvisoryRequest.createMany({ data: Array.from({ length: 17 }, () => ({
    farmerId: farmer.userId, animalId: ids.animalB, consentVersion: 'openai-advisory-v1',
    modality: 'TEXT', locale: 'en', modelId: 'approved-test-model', status: 'UNAVAILABLE',
  })) });
  const race = await Promise.allSettled([
    api.createAiRequest(farmer, randomUUID(), text), api.createAiRequest(farmer, randomUUID(), text),
  ]);
  const accepted = race.filter(result => result.status === 'fulfilled');
  assert.equal(accepted.length, 1);
  const pending = accepted[0]!.value;
  await prisma.outboxEvent.update({
    where: { dedupeKey: `vet-advisory:${pending.id}` },
    data: { status: 'PROCESSING', attempts: 1, lockOwner: 'crashed-worker', lockedUntil: new Date(Date.now() - 1000) },
  });
  await worker.processBatch('advisory-test');
  const expired = await prisma.vetAdvisoryRequest.findUniqueOrThrow({ where: { id: pending.id } });
  assert.equal(expired.status, 'UNAVAILABLE');
  assert.equal(expired.observations, null);
  assert.equal(sent.mock.callCount(), 2);
});

test('workspace revisions coalesce committed changes and ignore rolled-back writes', async () => {
  const read = async (userId: string) => {
    const { rows } = await runtime.query<{revision: string}>(
      "SELECT revision FROM palito.workspace_revisions WHERE topic='care' AND subject=$1", [userId],
    );
    return BigInt(rows[0]!.revision);
  };
  const originalA = await read(ids.farmerA);
  const originalB = await read(ids.farmerB);
  const other = new pg.Client({ connectionString: urls(databaseName).DATABASE_URL });
  await other.connect();
  try {
    await other.query('BEGIN');
    await other.query('UPDATE palito.farms SET name=$1 WHERE id=$2', ['Temporary changed farm', ids.farmA]);
    assert.equal(await read(ids.farmerA), originalA);
    await other.query('ROLLBACK');
    assert.equal(await read(ids.farmerA), originalA);
    await other.query('BEGIN');
    await other.query('UPDATE palito.farms SET name=$1 WHERE id=$2', ['Reconciled synthetic farm', ids.farmA]);
    await other.query('UPDATE palito.farms SET name=$1 WHERE id=$2', ['Synthetic farm A', ids.farmA]);
    await other.query('COMMIT');
    assert.equal(await read(ids.farmerA), originalA + 1n);
    assert.equal(await read(ids.farmerB), originalB);
    await rejected("UPDATE palito.workspace_revisions SET revision=99", [], '42501');
    await rejected("SELECT * FROM palito.pending_workspace_revisions", [], '42501');
  } finally { await other.end(); }
});

test('database rejects duplicate Firebase identities, organizations/memberships and invalid organization-role combinations', async () => {
  await rejected("INSERT INTO palito.users(firebase_uid,display_name) VALUES('synthetic-m2-farmer-a','Duplicate')",[],'23505');
  await rejected("INSERT INTO palito.memberships(organization_id,organization_kind,user_id,role) VALUES($1,'BANK',$2,'BANK_STAFF')",[ids.organization,ids.reviewer],'23505');
  await rejected("INSERT INTO palito.memberships(organization_id,organization_kind,user_id,role) VALUES($1,'BANK',$2,'ADMIN')",[ids.organization,ids.farmerA],'23514');
  await rejected("INSERT INTO palito.memberships(organization_id,organization_kind,user_id,role) VALUES($1,'INSURER',$2,'INSURER_STAFF')",[ids.organization,ids.farmerB],'23503');
  await rejected("INSERT INTO palito.users(firebase_uid,display_name,phone_e164) VALUES('bad-phone','Invalid','01712345678')",[],'23514');
});

test('database ownership/FK constraints reject foreign farms and orphan parents', async () => {
  await rejected('UPDATE palito.animals SET owner_id=$1 WHERE id=$2',[ids.farmerB,ids.animalA],'23503');
  await rejected('UPDATE palito.animals SET farm_id=$1 WHERE id=$2',[ids.farmB,ids.animalA],'23503');
  await rejected('UPDATE palito.animals SET farm_id=$1 WHERE id=$2',[randomUUID(),ids.animalA],'23503');
  await rejected('DELETE FROM palito.farms WHERE id=$1',[ids.farmA],'23001');
  await rejected('INSERT INTO palito.farm_memberships(farm_id,user_id,role) VALUES($1,$2,$3)',[ids.farmA,ids.farmerB,'OWNER'],'23514');
});

test('numeric/date constraints reject negative/NaN values, future births, unsupported currency and duplicate tags', async () => {
  for (const [assignment, code] of [["estimate_minor=-1",'23514'],["weight_kg='NaN'",'23514'],["weight_kg=0",'23514'],["currency='USD'",'23514'],["birth_date=CURRENT_DATE+1",'23514'],["version=0",'23514'],["tag='SYNTHETIC-M2-B'",'23505']] as const) await rejected(`UPDATE palito.animals SET ${assignment} WHERE id=$1`,[ids.animalA],code);
  await rejected('UPDATE palito.farms SET area_acres=0 WHERE id=$1',[ids.farmA],'23514');
  await rejected('UPDATE palito.animals SET estimate_minor=9223372036854775808 WHERE id=$1',[ids.animalA],'22003');
  await prisma.animal.update({where:{id:ids.animalA},data:{estimateMinor:9223372036854775807n}});
  assert.equal((await prisma.animal.findUniqueOrThrow({where:{id:ids.animalA}})).estimateMinor,9223372036854775807n);
  await prisma.animal.update({where:{id:ids.animalA},data:{estimateMinor:14000000n}});
});

test('pending vet cannot sign records; farmer observations cannot impersonate clinical or foreign ownership', async () => {
  await rejected("INSERT INTO palito.health_records(animal_id,author_id,vet_id,source,kind,note,signed_at) VALUES($1,$2,$2,'VET','checkup','Synthetic',now())",[ids.animalA,ids.vet],'23514');
  await rejected("INSERT INTO palito.health_records(animal_id,author_id,source,kind,note) VALUES($1,$2,'FARMER','observation','Synthetic')",[ids.animalA,ids.farmerB],'23514');
  await rejected("INSERT INTO palito.health_records(animal_id,author_id,source,kind,note,signed_at) VALUES($1,$2,'FARMER','treatment','Synthetic',now())",[ids.animalA,ids.farmerA],'23514');
  await prisma.vetCredential.update({where:{userId:ids.vet},data:{status:'VERIFIED',reviewedById:ids.reviewer,reviewedAt:new Date()}});
});

let appointmentId: string;
test('appointment owner/farm/time relationships and concurrent vet reservations are enforced in PostgreSQL', async () => {
  const start=new Date('2030-01-01T10:00:00Z'); const end=new Date('2030-01-01T11:00:00Z');
  await rejected("INSERT INTO palito.appointments(animal_id,farm_id,farmer_id,vet_id,starts_at,ends_at,mode,reason) VALUES($1,$2,$3,$4,$5,$6,'visit','Synthetic')",[ids.animalA,ids.farmB,ids.farmerA,ids.vet,start,end],'23514');
  await rejected("INSERT INTO palito.appointments(animal_id,farm_id,farmer_id,vet_id,starts_at,ends_at,mode,reason) VALUES($1,$2,$3,$4,$5,$6,'visit','Synthetic')",[ids.animalA,ids.farmA,ids.farmerB,ids.vet,start,end],'23514');
  const values=[ids.animalA,ids.farmA,ids.farmerA,ids.vet,start,end];
  const sql="INSERT INTO palito.appointments(animal_id,farm_id,farmer_id,vet_id,starts_at,ends_at,mode,reason) VALUES($1,$2,$3,$4,$5,$6,'visit','Synthetic') RETURNING id";
  const other=new pg.Client({connectionString:urls(databaseName).DATABASE_URL}); await other.connect();
  try {
    const outcomes=await Promise.allSettled([runtime.query(sql,values),other.query(sql,values)]);
    assert.equal(outcomes.filter(result=>result.status==='fulfilled').length,1);
    const failed=outcomes.find(result=>result.status==='rejected') as PromiseRejectedResult;
    assert.equal(failed.reason.code,'23P01');
    const completed=outcomes.find(result=>result.status==='fulfilled') as PromiseFulfilledResult<pg.QueryResult>;
    appointmentId=completed.value.rows[0].id;
  } finally { await other.end(); }
  await rejected('UPDATE palito.appointments SET ends_at=starts_at WHERE id=$1',[appointmentId],'23514');
  await rejected('UPDATE palito.appointments SET farmer_id=$1 WHERE id=$2',[ids.farmerB,appointmentId],'23514');
});

let recordId: string;
test('clinical records preserve prescriber/animal/appointment links and append-only amendment history', async () => {
  const record=await prisma.healthRecord.create({data:{animalId:ids.animalA,authorId:ids.vet,vetId:ids.vet,appointmentId,source:'VET',kind:'checkup',note:'Synthetic test record',signedAt:new Date()}}); recordId=record.id;
  await rejected("INSERT INTO palito.health_records(animal_id,author_id,vet_id,appointment_id,source,kind,note,signed_at) VALUES($1,$2,$2,$3,'VET','checkup','Synthetic',now())",[ids.animalB,ids.vet,appointmentId],'23503');
  await rejected("UPDATE palito.health_records SET note='rewritten' WHERE id=$1",[recordId],'42501');
  await rejected("UPDATE palito.health_records SET note='rewritten' WHERE id=$1",[recordId],'23514',migrator);
  await rejected('DELETE FROM palito.health_records WHERE id=$1',[recordId],'23514',migrator);
  const amendment=await prisma.healthRecord.create({data:{animalId:ids.animalA,authorId:ids.vet,vetId:ids.vet,source:'VET',kind:'checkup',note:'Synthetic amendment',signedAt:new Date(),amendsId:recordId}});
  assert.equal(amendment.amendsId,recordId);
  await rejected("INSERT INTO palito.health_records(animal_id,author_id,vet_id,source,kind,note,signed_at,amends_id) VALUES($1,$2,$2,'VET','checkup','Synthetic',now(),$3)",[ids.animalB,ids.vet,recordId],'23503');
});

test('signed prescription and item contents cannot be rewritten, extended or linked to another animal', async () => {
  await rejected("INSERT INTO palito.prescriptions(record_id,animal_id,vet_id,advice) VALUES($1,$2,$3,'Synthetic')",[recordId,ids.animalB,ids.vet],'23503');
  const prescription=await prisma.prescription.create({data:{recordId,animalId:ids.animalA,vetId:ids.vet,advice:'Synthetic only'}});
  const item=await prisma.prescriptionItem.create({data:{prescriptionId:prescription.id,medicineName:'Synthetic test medicine',dose:'Synthetic dose',frequency:'Synthetic frequency',days:1}});
  await rejected('UPDATE palito.prescription_items SET days=0 WHERE id=$1',[item.id],'23514');
  await prisma.prescription.update({where:{id:prescription.id},data:{signedAt:new Date()}});
  await rejected("UPDATE palito.prescriptions SET advice='changed' WHERE id=$1",[prescription.id],'23514');
  await rejected("UPDATE palito.prescription_items SET dose='changed' WHERE id=$1",[item.id],'23514');
  await rejected('DELETE FROM palito.prescription_items WHERE id=$1',[item.id],'23514');
  await rejected("INSERT INTO palito.prescription_items(prescription_id,medicine_name,dose,frequency,days) VALUES($1,'New','New','New',1)",[prescription.id],'23514');
});

test('approved valuation versions are independent and immutable; editable estimates remain separate', async () => {
  await rejected("UPDATE palito.valuations SET status='APPROVED',approved_by_id=$1,approved_at=assessed_at WHERE id=$2",[ids.farmerA,ids.valuation],'23514');
  await prisma.valuation.update({where:{id:ids.valuation},data:{status:'APPROVED',approvedById:ids.reviewer,approvedAt:new Date()}});
  await rejected('UPDATE palito.valuations SET amount_minor=20000000 WHERE id=$1',[ids.valuation],'23514');
  await rejected('DELETE FROM palito.valuations WHERE id=$1',[ids.valuation],'23514',migrator);
  await prisma.animal.update({where:{id:ids.animalA},data:{estimateMinor:20000000n}});
  assert.equal((await prisma.valuation.findUniqueOrThrow({where:{id:ids.valuation}})).amountMinor,10000000n);
  await rejected("UPDATE palito.ownership_history SET reason='changed' WHERE animal_id=$1",[ids.animalA],'23514',migrator);
});

test('ownership snapshots preserve existing clinical/appointment/valuation history when an animal changes farms', async () => {
  await prisma.$transaction(async db=>{
    await db.animal.update({where:{id:ids.animalA},data:{farmId:ids.farmB,ownerId:ids.farmerB}});
    await db.ownershipHistory.create({data:{animalId:ids.animalA,fromOwnerId:ids.farmerA,toOwnerId:ids.farmerB,reason:'Synthetic database transfer test'}});
  });
  assert.equal((await prisma.appointment.findUniqueOrThrow({where:{id:appointmentId}})).farmerId,ids.farmerA);
  assert.equal((await prisma.healthRecord.findUniqueOrThrow({where:{id:recordId}})).animalId,ids.animalA);
  assert.equal((await prisma.valuation.findUniqueOrThrow({where:{id:ids.valuation}})).ownerAtAssessmentId,ids.farmerA);
  await rejected("INSERT INTO palito.health_records(animal_id,author_id,source,kind,note) VALUES($1,$2,'FARMER','observation','Old owner')",[ids.animalA,ids.farmerA],'23514');
});

test('runtime credentials cannot migrate, access migration history, create roles, truncate or escalate', async () => {
  for(const sql of ['CREATE TABLE palito.forbidden(id int)','CREATE SCHEMA forbidden','CREATE ROLE forbidden','SET ROLE palito_migrator','SELECT * FROM palito._prisma_migrations','TRUNCATE palito.users','CREATE TEMP TABLE forbidden(id int)']) await rejected(sql,[],'42501');
  const flags=await runtime.query('SELECT rolsuper,rolcreatedb,rolcreaterole,rolbypassrls FROM pg_roles WHERE rolname=current_user');
  assert.deepEqual(flags.rows[0],{rolsuper:false,rolcreatedb:false,rolcreaterole:false,rolbypassrls:false});
  assert.equal((await runtime.query("SELECT has_function_privilege(current_user,'palito.reject_history_change()','EXECUTE') AS allowed")).rows[0].allowed,false);
  await migrator.query('CREATE TABLE palito.permission_probe(id integer)');
  try {await rejected('SELECT * FROM palito.permission_probe',[],'42501');}
  finally {await migrator.query('DROP TABLE palito.permission_probe');}
});

test('real transaction rollback preserves original values when a constraint rejects a later statement', async () => {
  const before=await prisma.animal.findUniqueOrThrow({where:{id:ids.animalA}});
  await assert.rejects(prisma.$transaction(async db=>{
    await db.animal.update({where:{id:ids.animalA},data:{name:'Must roll back'}});
    await db.animal.update({where:{id:ids.animalA},data:{estimateMinor:-1n}});
  }));
  assert.equal((await prisma.animal.findUniqueOrThrow({where:{id:ids.animalA}})).name,before.name);
});

test('upgrade from first migration preserves existing rows; deploy is repeatable and schema matches Prisma', async () => {
  const env=urls(upgradeName); bootstrap(env);
  const temporary=mkdtempSync(join(backendDir,'.migration-test-'));
  try {
    const path=join(temporary,'migrations');mkdirSync(path);
    cpSync(join(backendDir,'prisma/migrations/20261115000100_core'),join(path,'20261115000100_core'),{recursive:true});
    cpSync(join(backendDir,'prisma/migrations/migration_lock.toml'),join(path,'migration_lock.toml'));
    const config=join(temporary,'prisma.config.ts');
    writeFileSync(config,`import {defineConfig} from 'prisma/config'; export default defineConfig({schema:${JSON.stringify(join(backendDir,'prisma/schema.prisma'))},migrations:{path:${JSON.stringify(path)}},datasource:{url:process.env.MIGRATION_DATABASE_URL}});`);
    runPrisma(['migrate','deploy','--config',config],env);
    const client=new pg.Client({connectionString:env.MIGRATION_DATABASE_URL});await client.connect();
    const sentinel=randomUUID();
    try {await client.query("INSERT INTO palito.users(id,firebase_uid,display_name,status) VALUES($1,$2,'Upgrade survivor','ACTIVE')",[sentinel, randomUUID()]);} finally {await client.end();}
    runPrisma(['migrate','deploy'],env);runPrisma(['migrate','deploy'],env);
    const upgraded=new pg.Client({connectionString:env.DATABASE_URL});await upgraded.connect();
    try {
      assert.equal((await upgraded.query('SELECT id FROM palito.users WHERE id=$1',[sentinel])).rowCount,1);
      await rejected("INSERT INTO palito.users(firebase_uid,display_name) VALUES('','Invalid')",[],'23514',upgraded);
    } finally {await upgraded.end();}
    const candidate = new PrismaClient({adapter:new PrismaPg({connectionString:env.DATABASE_URL},{schema:'palito'})});
    try {
      const pending = await candidate.user.create({data:{displayName:'Pending activation',phoneE164:'+8801700000101'}});
      await assertReleaseData(candidate);
      assert.equal((await candidate.user.findUniqueOrThrow({where:{id:sentinel}})).status,'ACTIVE');
      assert.deepEqual(await candidate.user.findUniqueOrThrow({where:{id:pending.id}}),pending);
      await assert.rejects(candidate.$transaction(async tx => {
        await tx.user.create({data:{displayName:'Local account',firebaseUid:'palito-local-vet'}});
        await assert.rejects(assertReleaseData(tx), /failed for sample_accounts$/);
        await tx.ledgerAccount.create({data:{accountKind:'USER_WALLET',ownerUserId:sentinel}});
        await tx.product.create({data:{sku:'LOCAL',nameBn:'খাদ্য',nameEn:'Feed',category:'FEED',unitPriceMinor:100n,stockQuantity:1}});
        await tx.device.create({data:{serialNumber:'local-only',secretHash:'a'.repeat(64)}});
        await assert.rejects(assertReleaseData(tx), /failed for sample_accounts, sandbox_finance, sandbox_commerce, simulated_services$/);
        throw new Error('rollback test records');
      }), /rollback test records/);
      await assertReleaseData(candidate);
    } finally {await candidate.$disconnect();}
    runPrisma(['migrate','diff','--from-config-datasource','--to-schema','prisma/schema.prisma','--exit-code'],env);
  } finally {rmSync(temporary,{recursive:true,force:true});}
});

// Explicit emulator command registers this real provider test; ordinary database CI
// does not silently report it as a passed or skipped provider check.
if (process.env.FIREBASE_AUTH_EMULATOR_HOST) test('Firebase emulator and PostgreSQL API verify onboarding, advisory scope, sessions, suspension and revocation', async t => {
  const { createApplication } = await import('../../src/application.js');
  const { loadConfig } = await import('../../src/platform/config.js');
  const { createLogger } = await import('../../src/platform/logger.js');
  const { getAuth } = await import('firebase-admin/auth');
  const { getApps } = await import('firebase-admin/app');
  const request = (await import('supertest')).default;
  const env = urls(databaseName);
  const config = loadConfig({
    ...env, AUTH_MODE: 'emulator', FIREBASE_PROJECT_ID: 'demo-palito',
    FIREBASE_AUTH_EMULATOR_HOST: process.env.FIREBASE_AUTH_EMULATOR_HOST, LOG_LEVEL: 'silent',
    CORS_ORIGINS: 'http://localhost:3000', RATE_LIMIT_MAX: '1000',
    AI_ADVISORY_PROVIDER: 'openai', OPENAI_API_KEY: 'palito-emulator-test-only', OPENAI_ADVISORY_MODEL: 'test-model',
  });
  const app = await createApplication(config, createLogger(config)); await app.init();
  const base = `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`;
  async function rest(path: string, body?: unknown) {
    const result = await fetch(`${base}${path}`, body ? { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' }, body: JSON.stringify(body) } : {});
    assert.ok(result.ok, `Emulator REST status ${result.status}`); return result.json();
  }
  async function phoneIdentity(phoneNumber: string) {
    const sent = await rest('/identitytoolkit.googleapis.com/v1/accounts:sendVerificationCode?key=synthetic-emulator-key', { phoneNumber });
    const codes = await rest('/emulator/v1/projects/demo-palito/verificationCodes');
    const code = codes.verificationCodes.find((item: { sessionInfo: string }) => item.sessionInfo === sent.sessionInfo).code;
    return rest('/identitytoolkit.googleapis.com/v1/accounts:signInWithPhoneNumber?key=synthetic-emulator-key', { sessionInfo: sent.sessionInfo, code });
  }
  try {
    const alice = await phoneIdentity('+8801700000001'); const bob = await phoneIdentity('+8801700000002');
    const server = app.getHttpServer();
    await request(server).get('/api/v1/me').expect(401);
    await request(server).get('/api/v1/me').set('Authorization', 'Bearer malformed-token').expect(401);
    // Emulator tokens are intentionally unsigned; verify claim denials through the real Admin adapter.
    for (const change of [{ aud: 'demo-other-project' }, { exp: 1 }]) {
      const parts = alice.idToken.split('.');
      parts[1] = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(parts[1], 'base64url').toString()), ...change })).toString('base64url');
      await request(server).get('/api/v1/me').set('Authorization', `Bearer ${parts.join('.')}`).expect(401);
    }
    await request(server).get('/api/v1/me').set('Authorization', `Bearer ${alice.idToken}`).expect(403);
    const aliceRequests = await Promise.all(Array.from({ length: 3 }, () =>
      request(server).post('/api/v1/onboarding')
        .send({ idToken: alice.idToken, displayName: 'Synthetic emulator farmer', locale: 'bn' })
        .expect(201),
    ));
    assert.equal(new Set(aliceRequests.map(response => response.body.id)).size, 1);
    await request(server).post('/api/v1/onboarding')
      .send({ idToken: bob.idToken, displayName: 'Synthetic emulator farmer', locale: 'bn' })
      .expect(201);

    await request(server).post('/api/v1/onboarding').send({ idToken: alice.idToken, displayName: 'Escalate', locale: 'bn', role: 'ADMIN' }).expect(400);
    const a = await request(server).get('/api/v1/me').set('Authorization', `Bearer ${alice.idToken}`).expect(200);
    const b = await request(server).get('/api/v1/me').set('Authorization', `Bearer ${bob.idToken}`).expect(200);
    assert.notEqual(a.body.userId, b.body.userId); assert.deepEqual(a.body.memberships, []);
    assert.ok(!JSON.stringify(a.body).includes(b.body.userId)); assert.ok(!JSON.stringify(a.body).includes(alice.localId));
    const syncPath = '/api/v1/sync/revisions?workspace=care';
    const revision = (token: string) => request(server).get(syncPath).set('Authorization', 'Bearer ' + token).expect(200);
    const aliceRevision = (await revision(alice.idToken)).body;
    const bobRevision = (await revision(bob.idToken)).body;
    assert.equal(aliceRevision.userId, a.body.userId);
    await request(server).get(syncPath).expect(401);
    await request(server).get(syncPath + '&userId=' + a.body.userId).set('Authorization', 'Bearer ' + bob.idToken).expect(400);
    await request(server).get('/api/v1/sync/revisions?workspace=operations').set('Authorization', 'Bearer ' + bob.idToken).expect(403);
    await request(server).get('/api/v1/sync/revisions?workspace=finance').set('Authorization', 'Bearer ' + bob.idToken).expect(403);
    const farm = await prisma.farm.create({ data: { ownerId: a.body.userId, name: 'Sync test farm', district: 'Dhaka', address: 'Test address', areaAcres: '1' } });
    const aliceAfter = (await revision(alice.idToken)).body;
    assert.notEqual(aliceAfter.revision, aliceRevision.revision);
    assert.equal(aliceAfter.access, aliceRevision.access);
    assert.deepEqual((await revision(bob.idToken)).body, bobRevision);
    assert.equal(a.body.features.vetAdvisory, true);
    assert.equal(a.body.features.extensionsSandbox, false);
    const animal = await prisma.animal.create({ data: {
      farmId: farm.id, ownerId: a.body.userId, tag: 'ADVISORY-HTTP', name: 'Test animal',
      species: 'cattle', breed: 'Local', sex: 'female', birthDate: new Date('2021-01-01'),
      weightKg: '250', estimateMinor: 1000000n,
    } });
    const advisoryInput = {
      animalId: animal.id, modality: 'TEXT', promptText: 'Reduced appetite', providerConsentVersion: 'openai-advisory-v1',
    };
    const originalFetch = globalThis.fetch;
    const stub = t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      if (String(input) !== 'https://api.openai.com/v1/responses') return originalFetch(input, init);
      return Response.json({ status: 'completed', output: [{ type: 'message', content: [
        { type: 'output_text', text: '{"priority":"contact_vet","observations":["appetite"]}' },
      ] }] });
    });
    try {
      await request(server).post('/api/v1/ai/requests').send(advisoryInput).expect(401);
      await request(server).post('/api/v1/ai/requests').set('Authorization', `Bearer ${bob.idToken}`)
        .set('Idempotency-Key', randomUUID()).send(advisoryInput).expect(404);
      const enqueued = await request(server).post('/api/v1/ai/requests').set('Authorization', `Bearer ${alice.idToken}`)
        .set('Idempotency-Key', randomUUID()).send(advisoryInput).expect(200);
      assert.equal(enqueued.body.status, 'QUEUED');
      const queuedRev = (await revision(alice.idToken)).body;
      await app.get(OutboxWorkerService).processBatch('advisory-api-test');
      const list = await request(server).get('/api/v1/ai/requests').set('Authorization', `Bearer ${alice.idToken}`).expect(200);
      assert.equal(list.body.items[0].id, enqueued.body.id);
      assert.equal(list.body.items[0].status, 'COMPLETED');
      assert.ok(!JSON.stringify(list.body).includes(advisoryInput.promptText));
      const foreign = await request(server).get('/api/v1/ai/requests').set('Authorization', `Bearer ${bob.idToken}`).expect(200);
      assert.deepEqual(foreign.body.items, []);
      assert.notEqual((await revision(alice.idToken)).body.revision, queuedRev.revision);
      assert.deepEqual((await revision(bob.idToken)).body, bobRevision);
    } finally { stub.mock.restore(); }
    const csrf = await request(server).get('/api/v1/sessions/csrf').expect(200);
    const csrfCookie = (csrf.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    await request(server).post('/api/v1/sessions').send({ idToken: alice.idToken }).expect(403);
    const exchanged = await request(server).post('/api/v1/sessions').set('Origin', 'http://localhost:3000').set('Cookie', csrfCookie).set('X-CSRF-Token', csrf.body.csrfToken).send({ idToken: alice.idToken }).expect(201);
    const cookie = (exchanged.headers['set-cookie'] as unknown as string[]).find((value: string) => value.startsWith('__Host-palito-session=') && !value.startsWith('__Host-palito-session=;'));
    assert.ok(cookie); assert.ok(cookie.includes('HttpOnly') && cookie.includes('Secure') && cookie.includes('SameSite=Strict'));
    let session = cookie.split(';')[0]!;
    const firstSession = session;
    const rotateCsrf = await request(server).get('/api/v1/sessions/csrf').expect(200);
    const rotateCookie = (rotateCsrf.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    const rotated = await request(server).post('/api/v1/sessions').set('Origin', 'http://localhost:3000').set('Cookie', `${session}; ${rotateCookie}`).set('X-CSRF-Token', rotateCsrf.body.csrfToken).send({idToken: alice.idToken}).expect(201);
    const nextCookie = (rotated.headers['set-cookie'] as unknown as string[]).find(value => value.startsWith('__Host-palito-session=') && !value.startsWith('__Host-palito-session=;'));
    assert.ok(nextCookie); session = nextCookie.split(';')[0]!; assert.notEqual(session, firstSession);
    await request(server).get('/api/v1/me').set('Cookie', firstSession).expect(401);
    await request(server).get('/api/v1/me').set('Cookie', session).expect(200);
    await request(server).get('/api/v1/me').set('Cookie', session).set('Authorization', `Bearer ${bob.idToken}`).expect(401);
    await prisma.user.update({ where: { id: a.body.userId }, data: { status: 'SUSPENDED' } });
    await request(server).get('/api/v1/me').set('Cookie', session).expect(403);
    await prisma.user.update({ where: { id: a.body.userId }, data: { status: 'ACTIVE' } });
    const logoutCsrf = await request(server).get('/api/v1/sessions/csrf').expect(200);
    const logoutCookie = (logoutCsrf.headers['set-cookie'] as unknown as string[])[0]!.split(';')[0]!;
    await request(server).delete('/api/v1/sessions/current').set('Origin', 'https://evil.example').set('Cookie', `${session}; ${logoutCookie}`).set('X-CSRF-Token', logoutCsrf.body.csrfToken).expect(403);
    await request(server).delete('/api/v1/sessions/current').set('Origin', 'http://localhost:3000').set('Cookie', `${session}; ${logoutCookie}`).set('X-CSRF-Token', logoutCsrf.body.csrfToken).expect(200);
    await request(server).get('/api/v1/me').set('Cookie', session).expect(401);
    const firebase = getAuth(getApps().find(app => app.name === 'palito-demo-palito'));
    await firebase.updateUser(bob.localId, { disabled: true });
    await request(server).get('/api/v1/me').set('Authorization', `Bearer ${bob.idToken}`).expect(401);
    const fresh = await phoneIdentity('+8801700000003');
    await request(server).post('/api/v1/onboarding').send({ idToken: fresh.idToken, displayName: 'Revocation fixture', locale: 'bn' }).expect(201);
    const checkContact = (idToken: string, newPhone?: string) =>
      request(server).post('/api/v1/me/contact-check').set('Authorization', `Bearer ${fresh.idToken}`).send({ idToken, newPhone });
    await checkContact(alice.idToken).expect(403);
    await checkContact(fresh.idToken, 'invalid').expect(400);
    await checkContact(fresh.idToken, '+8801700000001').expect(409);
    await checkContact(fresh.idToken, '+8801700000099').expect(201, { verified: true });
    await request(server).post('/api/v1/sessions/revoke-all').set('Authorization', `Bearer ${fresh.idToken}`).send({idToken:alice.idToken}).expect(403);
    await request(server).post('/api/v1/sessions/revoke-all').set('Authorization', `Bearer ${fresh.idToken}`).send({idToken:fresh.idToken}).expect(201);
    await request(server).get('/api/v1/me').set('Authorization', `Bearer ${fresh.idToken}`).expect(401);
    // Move valid-since beyond the token auth_time using the official emulator admin API.
    await rest('/identitytoolkit.googleapis.com/v1/accounts:update?key=synthetic-emulator-key', { localId: fresh.localId, validSince: String(Math.floor(Date.now()/1000) + 1) });
    await request(server).get('/api/v1/me').set('Authorization', `Bearer ${fresh.idToken}`).expect(401);
  } finally { await app.close(); }
});

let browserActivation: import('./activation.scenario.js').BrowserActivation | undefined;

if(process.env.FIREBASE_AUTH_EMULATOR_HOST) test('staff invitation, official emulator SMS MFA, first-admin bootstrap, approval, recovery and permission matrix',async()=>{
 const {createApplication}=await import('../../src/application.js');const {loadConfig}=await import('../../src/platform/config.js');const {createLogger}=await import('../../src/platform/logger.js');
 const {bootstrapFirstAdministrator}=await import('../../src/identity/bootstrap-admin.js');const {getAuth}=await import('firebase-admin/auth');const {getApps}=await import('firebase-admin/app');
 const request=(await import('supertest')).default;
 const config=loadConfig({...urls(databaseName),AUTH_MODE:'emulator',FIREBASE_PROJECT_ID:'demo-palito',FIREBASE_AUTH_EMULATOR_HOST:process.env.FIREBASE_AUTH_EMULATOR_HOST,LOG_LEVEL:'silent',CORS_ORIGINS:'http://localhost:3000',RATE_LIMIT_MAX:'1000'});
 const app=await createApplication(config,createLogger(config));await app.init();const server=app.getHttpServer();
 const base=`http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`;
 async function rest(path: string, body?: unknown) {
  // The subprocess seed blocks the test event loop, so avoid reusing emulator sockets across it.
  const headers = { Connection: 'close' };
  const response = await fetch(`${base}${path}`, body ? {
    method: 'POST', headers: { ...headers, 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify(body),
  } : { headers });
  const data = await response.json();
  assert.ok(response.ok, `Emulator status ${response.status}: ${data.error?.message}`);
  return data;
 }
 const endpoint=(method:string,v='v1')=>`/identitytoolkit.googleapis.com/${v}/accounts:${method}?key=synthetic-emulator-key`;
 const mfa=(method:string)=>`/identitytoolkit.googleapis.com/v2/accounts/${method}?key=synthetic-emulator-key`;
 async function code(sessionInfo:string){const values=await rest('/emulator/v1/projects/demo-palito/verificationCodes');return values.verificationCodes.find((v:{sessionInfo:string})=>v.sessionInfo===sessionInfo).code;}
 async function identity(email:string,phone:string, seeded = false){
  const password='Synthetic-emulator-password-only-123!';const firebase=getAuth(getApps().find(a=>a.name==='palito-demo-palito'));
  const user=seeded ? await firebase.getUserByEmail(email) : await firebase.createUser({email,password,emailVerified:true});
  const primary=await rest(endpoint('signInWithPassword'),{email,password,returnSecureToken:true});
  const start=await rest(mfa('mfaEnrollment:start'),{idToken:primary.idToken,phoneEnrollmentInfo:{phoneNumber:phone}});
  const info=start.phoneSessionInfo.sessionInfo;
  await rest(mfa('mfaEnrollment:finalize'),{idToken:primary.idToken,displayName:'Synthetic factor',phoneVerificationInfo:{sessionInfo:info,code:await code(info)}});
  const pending=await rest(endpoint('signInWithPassword'),{email,password,returnSecureToken:true});assert.ok(pending.mfaPendingCredential);
  const challenge=await rest(mfa('mfaSignIn:start'),{mfaPendingCredential:pending.mfaPendingCredential,mfaEnrollmentId:pending.mfaInfo[0].mfaEnrollmentId,phoneSignInInfo:{}});
  const session=challenge.phoneResponseInfo.sessionInfo;
  const signed=await rest(mfa('mfaSignIn:finalize'),{mfaPendingCredential:pending.mfaPendingCredential,phoneVerificationInfo:{sessionInfo:session,code:await code(session)}});
  return {token:signed.idToken,primary:primary.idToken,user:await firebase.getUser(user.uid)};
 }
 try{
  const adminIdentity=await identity('synthetic-admin@example.test','+8801700000011');
  assert.deepEqual(await bootstrapFirstAdministrator(prisma,adminIdentity.user,false),{ready:true,changed:false});
  const bootstraps=await Promise.allSettled([bootstrapFirstAdministrator(prisma,adminIdentity.user,true),bootstrapFirstAdministrator(prisma,adminIdentity.user,true)]);
  assert.equal(bootstraps.filter(result=>result.status==='fulfilled').length,1);
  await assert.rejects(bootstrapFirstAdministrator(prisma,adminIdentity.user,true));
  const auth=(path:string)=>request(server).post(path).set('Authorization',`Bearer ${adminIdentity.token}`);
  const org=await auth('/api/v1/staff/organizations').send({name:'Synthetic clinic',kind:'CLINIC'}).expect(201);
  await request(server).post('/api/v1/staff/invitations').set('Authorization',`Bearer ${adminIdentity.primary}`).send({organizationId:org.body.id,email:'vet@example.test',role:'VET'}).expect(403);
  const vet=await identity('synthetic-vet@example.test','+8801700000012');
  const invitation=await auth('/api/v1/staff/invitations').send({organizationId:org.body.id,email:vet.user.email,role:'VET'}).expect(201);
  assert.ok(invitation.body.invitationToken);assert.equal((await prisma.staffInvitation.findUniqueOrThrow({where:{id:invitation.body.id}})).tokenHash, (await import('../../src/identity/sessions.js')).fingerprint(invitation.body.invitationToken));
  await request(server).post('/api/v1/staff/invitations/accept').send({idToken:vet.primary,invitationToken:invitation.body.invitationToken,displayName:'Vet',registrationNumber:'SYNTHETIC-M3-VET'}).expect(403);
  const accepted=await request(server).post('/api/v1/staff/invitations/accept').send({idToken:vet.token,invitationToken:invitation.body.invitationToken,displayName:'Vet',registrationNumber:'SYNTHETIC-M3-VET'}).expect(201);
  await request(server).post('/api/v1/staff/invitations/accept').send({idToken:vet.token,invitationToken:invitation.body.invitationToken,displayName:'Vet'}).expect(403);
  const before=await request(server).get('/api/v1/me').set('Authorization',`Bearer ${vet.token}`).expect(200);assert.deepEqual(before.body.memberships,[]);
  await auth(`/api/v1/staff/vets/${accepted.body.userId}/credential`).send({status:'VERIFIED'}).expect(201);
  const verified=await request(server).get('/api/v1/me').set('Authorization',`Bearer ${vet.token}`).expect(200);assert.equal(verified.body.memberships[0].role,'VET');
  await request(server).post('/api/v1/staff/invitations').set('Authorization',`Bearer ${vet.token}`).send({organizationId:org.body.id,email:'other@example.test',role:'VET'}).expect(403);
  await auth('/api/v1/staff/invitations').send({organizationId:org.body.id,email:'wrong@example.test',role:'ADMIN'}).expect(403);
  const expired=await auth('/api/v1/staff/invitations').send({organizationId:org.body.id,email:vet.user.email,role:'VET'}).expect(201);
  await prisma.staffInvitation.update({where:{id:expired.body.id},data:{createdAt:new Date(Date.now()-7200000),expiresAt:new Date(Date.now()-3600000)}});
  await request(server).post('/api/v1/staff/invitations/accept').send({idToken:vet.token,invitationToken:expired.body.invitationToken,displayName:'Expired'}).expect(403);
  const foreign=await auth('/api/v1/staff/invitations').send({organizationId:org.body.id,email:'another@example.test',role:'VET'}).expect(201);
  await request(server).post('/api/v1/staff/invitations/accept').send({idToken:vet.token,invitationToken:foreign.body.invitationToken,displayName:'Wrong target'}).expect(403);
  await auth(`/api/v1/staff/invitations/${foreign.body.id}/revoke`).send({}).expect(201);
  const recovery=await request(server).post('/api/v1/me/recovery-requests').set('Authorization',`Bearer ${vet.token}`).send({kind:'LOST_FACTOR'}).expect(201);
  await request(server).post(`/api/v1/staff/recovery-requests/${recovery.body.id}/decision`).set('Authorization',`Bearer ${vet.token}`).send({decision:'APPROVED'}).expect(403);
  await auth(`/api/v1/staff/recovery-requests/${recovery.body.id}/decision`).send({decision:'APPROVED'}).expect(201);
  await auth(`/api/v1/staff/recovery-requests/${recovery.body.id}/decision`).send({decision:'APPROVED'}).expect(409);
  const known=await request(server).post('/api/v1/recovery-requests').send({email:vet.user.email}).expect(201);
  const unknown=await request(server).post('/api/v1/recovery-requests').send({email:'unknown@example.test'}).expect(201);assert.deepEqual(known.body,unknown.body);
  await auth(`/api/v1/staff/memberships/${verified.body.memberships[0].id}/status`).send({status:'REVOKED'}).expect(201);
  const stale=await request(server).get('/api/v1/me').set('Authorization',`Bearer ${vet.token}`).expect(200);assert.deepEqual(stale.body.memberships,[]);
  await auth(`/api/v1/staff/users/${accepted.body.userId}/status`).send({status:'SUSPENDED'}).expect(201);
  await request(server).get('/api/v1/me').set('Authorization',`Bearer ${vet.token}`).expect(403);
  await rejected('UPDATE palito.identity_audit SET action=$1',['FORGED'],'42501');
  await rejected('DELETE FROM palito.identity_audit',[],'23514',migrator);
  const events=await prisma.identityAudit.findMany();assert.ok(events.some(e=>e.action==='INITIAL_ADMIN_PROVISIONED'));assert.ok(events.some(e=>e.action==='INVITATION_ACCEPTED'));

  const seed = (overrides: NodeJS.ProcessEnv = {}) => spawnSync(
    process.execPath,
    [fileURLToPath(new URL('../../src/seed.js', import.meta.url)), '--local-sample'],
    { env: { ...process.env, ...urls(databaseName), AUTH_MODE: 'emulator',
      FIREBASE_PROJECT_ID: 'demo-palito', LOCAL_SAMPLE_STAFF_PASSWORD: 'Synthetic-emulator-password-only-123!',
      ...overrides }, encoding: 'utf8', timeout: 30000 },
  );
  assert.equal(seed({ SEED_SYNTHETIC: 'false' }).status, 1);
  assert.equal(seed({ AUTH_MODE: 'firebase' }).status, 1);
  for (let run = 0; run < 2; run++) {
    const result = seed();
    assert.equal(result.status, 0, result.stderr);
  }
  assert.equal(await prisma.user.count({ where: { firebaseUid: { startsWith: 'palito-local-' } } }), 9);
  for (const [phoneNumber, expectedFarm] of [
    ['+8801714829310', 'শাপলা ডেইরি খামার · Shapla Dairy Farm'],
    ['+8801827641950', 'দোয়েল এগ্রো ফার্ম · Doyel Agro Farm'],
  ] as const) {
    const { sessionInfo } = await rest(endpoint('sendVerificationCode'), { phoneNumber });
    const farmer = await rest(endpoint('signInWithPhoneNumber'), { sessionInfo, code: await code(sessionInfo) });
    const farms = await request(server).get('/api/v1/farms').set('Authorization', `Bearer ${farmer.idToken}`).expect(200);
    assert.deepEqual(farms.body.items.map((farm: { name: string }) => farm.name), [expectedFarm]);
  }

  let reviewer = '';
  for (const [name, phone, role] of [
    ['vet', '+8801913584720', 'VET'],
    ['bank', '+8801718492635', 'BANK_STAFF'],
    ['insurer', '+8801819374625', 'INSURER_STAFF'],
    ['admin', '+8801516294830', 'ADMIN'],
  ] as const) {
    const account = await identity(`${name}@palito.example`, phone, true);
    const primary = await request(server).get('/api/v1/me').set('Authorization', `Bearer ${account.primary}`).expect(200);
    assert.deepEqual(primary.body.memberships, []);
    const approved = await request(server).get('/api/v1/me').set('Authorization', `Bearer ${account.token}`).expect(200);
    assert.deepEqual(approved.body.memberships.map((membership: { role: string }) => membership.role), [role]);
    if (role === 'ADMIN') reviewer = account.token;
  }
  assert.equal(seed().status, 0, 'Reseeding after MFA enrollment must preserve identities');

  assert.ok(reviewer);
  const { activationScenario } = await import('./activation.scenario.js');
  browserActivation = await activationScenario({
    server, prisma, migrator,
    requester: adminIdentity.token, noMfa: adminIdentity.primary, reviewer,
    phoneSignIn: async phoneNumber => {
      const { sessionInfo } = await rest(endpoint('sendVerificationCode'), { phoneNumber });
      return rest(endpoint('signInWithPhoneNumber'), { sessionInfo, code: await code(sessionInfo) });
    },
  });


 }finally{await app.close();}
});

if(process.env.BROWSER_E2E==='true') test('Chromium verified sign-in, care synchronization and staff dashboards via Next proxy',async()=>{
 const {createApplication}=await import('../../src/application.js');const {loadConfig}=await import('../../src/platform/config.js');const {createLogger}=await import('../../src/platform/logger.js');
 const config=loadConfig({...urls(databaseName),AUTH_MODE:'emulator',FIREBASE_PROJECT_ID:'demo-palito',FIREBASE_AUTH_EMULATOR_HOST:process.env.FIREBASE_AUTH_EMULATOR_HOST,HEALTHCARE_NO_CHARGE_PILOT:'true',FINANCE_SANDBOX_ENABLED:'true',PAYMENT_PROVIDER:'sandbox',SANDBOX_WEBHOOK_SECRET:'synthetic-browser-audit-only',EXTENSIONS_SANDBOX_ENABLED:'true',LOG_LEVEL:'silent',CORS_ORIGINS:'http://localhost:3000',RATE_LIMIT_MAX:'1000'});
 const app=await createApplication(config,createLogger(config));await app.listen(4000,'127.0.0.1');
 try{const {careVet}=await import('./care-api.scenario.js');const vet=await careVet(prisma);const {browserJourney}=await import('./browser.scenario.js');await browserJourney(vet, browserActivation);}finally{await app.close();}
});

test('M4 healthcare: scoped farms, records, two-instance booking race, state machine, immutable prescriptions, private images, consent and transfer',async()=>{
 const {careScenario}=await import('./care.scenario.js');await careScenario(prisma,urls(databaseName));
});

test('M5 jobs & notifications: outbox dedupe, crash/lease recovery, dead-letter retry, reminder escalation & adherence, expired file cleanup and audit immutability',async()=>{
 const {opsScenario}=await import('./ops.scenario.js');await opsScenario(prisma,urls(databaseName));
});

test('M6 lending & ledger sandbox: maker/checker valuations, redacted risk, 70% LTV cap, collateral lock race, disbursement/repayment HMAC webhooks & double-entry reconciliation',async()=>{
 const {financeScenario}=await import('./finance.scenario.js');await financeScenario(prisma,urls(databaseName));
});

test('M7 insurance & claim settlement sandbox: policy enrollment, confirmed premium, incident coverage, vet referral/opinion, maker/checker decision, deceased animal borrowing block & debt-first settlement',async()=>{
 const {insuranceScenario}=await import('./insurance.scenario.js');await insuranceScenario(prisma,urls(databaseName));
});

test('Expo push consent, submission retries, receipt recovery and scoped revocation use PostgreSQL', async t => {
  const { pushScenario } = await import('./push.scenario.js');
  await pushScenario(prisma, urls(databaseName), t);
});

test('Physical sensor enrollment, HTTP telemetry, alerts, disconnect and ownership transfer use PostgreSQL', async () => {
  const { sensorScenario } = await import('./sensor.scenario.js');
  await sensorScenario(prisma, urls(databaseName));
});

test('M8 extensions (telemetry, alerts, bounded AI, call tokens, commerce/refund, published content & exports) and M9 cross-tenant security isolation',async()=>{
 const {extensionsScenario}=await import('./extensions.scenario.js');await extensionsScenario(prisma,urls(databaseName));
});

if(process.env.FIREBASE_AUTH_EMULATOR_HOST)test('M4 official Firebase phone/MFA HTTP workflow and raw private upload boundaries',async()=>{
 const {careApiScenario}=await import('./care-api.scenario.js');await careApiScenario(prisma,urls(databaseName));
});

test('LiveKit video limits admission to the assigned pair and delivers consent revocation through the outbox', async t => {
  const config = loadConfig({
    ...urls(databaseName), AUTH_MODE: 'firebase', FIREBASE_PROJECT_ID: 'palito-video-verify',
    CONSULTATION_VIDEO_PROVIDER: 'livekit', LIVEKIT_URL: 'wss://palito-test.livekit.cloud',
    LIVEKIT_API_KEY: 'test-livekit-key', LIVEKIT_API_SECRET: 'test-livekit-secret-only', LOG_LEVEL: 'silent',
  });
  const db = { prisma } as DatabaseService;
  const service = new ConsultationVideoService(db, config);
  const worker = new OutboxWorkerService(db, config, createLogger(config));
  const clinician = await prisma.user.create({
    data: { firebaseUid: 'synthetic-video-vet', displayName: 'Synthetic video veterinarian', status: 'ACTIVE' },
  });
  const clinic = await prisma.organization.create({
    data: { kind: 'CLINIC', name: 'Synthetic video clinic', status: 'ACTIVE' },
  });
  const membership = await prisma.membership.create({
    data: { userId: clinician.id, organizationId: clinic.id, organizationKind: 'CLINIC', role: 'VET', status: 'ACTIVE' },
  });
  await prisma.vetCredential.create({ data: {
    userId: clinician.id, status: 'VERIFIED', registrationNumber: 'PALITO-SYNTHETIC-VIDEO',
    reviewedById: ids.reviewer, reviewedAt: new Date(),
  } });
  const owner = {
    userId: ids.farmerB, firebaseUid: 'synthetic-m2-farmer-b', displayName: 'Synthetic video farmer',
    locale: 'en', status: 'ACTIVE', capabilities: [], memberships: [],
  } satisfies AccountPrincipal;
  const assigned = {
    ...owner, userId: clinician.id, firebaseUid: clinician.firebaseUid!,
    memberships: [{ id: membership.id, organizationId: clinic.id, role: 'VET' }],
  } satisfies AccountPrincipal;
  const stranger = { ...owner, userId: ids.farmerA };
  const start = new Date(Date.now() + 60_000);
  const appointment = await prisma.appointment.create({ data: {
    animalId: ids.animalB, farmId: ids.farmB, farmerId: owner.userId, vetId: clinician.id,
    startsAt: start, endsAt: new Date(start.getTime() + 15 * 60_000),
    mode: 'video', status: 'ACCEPTED', reason: 'Verify consultation video',
    grant: { create: {
      farmerId: owner.userId, consentVersion: 'care-v1', expiresAt: new Date(start.getTime() + 3600_000),
    } },
  } });
  const revocations: Record<string, unknown>[] = [];
  let roomCreations = 0;
  const provider = t.mock.method(globalThis, 'fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = new URL(String(input));
    assert.equal(url.origin, 'https://palito-test.livekit.cloud');
    const body = JSON.parse(String(init?.body));
    if (url.pathname.endsWith('/CreateRoom')) {
      roomCreations++;
      assert.equal(body.maxParticipants, 2);
      return Response.json({ name: body.name, maxParticipants: 2 });
    }
    assert.ok(url.pathname.endsWith('/RemoveParticipant'));
    revocations.push(body);
    return Response.json({});
  });
  await assert.rejects(service.join(stranger, appointment.id), error => (error as { status?: number }).status === 404);
  await assert.rejects(service.join({ ...assigned, memberships: [] }, appointment.id),
    error => (error as { status?: number }).status === 403);
  assert.equal(provider.mock.callCount(), 0);
  const [first, second] = await Promise.all([service.join(owner, appointment.id), service.join(assigned, appointment.id)]);
  assert.equal(first.roomId, second.roomId);
  assert.equal(roomCreations, 2);
  assert.equal(await prisma.consultationVideoRoom.count({ where: { appointmentId: appointment.id } }), 1);
  const verifier = new TokenVerifier(config.LIVEKIT_API_KEY!, config.LIVEKIT_API_SECRET!);
  const farmerToken = await verifier.verify(first.token);
  const vetToken = await verifier.verify(second.token);
  const claims = JSON.parse(Buffer.from(first.token.split('.')[1]!, 'base64url').toString());
  assert.equal(claims.sub, 'farmer');
  assert.equal(JSON.parse(Buffer.from(second.token.split('.')[1]!, 'base64url').toString()).sub, 'veterinarian');
  assert.ok(claims.exp - claims.nbf <= 60);
  assert.equal(farmerToken.video?.room, `palito-${first.roomId}`);
  assert.equal(vetToken.video?.room, farmerToken.video?.room);
  assert.equal(farmerToken.video?.canPublishData, false);
  assert.deepEqual(farmerToken.video?.canPublishSources, ['camera', 'microphone']);
  assert.deepEqual(await service.access(owner, appointment.id, first.roomId), { allowed: true });

  await prisma.careGrant.update({ where: { appointmentId: appointment.id }, data: { revokedAt: new Date() } });
  await assert.rejects(service.access(assigned, appointment.id, first.roomId));
  await assert.rejects(service.join(owner, appointment.id));
  const event = await prisma.outboxEvent.findUniqueOrThrow({
    where: { dedupeKey: `consultation-video-closed:${first.roomId}` },
  });
  assert.equal(event.topic, VIDEO_ROOM_CLOSED);
  assert.equal(event.status, 'PENDING');
  await worker.processBatch('video-integration', { batchSize: 1 });
  assert.deepEqual(revocations.map(body => body.identity).sort(), ['farmer', 'veterinarian']);
  assert.ok(revocations.every(body => body.room === `palito-${first.roomId}` &&
    Number(body.revokeTokenTs) >= Math.floor(Date.now() / 1000)));
  assert.equal((await prisma.outboxEvent.findUniqueOrThrow({ where: { id: event.id } })).status, 'COMPLETED');
});

if (process.env.TEST_BACKUP_RESTORE === 'true') test('Recovery drill compares every table and rebuilds private objects without touching originals', async () => {
  const recoveryPath = './recovery.scenario.js';
  const { recoveryScenario } = (await import(recoveryPath)) as {
    recoveryScenario: (...args: unknown[]) => Promise<void>;
  };
  await recoveryScenario(backendDir, runtime, urls(databaseName), localObjectStorage());
});
