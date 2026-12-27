import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { createApplication } from '../../src/application.js';
import { ExtensionsService } from '../../src/extensions/extensions.service.js';
import type { AccountPrincipal } from '../../src/identity/accounts.js';
import { OutboxWorkerService } from '../../src/ops/outbox.worker.js';
import { loadConfig } from '../../src/platform/config.js';
import type { DatabaseService } from '../../src/platform/database.js';
import { createLogger } from '../../src/platform/logger.js';
import request from 'supertest';

const key = () => randomUUID();
const credentials = () => ({ deviceSecret: randomBytes(32).toString('hex'), pairingCode: randomBytes(32).toString('hex') });

export async function sensorScenario(prisma: PrismaClient, env: NodeJS.ProcessEnv) {
  const config = loadConfig({ ...env, AUTH_MODE: 'firebase', FIREBASE_PROJECT_ID: 'palito-local-sensor-test',
    TELEMETRY_ENABLED: 'true', LOG_LEVEL: 'silent' });
  const logger = createLogger(config);
  const db = { prisma } as DatabaseService;
  const extensions = new ExtensionsService(db, config);
  const sandbox = new ExtensionsService(db, loadConfig({ ...env, EXTENSIONS_SANDBOX_ENABLED: 'true', LOG_LEVEL: 'silent' }));
  const worker = new OutboxWorkerService(db, config, logger);

  async function actor(): Promise<AccountPrincipal> {
    const user = await prisma.user.create({ data: { firebaseUid: `synthetic-sensor-${key()}`, displayName: 'Sensor verification', status: 'ACTIVE' } });
    return { userId: user.id, firebaseUid: user.firebaseUid!, status: 'ACTIVE', displayName: user.displayName,
      locale: 'en', memberships: [], capabilities: [] };
  }
  const owner = await actor();
  const buyer = await actor();
  const operator = await actor();
  const organization = await prisma.organization.create({ data: { name: 'Sensor test platform', kind: 'PLATFORM', status: 'ACTIVE' } });
  const membership = await prisma.membership.create({ data: { userId: operator.userId, organizationId: organization.id,
    organizationKind: organization.kind, role: 'ADMIN', status: 'ACTIVE' } });
  const admin = { ...operator, memberships: [{ id: membership.id, organizationId: organization.id, role: 'ADMIN' as const }] };
  const farm = (ownerId: string) => prisma.farm.create({ data: { ownerId, name: 'Sensor testing farm', district: 'Dhaka', address: 'Test address', areaAcres: 1 } });
  const firstFarm = await farm(owner.userId);
  const secondFarm = await farm(buyer.userId);
  const animal = await prisma.animal.create({ data: { ownerId: owner.userId, farmId: firstFarm.id, tag: key().toUpperCase(),
    name: 'Sensor test animal', species: 'cattle', breed: 'Test', sex: 'female', birthDate: new Date('2024-01-01'), weightKg: 250, estimateMinor: 100000n } });
  const secrets = credentials();
  const input = { serialNumber: `PAL-${key()}`, firmwareVersion: '1.2.0', reportingIntervalSeconds: 60, ...secrets };
  const commandKey = key();
  await assert.rejects(extensions.provisionDevice(operator, commandKey, input), { status: 403 });
  const device = await extensions.provisionDevice(admin, commandKey, input);
  assert.deepEqual(await extensions.provisionDevice(admin, commandKey, input), device);
  for (const secret of Object.values(secrets)) {
    assert.ok(!JSON.stringify(device).includes(secret));
    const saved = await prisma.extensionCommand.findUniqueOrThrow({ where: { actorId_key: { actorId: admin.userId, key: commandKey } } });
    assert.ok(!JSON.stringify(saved).includes(secret));
  }
  const proof = { deviceId: device.id, provisioningSecret: secrets.pairingCode };
  await assert.rejects(extensions.bindDevice(buyer, animal.id, key(), proof), { status: 404 });
  await assert.rejects(extensions.bindDevice(owner, animal.id, key(), { ...proof, provisioningSecret: secrets.deviceSecret }), { status: 403 });
  const bindKey = key();
  const binding = await extensions.bindDevice(owner, animal.id, bindKey, proof);
  assert.deepEqual(await extensions.bindDevice(owner, animal.id, bindKey, proof), binding);
  assert.equal((await prisma.device.findUniqueOrThrow({ where: { id: device.id } })).pairingHash, null);
  assert.equal((await extensions.animalTelemetry(owner, animal.id) as { status: string }).status, 'WAITING');

  const app = await createApplication(config, logger);
  await app.init();
  try {
    const api = request(app.getHttpServer());
    const devicePath = `/api/v1/devices/${device.id}`;
    const telemetryPath = `${devicePath}/telemetry`;
    const header = 'X-Palito-Device-Secret';
    await api.get(`${devicePath}/session`).set(header, secrets.pairingCode).expect(401);
    await api.get(`/api/v1/animals/${animal.id}/telemetry`).expect(401);
    const session = await api.get(`${devicePath}/session`).set(header, secrets.deviceSecret).expect(200);
    assert.equal(session.body.lastSequence, 0);
    const reading = { sessionEpoch: session.body.sessionEpoch, sequenceNumber: 1,
      observedAt: new Date().toISOString(), temperatureC: 40.1, heartRateBpm: 83, activityIndex: 21, batteryPct: 14 };
    const careRevision = async (subject: string) => {
      const [row] = await prisma.$queryRaw<{ revision: bigint }[]>`SELECT revision FROM palito.workspace_revisions WHERE topic='care' AND subject=${subject}`;
      return row?.revision ?? 0n;
    };
    const beforeOwner = await careRevision(owner.userId);
    const beforeBuyer = await careRevision(buyer.userId);
    await api.post(telemetryPath).set(header, secrets.deviceSecret).send({ ...reading, sequenceNumber: 2147483648 }).expect(400);
    await api.post(telemetryPath).set(header, secrets.deviceSecret).send({ ...reading, sessionEpoch: 2 }).expect(409);
    const received = await Promise.all([1, 2].map(() => api.post(telemetryPath).set(header, secrets.deviceSecret).send(reading).expect(200)));
    assert.equal(received.filter(r => r.body.duplicate).length, 1);
    assert.equal(received[0]!.body.readingId, received[1]!.body.readingId);
    assert.equal(await careRevision(owner.userId), beforeOwner + 1n);
    assert.equal(await careRevision(buyer.userId), beforeBuyer);
    await api.post(telemetryPath).set(header, secrets.deviceSecret).send({ ...reading, batteryPct: 13 }).expect(409);
    const ownerView = await extensions.animalTelemetry(owner, animal.id) as { status: string; items: unknown[] };
    assert.equal(ownerView.status, 'CONNECTED');
    assert.equal(ownerView.items.length, 1);
    assert.deepEqual((await sandbox.animalTelemetry(owner, animal.id)).items, []);
    assert.ok(!JSON.stringify(ownerView).includes(secrets.deviceSecret));
    await assert.rejects(extensions.animalTelemetry(buyer, animal.id), { status: 404 });
    const { items: [alert] } = await extensions.listAlerts(owner);
    assert.equal(alert?.kind, 'LOW_BATTERY');
    assert.equal(alert?.ruleVersion, 'sensor-maintenance-v1');
    assert.equal((alert as { animal?: { id: string } })?.animal?.id, animal.id);
    assert.equal(await prisma.deviceAlert.count({ where: { animalId: animal.id } }), 1);
    await worker.processBatch('sensor-test-worker', { batchSize: 100 });
    assert.equal(await prisma.notification.count({ where: { recipientId: owner.userId, category: 'DEVICE_ALERT' } }), 1);
    await prisma.$transaction(tx => OutboxWorkerService.enqueue(tx, {
      topic: 'DEVICE_ALERT_RAISED', dedupeKey: `legacy-alert-test:${key()}`, aggregateKind: 'device_alert',
      aggregateId: alert!.id, payload: { recipientId: owner.userId, linkKind: 'device_alert', linkId: alert!.id },
    }));
    await worker.processBatch('sensor-test-worker', { batchSize: 100 });
    assert.equal(await prisma.notification.count({ where: { recipientId: owner.userId, category: 'DEVICE_ALERT' } }), 1);
    await extensions.acknowledgeAlert(owner, alert!.id, key(), alert!.version);

    const older = new Date(Date.now() - 3_601_000);
    await prisma.deviceBinding.update({ where: { id: binding.id }, data: { boundAt: older, lastObservedAt: older } });
    const stale = await extensions.animalTelemetry(owner, animal.id) as { status: string; missingSampleRatio: number };
    assert.equal(stale.status, 'DISCONNECTED');
    assert.ok(stale.missingSampleRatio > 0.9);
    assert.equal((await extensions.farmSummary(owner, firstFarm.id)).staleBindingCount, 1);
    await api.post(telemetryPath).set(header, secrets.deviceSecret).send({ ...reading, sequenceNumber: 2, observedAt: new Date().toISOString() }).expect(200);
    assert.equal((await extensions.farmSummary(owner, firstFarm.id)).staleBindingCount, 0);
    assert.equal(await prisma.deviceAlert.count({ where: { animalId: animal.id } }), 1);

    await prisma.$transaction(async tx => {
      await tx.animal.update({ where: { id: animal.id }, data: { ownerId: buyer.userId, farmId: secondFarm.id } });
      await tx.ownershipHistory.create({ data: { animalId: animal.id, fromOwnerId: owner.userId,
        toOwnerId: buyer.userId, reason: 'Synthetic transfer verification' } });
    });
    assert.equal((await prisma.deviceBinding.findUniqueOrThrow({ where: { id: binding.id } })).status, 'UNBOUND');
    await api.get(`${devicePath}/session`).set(header, secrets.deviceSecret).expect(409);
    assert.deepEqual((await extensions.animalTelemetry(buyer, animal.id) as { items: unknown[] }).items, []);
    await assert.rejects(extensions.alertDetail(owner, alert!.id), { status: 404 });
    await assert.rejects(extensions.bindDevice(buyer, animal.id, key(), proof), { status: 403 });
    const fresh = credentials();
    await extensions.rotateSensorCredentials(admin, device.id, key(), fresh);
    await api.get(`${devicePath}/session`).set(header, secrets.deviceSecret).expect(401);
    const next = await extensions.bindDevice(buyer, animal.id, key(), { deviceId: device.id, provisioningSecret: fresh.pairingCode });
    assert.equal(next.sessionEpoch, binding.sessionEpoch + 1);
    await api.post(telemetryPath).set(header, fresh.deviceSecret).send(reading).expect(409);
    await extensions.retireSensor(admin, device.id, key());
    await api.get(`${devicePath}/session`).set(header, fresh.deviceSecret).expect(401);
    assert.equal((await prisma.deviceBinding.findUniqueOrThrow({ where: { id: next.id } })).status, 'UNBOUND');
  } finally {
    await app.close();
  }
}
