import assert from 'node:assert/strict';
import test from 'node:test';
import {
  resolveDefaultWorkspaceHref,
  workspaceLinks,
} from '@palito/shared/workspace-navigation';
import {
  classifyActionPresentation,
  classifyCardPresentation,
  formatLiveRoleLabel,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';
import {
  bdtToMinorPoisha,
  formatLocaleBdt,
  localizeText,
  minorPoishaToBdt,
} from '@palito/shared/i18n';
import {
  ACTIVE_BENGALI_FONT,
  ACTIVE_ENGLISH_FONT,
  BENGALI_FONT_PRESETS,
  ENGLISH_FONT_PRESETS,
  resolveWebFontVariables,
} from '@palito/shared/typography';
import { PALITO_COLORS } from '@palito/shared/colors';

test('live workspace links gate care, finance, operations, and inbox strictly by server profile and role', () => {
  const farmerLinks = workspaceLinks({
    userId: 'u-farmer',
    displayName: 'Farmer',
    locale: 'bn',
    memberships: [],
    features: {
      calves: true,
      vaccines: true,
      alerts: true,
      voice: true,
      financeSandbox: false,
    },
  });
  assert.deepEqual(
    farmerLinks.map((l) => l.area),
    ['care', 'inbox'],
  );
  assert.equal(farmerLinks[0]?.label, 'খামার ও পশু সেবা');
  assert.doesNotMatch(farmerLinks[0]!.label, /[A-Za-z]/);

  const vetLinks = workspaceLinks({
    userId: 'u-vet',
    displayName: 'Vet',
    locale: 'en',
    memberships: [{ role: 'VET', organizationId: 'clinic-1' }],
    features: { financeSandbox: true },
  });
  assert.equal(vetLinks[0]?.label, 'Clinical Desk');
  assert.equal(vetLinks[1]?.label, 'Claim Reviews');

  const bankLinks = workspaceLinks({
    userId: 'u-bank',
    displayName: 'Bank Officer',
    locale: 'en',
    memberships: [{ role: 'BANK_STAFF', organizationId: 'org-1' }],
    features: {
      calves: false,
      vaccines: false,
      alerts: false,
      voice: false,
      financeSandbox: true,
    },
  });
  assert.deepEqual(
    bankLinks.map((l) => l.area),
    ['finance', 'inbox'],
  );
  assert.equal(bankLinks[0]?.label, 'Credit & Underwriting');

  const insurerLinks = workspaceLinks({
    userId: 'u-insurer',
    displayName: 'Insurer Officer',
    locale: 'bn',
    memberships: [{ role: 'INSURER_STAFF', organizationId: 'org-ins' }],
    features: { financeSandbox: true },
  });
  assert.equal(insurerLinks[0]?.label, 'বীমা ও দাবি ডেস্ক');
  assert.doesNotMatch(insurerLinks[0]!.label, /[A-Za-z]/);

  const adminLinks = workspaceLinks({
    userId: 'u-admin',
    displayName: 'Admin',
    locale: 'en',
    memberships: [{ role: 'ADMIN', organizationId: 'org-platform' }],
    features: {
      calves: false,
      vaccines: false,
      alerts: false,
      voice: false,
      financeSandbox: false,
    },
  });
  assert.deepEqual(
    adminLinks.map((l) => l.area),
    ['operations', 'inbox'],
  );
  assert.equal(adminLinks[0]?.label, 'Operations Console');
});

test('default workspace route sends every stakeholder directly to their primary dashboard', () => {
  assert.equal(
    resolveDefaultWorkspaceHref({ userId: '1', displayName: 'F', locale: 'bn', memberships: [] }),
    '/care',
  );
  assert.equal(
    resolveDefaultWorkspaceHref({
      userId: '2',
      displayName: 'V',
      locale: 'bn',
      memberships: [{ role: 'VET' }],
    }),
    '/care',
  );
  assert.equal(
    resolveDefaultWorkspaceHref({
      userId: '3',
      displayName: 'B',
      locale: 'en',
      memberships: [{ role: 'BANK_STAFF' }],
      features: { financeSandbox: true },
    }),
    '/finance',
  );
  assert.equal(
    resolveDefaultWorkspaceHref({
      userId: '4',
      displayName: 'B2',
      locale: 'en',
      memberships: [{ role: 'BANK_STAFF' }],
      features: { financeSandbox: false },
    }),
    '/inbox',
  );
  assert.equal(
    resolveDefaultWorkspaceHref({
      userId: '5',
      displayName: 'A',
      locale: 'bn',
      memberships: [{ role: 'ADMIN' }],
    }),
    '/operations',
  );
});

test('role resolver and i18n enforce strict single-language Bangla or English output', () => {
  const farmer = resolveLiveRoleMeta({ memberships: [] });
  assert.equal(farmer.key, 'farmer');
  assert.equal(formatLiveRoleLabel(farmer, 'en'), 'Farmer');
  assert.equal(formatLiveRoleLabel(farmer, 'bn'), 'খামারি');
  assert.doesNotMatch(formatLiveRoleLabel(farmer, 'bn'), /[A-Za-z]/);

  assert.equal(localizeText('খামারি ড্যাশবোর্ড · Farmer dashboard', 'bn'), 'খামারি ড্যাশবোর্ড');
  assert.equal(localizeText('খামারি ড্যাশবোর্ড · Farmer dashboard', 'en'), 'Farmer dashboard');
  assert.equal(localizeText('Edit farm', 'bn'), 'খামার সম্পাদনা');
  assert.equal(localizeText('2 acres', 'bn'), '২ একর');
  assert.equal(localizeText('Shapla · LOCAL-1', 'bn'), 'Shapla · LOCAL-1');
  assert.equal(localizeText('রোগের সতর্কতা · Savar, Dhaka', 'bn'), 'রোগের সতর্কতা · Savar, Dhaka');
  assert.equal(localizeText('খামার সম্পাদনা · Edit farm · Shapla Farm', 'bn'), 'খামার সম্পাদনা · Shapla Farm');

  assert.equal(bdtToMinorPoisha('৫০০.৫০'), '50050');
  assert.equal(bdtToMinorPoisha('50000'), '5000000');
  assert.equal(minorPoishaToBdt('50050'), '500.50');
  assert.equal(minorPoishaToBdt('5000000'), '50000');
  assert.equal(formatLocaleBdt('50050', 'bn'), '৳৫০০.৫০');
  assert.equal(formatLocaleBdt('50050', 'en'), 'BDT 500.50');
});

test('card and action presentation classifiers assign icons, localized badges, and respect privateLines', () => {
  const loanCard = classifyCardPresentation(
    {
      id: 'loan-1',
      title: 'Loan #a1b2c3d4 · APPROVED_AWAITING_PREMIUM',
      lines: ['Principal: BDT 50,000'],
    },
    'en',
  );
  assert.equal(loanCard.icon, 'landmark');
  assert.deepEqual(loanCard.statusBadge, {
    label: 'Awaiting Premium',
    tone: 'warning',
  });

  const loanCardBn = classifyCardPresentation(
    {
      id: 'loan-1',
      title: 'Loan #a1b2c3d4 · ACTIVE',
      lines: ['Principal: BDT 50,000'],
    },
    'bn',
  );
  assert.equal(loanCardBn.statusBadge?.label, 'সক্রিয়');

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

test('localizeText strips Appointment leaks and polishes realistic finance & passport labels', () => {
  assert.equal(
    localizeText('ভিজিট · Appointment · Shapla · DH-2401', 'bn'),
    'ভিজিট · Shapla · DH-2401',
  );
  assert.equal(
    localizeText('ভিজিট · Appointment · Shapla · DH-2401', 'en'),
    'Appointment · Shapla · DH-2401',
  );
  assert.equal(
    localizeText('স্যান্ডবক্স ঋণ ও লেজার · Lending & ledger sandbox', 'bn'),
    'কৃষি ঋণ ও ওয়ালেট',
  );
  assert.equal(
    localizeText('স্যান্ডবক্স ঋণ ও লেজার · Lending & ledger sandbox', 'en'),
    'Agri-Credit & Wallet',
  );
  assert.equal(
    localizeText('স্যান্ডবক্স পেমেন্ট সম্পন্ন করুন · Complete sandbox payment', 'en'),
    'Confirm Payment',
  );
  assert.equal(
    localizeText('Estimated value: BDT 125,000.00', 'bn'),
    'আনুমানিক বাজারমূল্য: ৳১২৫,০০০.০০',
  );
});

test('developer typography registry resolves Bengali and English font presets cleanly', () => {
  assert.ok(BENGALI_FONT_PRESETS[ACTIVE_BENGALI_FONT]);
  assert.ok(ENGLISH_FONT_PRESETS[ACTIVE_ENGLISH_FONT]);
  assert.ok(BENGALI_FONT_PRESETS['noto-serif-bengali']);
  assert.ok(BENGALI_FONT_PRESETS['shadhinota']);
  assert.ok(ENGLISH_FONT_PRESETS['times-new-roman']);

  const serifPair = resolveWebFontVariables('noto-serif-bengali', 'times-new-roman');
  assert.equal(serifPair.bnCssValue, 'var(--font-noto-serif-bengali)');
  assert.match(serifPair.enCssValue, /Times New Roman/);
  assert.equal(serifPair.fallback, 'Georgia, serif');

  const shadhinotaPair = resolveWebFontVariables('shadhinota', 'lora');
  assert.match(shadhinotaPair.bnCssValue, /Shadhinota/);
  assert.equal(shadhinotaPair.enCssValue, 'var(--font-lora)');
});

test('user-facing localizeText removes sandbox, maker/checker, debt-first, and internal technical jargon', () => {
  for (const [raw, locale] of [
    ['Bounded AI triage (advisory only, sandbox)', 'en'],
    ['Bounded AI triage (advisory only, sandbox)', 'bn'],
    ['Verified veterinary pharmacy (sandbox)', 'en'],
    ['Sandbox payment simulator', 'en'],
    ['Sandbox wallet balance', 'en'],
    ['Approve valuation (maker/checker)', 'en'],
    ['Settle claim (debt-first ledger)', 'en'],
    ['Settle claim (debt-first ledger)', 'bn'],
    ['Farmer estimate (non-authoritative): BDT 50000.00', 'en'],
    ['I agree to the displayed coverage, premium and duration under ins-sandbox-v1. I authorize the insurer to review the application and any attached evidence.', 'en'],
  ] as const) {
    const out = localizeText(raw, locale);
    assert.doesNotMatch(out, /sandbox|maker\/checker|debt-first|ins-sandbox-v1|non-authoritative|স্যান্ডবক্স|ঋণ-প্রথম/i);
  }
});

test('Palito Deep Riverine Pine-Teal color system passes WCAG AA/AAA contrast across primary, neutral, and status pairs', () => {
  const lum = (hex: string) => {
    const parts = hex
      .slice(1)
      .match(/../g)!
      .map((x) => parseInt(x, 16) / 255)
      .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * parts[0]! + 0.7152 * parts[1]! + 0.0722 * parts[2]!;
  };
  const ratio = (a: string, b: string) => {
    const l1 = lum(a);
    const l2 = lum(b);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  };

  assert.notEqual(PALITO_COLORS.brand.toUpperCase(), '#15803D');
  assert.ok(ratio(PALITO_COLORS.brand, PALITO_COLORS.surface) >= 7.0);
  assert.ok(ratio(PALITO_COLORS.brandDark, PALITO_COLORS.surface) >= 7.0);
  assert.ok(ratio(PALITO_COLORS.brandDeep, PALITO_COLORS.brandPale) >= 7.0);
  assert.ok(ratio(PALITO_COLORS.text, PALITO_COLORS.surface) >= 12.0);
  assert.ok(ratio(PALITO_COLORS.muted, PALITO_COLORS.background) >= 4.5);
  assert.ok(ratio(PALITO_COLORS.danger, PALITO_COLORS.dangerPale) >= 4.5);
  assert.ok(ratio(PALITO_COLORS.warning, PALITO_COLORS.warningPale) >= 4.5);
  assert.ok(ratio(PALITO_COLORS.info, PALITO_COLORS.infoPale) >= 7.0);
});
