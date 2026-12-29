import assert from 'node:assert/strict';
import test from 'node:test';
import { workspaceLinks } from '@palito/shared/workspace-navigation';
import {
  classifyActionPresentation,
  classifyCardPresentation,
  formatLiveRoleLabel,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';

test('live workspace links gate care, finance, operations, and inbox strictly by server profile and feature flags', () => {
  const farmerLinks = workspaceLinks({
    userId: 'u-farmer',
    displayName: 'Farmer',
    locale: 'bn',
    memberships: [],
    features: {
      calves: true,
      vaccines: true,
      alerts: true,
      partnerships: false,
      voice: true,
      financeSandbox: false,
    },
  });
  assert.deepEqual(
    farmerLinks.map((l) => l.area),
    ['care', 'inbox'],
  );

  const bankLinks = workspaceLinks({
    userId: 'u-bank',
    displayName: 'Bank Officer',
    locale: 'en',
    memberships: [{ role: 'BANK_STAFF', organizationId: 'org-1' }],
    features: {
      calves: false,
      vaccines: false,
      alerts: false,
      partnerships: false,
      voice: false,
      financeSandbox: true,
    },
  });
  assert.deepEqual(
    bankLinks.map((l) => l.area),
    ['finance', 'inbox'],
  );
  assert.equal(bankLinks[0]?.label, 'Financial services');

  const adminLinks = workspaceLinks({
    userId: 'u-admin',
    displayName: 'Admin',
    locale: 'en',
    memberships: [{ role: 'ADMIN', organizationId: 'org-platform' }],
    features: {
      calves: false,
      vaccines: false,
      alerts: false,
      partnerships: false,
      voice: false,
      financeSandbox: false,
    },
  });
  assert.deepEqual(
    adminLinks.map((l) => l.area),
    ['operations', 'inbox'],
  );
});

test('role resolver maps live memberships to canonical bilingual role metadata', () => {
  const farmer = resolveLiveRoleMeta({ memberships: [] });
  assert.equal(farmer.key, 'farmer');
  assert.equal(formatLiveRoleLabel(farmer, 'en'), 'Farmer');

  const vet = resolveLiveRoleMeta({ memberships: [{ role: 'VET' }] });
  assert.equal(vet.key, 'vet');
  assert.equal(vet.icon, 'stethoscope');

  const bank = resolveLiveRoleMeta({ memberships: [{ role: 'BANK_STAFF' }] });
  assert.equal(bank.key, 'bank');

  const insurer = resolveLiveRoleMeta({ memberships: [{ role: 'INSURER_STAFF' }] });
  assert.equal(insurer.key, 'insurer');

  const admin = resolveLiveRoleMeta({ memberships: [{ role: 'ADMIN' }] });
  assert.equal(admin.key, 'admin');
});

test('card and action presentation classifiers assign icons, status badges, and respect privateLines', () => {
  const loanCard = classifyCardPresentation({
    id: 'loan-1',
    title: 'Loan #a1b2c3d4 · APPROVED_AWAITING_PREMIUM',
    lines: ['Principal: BDT 50,000'],
  });
  assert.equal(loanCard.icon, 'landmark');
  assert.deepEqual(loanCard.statusBadge, {
    label: 'Awaiting Premium',
    tone: 'warning',
  });

  // Private support message body must never leak into status badge classification
  const supportCard = classifyCardPresentation({
    id: 'sup-1',
    title: 'Support request · 12345678',
    lines: ['15 Dec 2026', 'My loan shows CRITICAL or REJECTED in my notes'],
    privateLines: true,
  });
  assert.equal(supportCard.icon, 'help-circle');
  assert.equal(supportCard.statusBadge, null);

  const urgentAction = classifyActionPresentation({
    label: 'জরুরি ভিজিট · Urgent visit',
    urgent: true,
  });
  assert.equal(urgentAction.variant, 'primary');
  assert.equal(urgentAction.icon, 'alert');

  const destructiveAction = classifyActionPresentation({
    label: 'Revoke membership',
  });
  assert.equal(destructiveAction.variant, 'danger');
});
