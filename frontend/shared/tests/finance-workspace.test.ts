import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { CareFailure, type CareRequest, type CareTransport } from "../src/care.ts";
import {
  FinanceWorkspace,
  financeInitialView,
  formatMinorBdt,
  type FinanceView,
} from "../src/finance-workspace.ts";

const farmerProfile = {
  userId: "farmer-1",
  displayName: "Rahim Farmer",
  features: { financeSandbox: true },
  memberships: [] as { role: string }[],
};

function createFixture() {
  let profile = { ...farmerProfile };
  let failWrites = false;
  const calls: { path: string; method?: string; key?: string; version?: number; body?: unknown }[] = [];
  let latestView: FinanceView = financeInitialView();

  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    calls.push({
      path,
      method: request?.method,
      key: request?.key,
      version: request?.version,
      body: request?.body,
    });
    if (path === "/me") return profile as T;
    if (path.startsWith("/sync/revisions")) return { userId: profile.userId, access: "owner", revision: "1" } as T;
    if (path === "/me/wallet") {
      return {
        accountCode: `USER_WALLET:${profile.userId}`,
        balanceMinor: "3500000",
        currency: "BDT",
        sandboxMode: true,
        withdrawable: false,
        disclosure:
          "Sandbox ledger preview only — no real-money transfer or withdrawal is enabled.",
        entries: [],
        paymentIntents: [],
      } as T;
    }
    if (path.startsWith("/animals?")) {
      return {
        items: [
          {
            id: "00000000-0000-4000-8000-000000000301",
            name: "Goru-1",
            tag: "TAG-301",
            status: "ACTIVE",
          },
        ],
        nextCursor: null,
      } as T;
    }
    if (path.endsWith("/collateral-eligibility")) {
      return {
        animalId: "00000000-0000-4000-8000-000000000301",
        animalStatus: "ACTIVE",
        farmerEstimatedValueMinor: "12000000",
        eligible: true,
        reason: "Eligible",
        hasLiveCollateralReservation: false,
        latestApprovedValuation: {
          id: "00000000-0000-4000-8000-000000000401",
          version: 2,
          organizationId: "bank-org-1",
          assessedValueMinor: "10000000",
          approvedValueMinor: "10000000",
          maxLoanCap70Minor: "7000000",
          currency: "BDT",
          expiresAt: "2030-01-01T00:00:00.000Z",
        },
      } as T;
    }
    if (request?.method && failWrites) {
      throw new Error("Transient sandbox timeout");
    }
    if (path === "/loans/quotes" && request?.method === "POST") {
      return {
        id: "00000000-0000-4000-8000-000000000501",
        animalId: "00000000-0000-4000-8000-000000000301",
        valuationId: "00000000-0000-4000-8000-000000000401",
        approvedValueMinor: "10000000",
        maxPrincipalMinor: "7000000",
        requestedPrincipalMinor: "3500000",
        totalRepayableMinor: "3500000",
        termMonths: 3,
        termVersion: "sandbox-v1",
        status: "QUOTED",
        expiresAt: "2030-01-01T00:00:00.000Z",
      } as T;
    }
    if (path === "/loans" && request?.method === "POST") {
      return { id: "loan-new", version: 1, status: "SUBMITTED" } as T;
    }
    return { items: [], nextCursor: null } as T;
  };

  let seq = 0;
  const workspace = new FinanceWorkspace(
    transport,
    () => `finance-cmd-${++seq}`,
    (v) => {
      latestView = v;
    },
  );

  return {
    workspace,
    calls,
    get view() {
      return latestView;
    },
    setFailWrites(value: boolean) {
      failWrites = value;
    },
    switchIdentity(userId: string) {
      profile = { ...farmerProfile, userId };
    },
  };
}

test("formatMinorBdt formats exact integer minor units without floating rounding errors", () => {
  assert.equal(formatMinorBdt("0"), "BDT 0.00 (0 poisha)");
  assert.equal(formatMinorBdt("3500005"), "BDT 35000.05 (3500005 poisha)");
  assert.equal(formatMinorBdt("10000000"), "BDT 100000.00 (10000000 poisha)");
});

test("FinanceWorkspace shows non-withdrawable sandbox disclosure, quotes & submits loans, and reuses idempotency key on retry", async () => {
  const fx = createFixture();
  assert.equal(financeInitialView().disclosure, "");

  await fx.workspace.act(() => fx.workspace.home());
  assert.match(fx.view.disclosure, /sandbox|no real-money/i);
  assert.equal(fx.view.profile?.userId, "farmer-1");
  assert.ok(fx.view.cards.some((c) => c.lines.some((l) => l.includes("Withdrawable: No"))));

  fx.view.actions.find((a) => a.label.includes("Check collateral & quote"))!.run();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));

  const animalCard = fx.view.cards.find((c) => c.id === "00000000-0000-4000-8000-000000000301");
  assert.ok(animalCard);
  animalCard.actions.find((a) => a.label === "Request loan quote")!.run();
  await new Promise((r) => setImmediate(r));
  assert.ok(fx.view.form);

  const formValues = {
    requestedPrincipalMinor: "3500000",
    termMonths: "3",
    purpose: "Cattle feed",
    confirm: "true",
  };
  const dismissed = fx.view.form.id;
  fx.workspace.disconnect();
  const before = fx.calls.length;
  await fx.workspace.submit(formValues, dismissed);
  assert.equal(fx.calls.length, before);
  assert.equal(fx.view.paused, true);
  await fx.workspace.sync(true);
  assert.equal(fx.view.paused, false);
  assert.equal(fx.view.form?.id, dismissed);
  fx.workspace.dismiss();
  animalCard.actions.find((a) => a.label === "Request loan quote")!.run();
  await new Promise((r) => setImmediate(r));
  assert.notEqual(fx.view.form?.id, dismissed);
  await fx.workspace.submit(formValues, dismissed);
  assert.equal(fx.calls.filter(call => call.method === "POST").length, 0);

  fx.setFailWrites(true);
  await fx.workspace.submit(formValues);
  assert.match(fx.view.notice, /Transient sandbox timeout/);

  fx.setFailWrites(false);
  await fx.workspace.submit(formValues);
  assert.match(fx.view.form!.title, /Review loan · Goru-1/);
  assert.ok(!fx.calls.some(c => c.path === "/loans" && c.method === "POST"));
  await fx.workspace.submit({ purpose: "Cattle feed", confirm: "false" });
  assert.ok(!fx.calls.some(c => c.path === "/loans" && c.method === "POST"));
  fx.setFailWrites(true);
  await fx.workspace.submit(formValues);
  fx.setFailWrites(false);
  await fx.workspace.submit(formValues);
  assert.equal(fx.view.form, null);

  const quotePosts = fx.calls.filter((c) => c.path === "/loans/quotes" && c.method === "POST");
  assert.equal(quotePosts.length, 2);
  assert.equal(quotePosts[0]!.key, quotePosts[1]!.key);
  const applications = fx.calls.filter(c => c.path === "/loans" && c.method === "POST");
  assert.equal(applications.length, 2);
  assert.equal(applications[0]!.key, applications[1]!.key);
});

test("FinanceWorkspace clears state on identity change and never imports DemoState", async () => {
  const fx = createFixture();
  await fx.workspace.act(() => fx.workspace.home());
  assert.equal(fx.view.profile?.userId, "farmer-1");

  fx.switchIdentity("farmer-2");
  await fx.workspace.act(() => fx.workspace.home());
  assert.equal(fx.view.profile, null);
  assert.equal(fx.view.cards.length, 0);

  // Also ensure 503 sandbox disabled surfaces clearly
  assert.match(new CareFailure(503).message, /not enabled/);

  // Static check: finance-workspace never imports DemoState or demo fixtures
  const source = readFileSync(
    new URL("../src/finance-workspace.ts", import.meta.url),
    "utf8",
  );
  assert.doesNotMatch(source, /from\s+["']\.\/(?:types|repository|state)/);
  assert.ok(!source.includes("./repository"));
});

test("FinanceWorkspace supports M7 insurance policy application, premium payment, and death claim submission", async () => {
  const calls: { path: string; method?: string; body?: unknown }[] = [];
  let policyStatus = "APPROVED_AWAITING_PREMIUM";

  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    calls.push({ path, method: request?.method, body: request?.body });
    if (path === "/me") return farmerProfile as T;
    if (path.startsWith("/animals?")) return { items: [
      { id: "00000000-0000-4000-8000-000000000301", name: "Pori", tag: "TAG-301", species: "cattle", status: "ACTIVE" },
      { id: "retired", name: "Maya", tag: "TAG-302", species: "cattle", status: "ARCHIVED" },
    ], nextCursor: null } as T;
    if (path === "/insurers?limit=100") return { items: [], nextCursor: "next" } as T;
    if (path === "/insurers?limit=100&cursor=next") return { items: [
      { id: "insurer-1", name: "Available insurer" },
    ], nextCursor: null } as T;
    if (path === "/animals/00000000-0000-4000-8000-000000000301/files?limit=100") return { items: [
      { id: "00000000-0000-4000-8000-000000000901", purpose: "clinical-evidence", createdAt: "2026-11-16T08:00:00.000Z" },
    ], nextCursor: null } as T;
    if (path.startsWith("/policies?")) {
      return {
        items: [
          {
            id: "00000000-0000-4000-8000-000000000701",
            animalId: "00000000-0000-4000-8000-000000000301",
            farmerId: "farmer-1",
            insurerOrganizationId: "00000000-0000-4000-8000-000000000801",
            evidenceFileId: null,
            renewedFromPolicyId: null,
            policyVersion: 1,
            termVersion: "ins-sandbox-v1",
            consentVersion: "ins-sandbox-v1",
            coverageMinor: "8000000",
            premiumMinor: "200000",
            termMonths: 6,
            waitingDays: 0,
            currency: "BDT",
            status: policyStatus,
            decisionNote: "Approved awaiting premium",
            startsAt: policyStatus === "ACTIVE" ? "2026-11-15T00:00:00.000Z" : null,
            endsAt: policyStatus === "ACTIVE" ? "2027-05-15T00:00:00.000Z" : null,
            version: 2,
            createdAt: "2026-11-15T00:00:00.000Z",
          },
        ],
        nextCursor: null,
      } as T;
    }
    if (path.startsWith("/claims?")) {
      return { items: [], nextCursor: null } as T;
    }
    if (path.endsWith("/premium-intents") && request?.method === "POST") {
      policyStatus = "ACTIVE";
      return { paymentIntent: { id: "pi-prem", status: "CONFIRMED" } } as T;
    }
    if (path === "/claims" && request?.method === "POST") {
      return { id: "claim-1", status: "SUBMITTED" } as T;
    }
    return { items: [], nextCursor: null } as T;
  };

  let seq = 0;
  const workspace = new FinanceWorkspace(
    transport,
    () => `ins-cmd-${++seq}`,
    () => {},
  );

  await workspace.act(() => workspace.insuranceHome());
  assert.match(workspace.view.title, /Insurance & claim settlement sandbox/);
  workspace.view.actions.find(a => a.label.includes("Apply for policy"))!.run();
  await new Promise(r => setImmediate(r));
  assert.equal(workspace.view.cards[1]!.actions.length, 0);
  workspace.view.cards[0]!.actions[0]!.run();
  await new Promise(r => setImmediate(r));
  const application = workspace.view.form!;
  assert.match(application.title, /Pori · TAG-301/);
  assert.ok(!application.fields.some(field => field.label.includes("UUID")));
  assert.equal(application.fields.find(field => field.key === "consent")?.value, "false");
  const policy = { insurerOrganizationId: "insurer-1", coverageMinor: "8000000", premiumMinor: "200000", termMonths: "6" };
  await workspace.submit({ ...policy, consent: "false" });
  await workspace.submit({ ...policy, consent: "true", insurerOrganizationId: "unknown" });
  assert.ok(!calls.some(c => c.method === "POST"));
  await workspace.submit({ ...policy, consent: "true" });
  assert.deepEqual(calls.find(c => c.path === "/policies" && c.method === "POST")?.body, {
    ...policy, animalId: "00000000-0000-4000-8000-000000000301", termMonths: 6, consent: true, consentVersion: "ins-sandbox-v1",
  });
  const policyCard = workspace.view.cards.find(
    (c) => c.id === "00000000-0000-4000-8000-000000000701",
  );
  assert.ok(policyCard);
  policyCard.actions
    .find((a) => a.label === "Pay premium from sandbox wallet")!
    .run();
  await new Promise((r) => setImmediate(r));
  assert.equal(policyStatus, "APPROVED_AWAITING_PREMIUM");
  await workspace.submit({ confirm: "true" });
  assert.equal(policyStatus, "ACTIVE");

  const activePolicyCard = workspace.view.cards.find(
    (c) => c.id === "00000000-0000-4000-8000-000000000701",
  );
  assert.ok(activePolicyCard);
  activePolicyCard.actions.find((a) => a.label === "Submit death claim")!.run();
  await new Promise((r) => setImmediate(r));
  assert.ok(workspace.view.form);

  const claim = {
    incidentAt: "2026-11-16",
    incidentTime: "14:00",
    claimedAmountMinor: "8000000",
    evidenceFileId: "00000000-0000-4000-8000-000000000901",
    description: "Acute mortality with vet report",
    confirm: "true",
  };
  assert.equal(workspace.view.form.fields.find(f => f.key === "evidenceFileId")?.value, "");
  await workspace.submit({ ...claim, evidenceFileId: "foreign-file" });
  await workspace.submit({ ...claim, incidentAt: "2026-11-31" });
  await workspace.submit({ ...claim, confirm: "false" });
  assert.ok(!calls.some(c => c.path === "/claims" && c.method === "POST"));
  await workspace.submit(claim);
  assert.equal(workspace.view.form, null);
  assert.deepEqual(calls.find(c => c.path === "/claims" && c.method === "POST")?.body, {
    policyId: policyCard.id, incidentKind: "DEATH", incidentAt: "2026-11-16T08:00:00.000Z",
    claimedAmountMinor: claim.claimedAmountMinor, description: claim.description, evidenceFileIds: [claim.evidenceFileId],
  });
});

test("a bank assessment uses the requested animal, requires confirmation and refreshes the selected valuation", async () => {
  const profile = { ...farmerProfile, userId: "officer", memberships: [{ role: "BANK_STAFF", organizationId: "bank" }] };
  const posts: unknown[] = [];
  let status = "DRAFT";
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    if (path === "/me") return profile as T;
    if (path.startsWith("/valuation-requests?")) return { items: [{
      id: "request", animalId: "animal", farmerId: "owner", bankId: "bank",
      animal: { name: "Lal", tag: "P-4", weightKg: "300", breed: "Local", species: "cattle" },
      farmer: { displayName: "Rahim" }, bank: { name: "Bank" }, createdAt: "2026-11-16T08:00:00Z",
    }], nextCursor: null } as T;
    if (path === "/valuations") {
      posts.push(request?.body);
      return { id: "valuation" } as T;
    }
    if (path === "/animals/animal/valuations") return { items: [{
      id: "valuation", status, assessorId: "officer", version: 1, approvedValueMinor: "500000",
      maxLoanCap70Minor: "350000", expiresAt: "2030-01-01T17:59:59.999Z", notes: "Inspected",
    }] } as T;
    if (path === "/animals/animal/collateral-risk") return { name: "Lal", tag: "P-4", species: "cattle", breed: "Local" } as T;
    if (path.startsWith("/sync/revisions")) return { userId: "officer", access: "bank", revision: status } as T;
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new FinanceWorkspace(transport, () => "valuation-key", () => {});
  await workspace.act(() => workspace.open());
  workspace.view.actions.find(a => a.label.includes("Valuation requests"))!.run();
  await new Promise(r => setImmediate(r));
  workspace.view.cards[0]!.actions[0]!.run();
  await new Promise(r => setImmediate(r));
  assert.match(workspace.view.form!.title, /Lal · P-4 · Rahim/);
  assert.ok(!workspace.view.form!.fields.some(field => field.key === "animalId"));
  const details = { assessedValueMinor: "500000", approvedValueMinor: "500000", notes: "Inspected", expiresAt: "2030-01-01" };
  await workspace.submit(details);
  assert.equal(posts.length, 0);
  await workspace.submit({ ...details, confirm: "true", animalId: "foreign" });
  assert.deepEqual(posts, [{ ...details, expiresAt: "2030-01-01T17:59:59.999Z", requestId: "request", animalId: "animal" }]);
  assert.equal(workspace.view.cards[1]!.actions.length, 0);
  assert.match(workspace.view.cards[1]!.title, /DRAFT/);
  await workspace.sync();
  status = "APPROVED";
  await workspace.sync();
  assert.match(workspace.view.cards[1]!.title, /APPROVED/);
});

test("insurer reviews only scoped evidence, refers to an eligible vet and cannot approve their own review", async () => {
  const profile = { ...farmerProfile, userId: "officer", memberships: [{ role: "INSURER_STAFF", organizationId: "insurer" }] };
  const posts: CareRequest[] = [];
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    if (path === "/me") return profile as T;
    if (path.startsWith("/claims?")) return { items: [{
      id: "claim", farmerId: "farmer", status: "UNDER_REVIEW", insurerOrganizationId: "insurer",
      incidentAt: "2026-10-01T00:00:00Z", reviewTargetAt: "2026-10-08T00:00:00Z", version: 3,
      evidenceLinks: [{ fileId: "file" }], reviews: [{
        authorId: "officer", authorRole: "INSURER_STAFF", recommendation: "Check", notes: "Reviewed", createdAt: "2026-10-02T00:00:00Z",
      }],
    }], nextCursor: null } as T;
    if (path === "/files/file/download") {
      assert.equal(request?.binary, true);
      return Uint8Array.from([1, 2, 3]).buffer as T;
    }
    if (path.startsWith("/vets?")) return { items: [
      { id: "farmer", displayName: "Claimant" },
      { id: "vet", displayName: "Veterinarian", professional: { district: "Bogra" } },
    ], nextCursor: null } as T;
    if (request?.method === "POST") posts.push(request);
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new FinanceWorkspace(transport, () => "referral-key", () => {});
  await workspace.act(() => workspace.open());
  const card = workspace.view.cards[0]!;
  assert.ok(!card.actions.some(a => a.label.startsWith("Approve claim")));
  card.actions.find(a => a.label === "View evidence 1")!.run();
  await new Promise(r => setImmediate(r));
  assert.equal(workspace.view.evidence?.image, "data:image/png;base64,AQID");
  workspace.dismiss();
  card.actions.find(a => a.label.startsWith("Refer claim"))!.run();
  await new Promise(r => setImmediate(r));
  assert.deepEqual(workspace.view.form!.fields[0]!.options?.map(o => o.label), ["Select an option", "Veterinarian · Bogra"]);
  await workspace.submit({ vetId: "farmer", note: "Referral", confirm: "true" });
  assert.equal(posts.length, 0);
  await workspace.submit({ vetId: "vet", note: "Referral", confirm: "true" });
  assert.deepEqual(posts[0]?.body, { vetId: "vet", note: "Referral", expiresInHours: 72 });
  assert.equal(posts[0]?.version, 3);
  workspace.clear();
  card.actions.find(a => a.label === "View evidence 1")!.run();
  assert.equal(workspace.view.evidence, null);
});

for (const features of [undefined, {}, { financeSandbox: false }]) {
  test(`finance stays unavailable without an explicit grant (${JSON.stringify(features)})`, async () => {
    const requests: string[] = [];
    const transport: CareTransport = async <T>(path: string) => {
      requests.push(path);
      return { ...farmerProfile, features } as T;
    };
    const workspace = new FinanceWorkspace(transport, () => "test-finance-key", () => {});
    await workspace.act(() => workspace.open());
    assert.deepEqual(requests, ["/me"]);
    assert.equal(workspace.view.profile, null);
    assert.deepEqual(workspace.view.actions, []);
    assert.equal(workspace.view.disclosure, "");
    assert.match(workspace.view.notice, /service is unavailable/);
  });
}

test("finance clears records when access is removed during a read", async () => {
  let enabled = true;
  const transport: CareTransport = async <T>(path: string) => {
    if (path === "/me") return { ...farmerProfile, features: { financeSandbox: enabled } } as T;
    enabled = false;
    return { items: [] } as T;
  };
  const workspace = new FinanceWorkspace(transport, () => "test-finance-key", () => {});
  await workspace.act(() => workspace.open());
  assert.equal(enabled, false);
  assert.equal(workspace.view.profile, null);
  assert.deepEqual(workspace.view.cards, []);
  assert.deepEqual(workspace.view.actions, []);
  assert.equal(workspace.view.disclosure, "");
  assert.match(workspace.view.notice, /service is unavailable/);
});
