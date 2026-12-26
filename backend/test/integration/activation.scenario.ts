import assert from 'node:assert/strict';
import type { Client } from 'pg';
import request from 'supertest';
import type { PrismaClient } from '../../src/generated/prisma/client.js';
import { fingerprint } from '../../src/identity/sessions.js';

export interface BrowserActivation {
  phone: string;
  activationCode: string;
}

interface ActivationContext {
  server: Parameters<typeof request>[0];
  prisma: PrismaClient;
  migrator: Client;
  requester: string;
  noMfa: string;
  reviewer: string;
  phoneSignIn: (phone: string) => Promise<{ idToken: string; localId: string }>;
}

export async function activationScenario({
  server, prisma, migrator, requester, noMfa, reviewer, phoneSignIn,
}: ActivationContext): Promise<BrowserActivation> {
  const staffPath = '/api/v1/staff/farmer-activations';
  const provisionPath = '/api/v1/staff/unlinked-farmers';
  const redeemPath = '/api/v1/onboarding/activate';
  const staff = (path: string, token = requester) => request(server).post(path).set('Authorization', 'Bearer ' + token);
  const bearer = (path: string, token: string) => request(server).get(path).set('Authorization', 'Bearer ' + token);
  const claim = (idToken: string, activationCode: string) => request(server).post(redeemPath).send({ idToken, activationCode });

  const phone = '+8801700000121';
  const holder = await phoneSignIn(phone);
  const mismatched = await phoneSignIn('+8801700000122');
  const user = { displayName: 'Preserved farmer profile', phone, locale: 'bn' };
  await request(server).post(provisionPath).send(user).expect(401);
  await staff(provisionPath, noMfa).send(user).expect(403);
  await staff(provisionPath, holder.idToken).send(user).expect(403);
  const pending = (await staff(provisionPath).send(user).expect(201)).body;
  assert.equal(pending.status, 'PENDING');
  const pendingList = await bearer(provisionPath, requester).expect(200);
  assert.deepEqual(pendingList.body.find((account: {id: string}) => account.id === pending.id),
    { id: pending.id, displayName: user.displayName, phoneEnding: '0121' });
  await bearer(provisionPath, holder.idToken).expect(403);
  await staff(provisionPath).send(user).expect(409);

  const farm = await prisma.farm.create({
    data: { ownerId: pending.id, name: 'Pre-existing farm', district: 'Dhaka', address: 'Synthetic test address', areaAcres: '1.50' },
  });
  await staff('/api/v1/staff/users/' + pending.id + '/status').send({ status: 'ACTIVE' }).expect(403);
  await bearer('/api/v1/me', holder.idToken).expect(403);
  await request(server).post('/api/v1/onboarding').send({ idToken: holder.idToken, displayName: 'Separate signup', locale: 'bn' }).expect(409);

  const filed = (await staff(staffPath).send({ userId: pending.id, caseReference: 'CASE-001' }).expect(201)).body;
  await staff(staffPath).send({ userId: pending.id, caseReference: 'DUPLICATE' }).expect(409);
  const approvalPath = staffPath + '/' + filed.id + '/approve';
  await staff(approvalPath).expect(403);
  await staff(approvalPath, noMfa).expect(403);
  const issued = (await staff(approvalPath, reviewer).expect(201)).body;
  assert.match(issued.activationCode, /^[a-f0-9]{64}$/);
  await staff(approvalPath, reviewer).expect(409);

  const stored = await prisma.farmerActivation.findUniqueOrThrow({ where: { id: filed.id } });
  assert.equal(stored.codeHash, fingerprint(issued.activationCode));
  const reviews = await bearer(staffPath, reviewer).expect(200);
  const row = reviews.body.find((entry: {id: string}) => entry.id === filed.id);
  assert.equal(row.phoneEnding, '0121');
  assert.equal(row.status, 'APPROVED');
  assert.ok(!JSON.stringify(row).includes(phone));
  assert.ok(!JSON.stringify(row).includes(issued.activationCode));
  assert.ok(!JSON.stringify(row).includes(stored.codeHash!));

  await claim('invalid-token', issued.activationCode).expect(401);
  await claim(noMfa, issued.activationCode).expect(403);
  await claim(mismatched.idToken, issued.activationCode).expect(403);
  await bearer('/api/v1/farms', mismatched.idToken).expect(403);

  const race = await Promise.all([claim(holder.idToken, issued.activationCode), claim(holder.idToken, issued.activationCode)]);
  assert.deepEqual(race.map(response => response.status).sort(), [201, 403]);
  assert.equal(race.find(response => response.status === 201)?.body.id, pending.id);
  await claim(holder.idToken, issued.activationCode).expect(403);
  const linked = await bearer('/api/v1/me', holder.idToken).expect(200);
  assert.equal(linked.body.userId, pending.id);
  assert.equal(linked.body.displayName, user.displayName);
  assert.deepEqual(linked.body.memberships, []);
  const owned = await bearer('/api/v1/farms', holder.idToken).expect(200);
  assert.ok(owned.body.items.some((item: {id: string}) => item.id === farm.id));
  await assert.rejects(prisma.user.update({ where: { id: pending.id }, data: { firebaseUid: null, status: 'PENDING' } }));
  await staff(staffPath).send({ userId: pending.id, caseReference: 'ALREADY-LINKED' }).expect(403);
  const audits = await prisma.identityAudit.findMany({ where: { subjectId: pending.id }, select: { action: true } });
  assert.deepEqual(new Set(audits.map(event => event.action)), new Set([
    'UNLINKED_FARMER_CREATED', 'FARMER_ACTIVATION_REQUESTED', 'FARMER_ACTIVATION_APPROVED', 'FARMER_ACCOUNT_ACTIVATED',
  ]));

  const secondPhone = '+8801700000123';
  const second = (await staff(provisionPath).send({ ...user, phone: secondPhone }).expect(201)).body;
  const secondProof = await phoneSignIn(secondPhone);
  async function approve(target: string, caseReference: string) {
    const item = (await staff(staffPath).send({ userId: target, caseReference }).expect(201)).body;
    return (await staff(staffPath + '/' + item.id + '/approve', reviewer).expect(201)).body as { id: string; activationCode: string };
  }
  const expired = await approve(second.id, 'CASE-EXPIRED');
  await migrator.query(
    "UPDATE palito.farmer_activations SET created_at=now()-interval '3 days', approved_at=now()-interval '2 days', expires_at=now()-interval '1 day' WHERE id=$1",
    [expired.id],
  );
  await claim(secondProof.idToken, expired.activationCode).expect(403);
  const cancelled = await approve(second.id, 'CASE-CANCELLED');
  await staff(staffPath + '/' + cancelled.id + '/cancel').expect(201);
  await claim(secondProof.idToken, cancelled.activationCode).expect(403);

  const suspendedReviewer = await approve(second.id, 'CASE-REVIEWER-REVOKED');
  const reviewerProfile = await bearer('/api/v1/me', reviewer).expect(200);
  const reviewerMembership = reviewerProfile.body.memberships.find((member: {role: string}) => member.role === 'ADMIN');
  assert.ok(reviewerMembership);
  await prisma.membership.update({ where: { id: reviewerMembership.id }, data: { status: 'SUSPENDED' } });
  try {
    await claim(secondProof.idToken, suspendedReviewer.activationCode).expect(403);
  } finally {
    await prisma.membership.update({ where: { id: reviewerMembership.id }, data: { status: 'ACTIVE' } });
  }
  await staff(staffPath + '/' + suspendedReviewer.id + '/cancel').expect(201);

  const browserPhone = '+8801700000124';
  const browserAccount = (await staff(provisionPath).send({
    displayName: 'Browser activation farmer', phone: browserPhone, locale: 'bn',
  }).expect(201)).body;
  const browserCode = await approve(browserAccount.id, 'CASE-BROWSER');
  return { phone: browserPhone, activationCode: browserCode.activationCode };
}
