import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import type { AccountPrincipal } from '../../src/identity/accounts.js';
import type { DatabaseService } from '../../src/platform/database.js';
import { loadConfig } from '../../src/platform/config.js';
import { createLogger } from '../../src/platform/logger.js';
import { CareService } from '../../src/care/care.service.js';
import { OpsService } from '../../src/ops/ops.service.js';
import { OutboxWorkerService } from '../../src/ops/outbox.worker.js';
import { ExpoPushDelivery } from '../../src/ops/expo-push.js';

const minute = 60_000;
const key = () => randomUUID();
const token = () => `ExpoPushToken[${randomUUID()}]`;

export async function pushScenario(prisma: PrismaClient, env: NodeJS.ProcessEnv, t: TestContext) {
  const projectId = key();
  const config = loadConfig({ ...env, AUTH_MODE: 'firebase', FIREBASE_PROJECT_ID: 'palito-local-push-test', PUSH_PROVIDER: 'expo',
    EXPO_ACCESS_TOKEN: 'push-test-access-token', EXPO_PUSH_PROJECT_ID: projectId, LOG_LEVEL: 'silent' });
  const db = { prisma } as DatabaseService;
  const care = new CareService(db, config);
  const ops = new OpsService(db, config);
  const worker = new OutboxWorkerService(db, config, createLogger(config));
  async function actor(): Promise<AccountPrincipal> {
    const user = await prisma.user.create({ data: { firebaseUid: `synthetic-expo-${key()}`, displayName: 'Push verification', status: 'ACTIVE' } });
    return { userId: user.id, firebaseUid: user.firebaseUid!, status: 'ACTIVE', displayName: user.displayName,
      locale: 'bn', memberships: [], capabilities: [] };
  }
  const owner = await actor();
  const outsider = await actor();
  const preferences = { pushEnabled: true, inAppEnabled: false, smsEnabled: false, consentVersion: 'notify-v1' as const };
  const tokens = [token(), token(), token(), token(), token()] as const;
  const [invalidTicket, renewed, invalidReceipt, successful, delayed] = tokens;
  const registration = (to: string) => ({ token: to, enabled: true, spoken: false, projectId });
  await assert.rejects(care.pushDevice(owner, key(), registration(renewed)), { status: 403 });
  await ops.updatePreferences(owner, key(), 0, preferences);
  assert.throws(() => care.pushDevice(owner, key(), { ...registration(renewed), projectId: key() }), { status: 400 });
  const handles = new Map<string, string>();
  const start = new Date();
  for (const [index, to] of tokens.entries()) {
    handles.set(to, (await care.pushDevice(owner, key(), registration(to))).handle);
    await prisma.pushDevice.update({ where: { token: to }, data: { updatedAt: new Date(start.getTime() - index * 1000) } });
  }
  await care.revokeDevice(outsider, key(), handles.get(renewed)!);
  assert.equal(await prisma.pushDevice.count({ where: { userId: owner.userId } }), 5);
  const pilot = token();
  await prisma.pushDevice.create({ data: { token: pilot, userId: owner.userId, spoken: false, projectId: null } });

  const tickets = new Map(tokens.map((to, index) => [to, `ticket-${index}`]));
  const calls: string[] = [];
  let lookup = 0;
  let retry = true;
  const intercepted = t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    const headers = new Headers(options.headers);
    assert.equal(headers.get('authorization'), 'Bearer push-test-access-token');
    const body = JSON.parse(String(options.body));
    if (url.endsWith('/push/send')) {
      assert.equal(url, 'https://exp.host/--/api/v2/push/send');
      assert.notEqual(body.to, pilot);
      assert.deepEqual(body.data, { route: 'inbox' });
      assert.equal(body.tag, body.collapseId);
      assert.match(body.tag, /^[a-f0-9]{64}$/);
      const ticket = tickets.get(body.to);
      assert.ok(ticket);
      calls.push(ticket);
      if (body.to === delayed && retry) {
        retry = false;
        return new Response(null, { status: 429 });
      }
      return Response.json({ data: body.to === invalidTicket
        ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok', id: ticket } });
    }
    assert.equal(url, 'https://exp.host/--/api/v2/push/getReceipts');
    lookup++;
    if (lookup === 1) return new Response(null, { status: 503 });
    const results = Object.fromEntries(body.ids.flatMap((id: string) => {
      if (id === tickets.get(delayed)) return [];
      if (id === tickets.get(renewed) || id === tickets.get(invalidReceipt)) {
        return [[id, { status: 'error', details: { error: 'DeviceNotRegistered' } }]];
      }
      assert.equal(id, tickets.get(successful));
      return [[id, { status: 'ok' }]];
    }));
    return Response.json({ data: results });
  });

  const event = await prisma.$transaction(tx => OutboxWorkerService.enqueue(tx, {
    topic: 'REMINDER_DUE', dedupeKey: `push-scenario:${key()}`, aggregateKind: 'reminder', aggregateId: key(),
    payload: { recipientId: owner.userId },
  }));
  await worker.processBatch('push-initial', { batchSize: 100 });
  const queued = await prisma.outboxEvent.findUniqueOrThrow({ where: { id: event.id } });
  assert.equal(queued.lastErrorCode, 'PUSH_RATE_LIMIT');
  assert.equal(await prisma.notification.count({ where: { recipientId: owner.userId } }), 1);
  assert.equal(await prisma.pushDevice.count({ where: { token: invalidTicket } }), 0);
  await worker.processBatch('push-retry', { now: queued.nextAttemptAt, batchSize: 100 });
  assert.equal((await prisma.outboxEvent.findUniqueOrThrow({ where: { id: event.id } })).status, 'COMPLETED');
  assert.equal(await prisma.notification.count({ where: { recipientId: owner.userId } }), 1);
  assert.equal(calls.length, 6);
  assert.equal(calls.filter(result => result === tickets.get(delayed)).length, 2);

  const stored = await prisma.pushTicket.findMany({ where: { eventId: event.id } });
  assert.equal(stored.filter(row => row.receiptStatus === 'PENDING').length, 4);
  assert.equal(stored.filter(row => row.receiptStatus === 'REJECTED' && row.ticket === null).length, 1);
  assert.ok(!JSON.stringify(stored).includes(renewed));
  const before = await prisma.pushDevice.findUniqueOrThrow({ where: { token: renewed } });
  await care.pushDevice(owner, key(), { ...registration(renewed), previousHandle: handles.get(renewed) });
  assert.notEqual((await prisma.pushDevice.findUniqueOrThrow({ where: { token: renewed } })).registrationId, before.registrationId);

  const firstDue = Math.max(...stored.map(row => row.nextReceiptAt?.getTime() ?? 0));
  const service = new ExpoPushDelivery(db, config);
  const countBefore = intercepted.mock.callCount();
  assert.equal(await service.reconcile(new Date(start.getTime() + minute)), 0);
  assert.equal(intercepted.mock.callCount(), countBefore);
  await assert.rejects(service.reconcile(new Date(firstDue)), { message: 'PUSH_UNAVAILABLE' });
  assert.equal(await service.reconcile(new Date(firstDue + minute)), 0);
  const polled = await Promise.all([
    service.reconcile(new Date(firstDue + 15 * minute)),
    new ExpoPushDelivery(db, config).reconcile(new Date(firstDue + 15 * minute)),
  ]);
  assert.equal(polled[0]! + polled[1]!, 4);
  assert.equal(lookup, 2);
  assert.equal(await prisma.pushDevice.count({ where: { token: invalidReceipt } }), 0);
  assert.equal(await prisma.pushDevice.count({ where: { token: renewed } }), 1);
  assert.equal(await prisma.pushTicket.count({ where: { eventId: event.id, receiptStatus: 'HANDED_OFF' } }), 1);
  assert.equal(await prisma.pushTicket.count({ where: { eventId: event.id, receiptStatus: 'REJECTED' } }), 3);
  await service.reconcile(new Date(firstDue + 25 * 60 * minute));
  assert.equal(lookup, 2);
  assert.equal(await prisma.pushTicket.count({ where: { eventId: event.id, receiptStatus: 'EXPIRED' } }), 1);

  const rotated = token();
  await care.pushDevice(owner, key(), { ...registration(rotated), previousHandle: handles.get(renewed) });
  assert.equal(await prisma.pushDevice.count({ where: { token: renewed } }), 0);
  assert.equal(await prisma.pushDevice.count({ where: { token: rotated } }), 1);
  await ops.updatePreferences(owner, key(), 1, { ...preferences, pushEnabled: false });
  assert.equal(await prisma.pushDevice.count({ where: { userId: owner.userId } }), 0);
  await assert.rejects(care.pushDevice(owner, key(), registration(rotated)), { status: 403 });
}
