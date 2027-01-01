import { test } from "node:test";
import assert from "node:assert/strict";
import { AdminWorkspace } from "../src/admin-workspace.ts";
import { narrate } from "../src/bangla-voice.ts";
import type { CareRequest, CareTransport } from "../src/care.ts";
import { FinanceWorkspace } from "../src/finance-workspace.ts";
import { localizeText } from "../src/i18n.ts";
import {
  humanizeHealthKey,
  partitionWorkspaceActions,
} from "../src/workspace-presentation.ts";

const tick = () => new Promise((resolve) => setImmediate(resolve));

test("administrator replies only to the selected support request after confirmation", async () => {
  const pending = ["12345678", "87654321"].map(id => ({
    id, message: "Private issue " + id, createdAt: new Date().toISOString(),
  }));
  const writes: { path: string; body: unknown }[] = [];
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    if (path === "/me") return { userId: "admin", displayName: "Admin", memberships: [{ role: "ADMIN" }] } as T;
    if (request?.method === "POST") {
      writes.push({ path, body: request.body });
      return pending.pop() as T;
    }
    if (path === "/admin/system-health") return { deploymentTier: "test", outbox: {} } as T;
    return { items: path.startsWith("/admin/support-requests?") ? pending : [], nextCursor: null } as T;
  };
  const workspace = new AdminWorkspace(transport, () => "support-test", () => {});
  await workspace.home();
  workspace.view.actions.find(a => a.label.includes("Support inbox"))!.run();
  await tick();
  assert.doesNotMatch(narrate(workspace.view), /Private issue/);
  workspace.view.cards[1]!.actions[0]!.run();
  await tick();
  await workspace.submit({ message: "Reply", confirm: "false" });
  assert.equal(writes.length, 0);
  await workspace.submit({ message: "Reply", confirm: "true" });
  assert.deepEqual(writes, [{ path: "/admin/support-requests/87654321/reply", body: { message: "Reply" } }]);
  assert.deepEqual(workspace.view.cards.map(card => card.id), ["12345678"]);
});

test("admin activation separates reviewers and keeps invitations out of voice and subsequent views", async () => {
  const writes: { path: string; body: unknown }[] = [];
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    if (request?.method === "POST") {
      writes.push({ path, body: request.body });
      return { invitationToken: "confidential-invite", expiresAt: "2026-12-29T06:00:00Z" } as T;
    }
    if (path === "/me") return { userId: "admin", displayName: "Admin", memberships: [{ role: "ADMIN" }] } as T;
    if (path === "/admin/system-health") return { deploymentTier: "test", outbox: {} } as T;
    if (path === "/staff/organizations") return [{ id: "bank", name: "Bank", kind: "BANK" }] as T;
    if (path.endsWith("/memberships")) return [] as T;
    if (path === "/staff/unlinked-farmers") return [{ id: "owner", displayName: "Owner", phoneEnding: "4321" }] as T;
    if (path === "/staff/farmer-activations") return [{
      id: "pending", userId: "owner", displayName: "Owner", phoneEnding: "4321",
      caseReference: "CASE-1", status: "PENDING", requestedByYou: true, expiresAt: "2026-12-29T06:00:00Z",
    }] as T;
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new AdminWorkspace(transport, () => "test-key", () => {});
  const press = async (label: string) => {
    const { cards, actions } = workspace.view;
    [...actions, ...cards.flatMap(card => card.actions)].find(item => item.label.includes(label))!.run();
    await tick();
  };
  await workspace.home();
  await press("Users & access");
  await press("Farmer account activation");
  assert.equal(workspace.view.cards.length, 1);
  assert.deepEqual(workspace.view.cards[0]!.actions.map(action => action.label), ["Cancel farmer activation"]);
  await press("Back to users");
  await press("Staff organizations");
  await press("View staff");
  await press("Invite staff");
  const invitation = { email: "Officer@example.com", confirm: "false" };
  await workspace.submit(invitation);
  assert.equal(writes.length, 0);
  await workspace.submit({ ...invitation, confirm: "true" });
  assert.deepEqual(writes, [{ path: "/staff/invitations", body: {
    organizationId: "bank", role: "BANK_STAFF", email: "officer@example.com",
  } }]);
  assert.equal(workspace.view.privateCode?.value, "confidential-invite");
  assert.doesNotMatch(narrate(workspace.view), /confidential-invite/);
  workspace.clear();
  assert.ok(!JSON.stringify(workspace.view).includes("confidential-invite"));
});

test("verified bank and insurer land on their own server lists", async () => {
  const calls: string[] = [];
  let role = "BANK_STAFF";
  const transport: CareTransport = async <T>(path: string) => {
    calls.push(path);
    if (path === "/me") {
      return { userId: role, displayName: role, memberships: [{ role, organizationId: "org" }], features: { financeSandbox: true } } as T;
    }
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new FinanceWorkspace(transport, () => "test-key", () => {});
  await workspace.act(() => workspace.open());
  assert.match(workspace.view.title, /Bank dashboard/);
  workspace.view.actions.find((action) => action.label.includes("Loan applications"))!.run();
  await tick();
  assert.ok(calls.includes("/loans?limit=25&status=SUBMITTED"));
  assert.ok(!calls.includes("/me/wallet"));

  workspace.clear();
  calls.length = 0;
  role = "INSURER_STAFF";
  await workspace.act(() => workspace.open());
  assert.match(workspace.view.title, /Insurer dashboard/);
  workspace.view.actions.find((action) => action.label === "দাবি · Claims")!.run();
  await tick();
  assert.ok(calls.includes("/claims?limit=25"));
  assert.ok(calls.every((path) => !path.startsWith("/loans")));

  workspace.clear();
  calls.length = 0;
  role = "VET";
  await workspace.act(() => workspace.open());
  assert.match(workspace.view.title, /Vet claim clinical review/);
  assert.ok(calls.includes("/claims?limit=25"));
  assert.ok(calls.every((path) => !path.startsWith("/loans")));
});

test("admin dashboard protects draft access and publishes a versioned draft through the API", async () => {
  let memberships: { role: string }[] = [];
  const calls: { path: string; request?: CareRequest }[] = [];
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    calls.push({ path, request });
    if (path === "/me") return { userId: "admin", displayName: "Admin", memberships } as T;
    if (path === "/admin/system-health")
      return { deploymentTier: "test", workerEnabled: false, outbox: { pending: 1 } } as T;
    if (path.startsWith("/admin/content"))
      return {
        items: [{ id: "draft", version: 2, titleBn: "খামার", titleEn: "Farm", category: "HEALTH", slug: "farm", status: "DRAFT" }],
        nextCursor: null,
      } as T;
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new AdminWorkspace(transport, () => "test-audit-key", () => {});
  await workspace.act(() => workspace.home());
  assert.ok(calls.every(({ path }) => path === "/me"));
  assert.equal(workspace.view.profile, null);

  memberships = [{ role: "ADMIN" }];
  await workspace.act(() => workspace.home());
  assert.ok(workspace.view.cards[0]?.lines.includes("pending: 1"));
  workspace.view.actions.find((action) => action.label.includes("Content"))!.run();
  await tick();
  workspace.view.cards[0]?.actions.find((action) => action.label.includes("Publish"))!.run();
  await tick();
  assert.match(workspace.view.form!.title, /Publish · খামার · Farm/);
  assert.ok(!calls.some(({ path }) => path === "/content/draft/publication"));
  await workspace.submit({ confirm: "true" });
  assert.ok(calls.some(({ path, request }) =>
    path === "/content/draft/publication" && request?.version === 2 && request.key === "test-audit-key",
  ));
});

test("admin organization roster supports suspend/restore and operations back actions are never captured as tabs", async () => {
  const writes: { path: string; body: unknown }[] = [];
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    if (path === "/admin/exports" && request?.method === "POST") {
      return { id: "exp-1" } as T;
    }
    if (request?.method === "POST") {
      writes.push({ path, body: request.body });
      return {} as T;
    }
    if (path === "/me") return { userId: "admin", displayName: "Admin", memberships: [{ role: "ADMIN" }] } as T;
    if (path === "/admin/system-health")
      return {
        deploymentTier: "test",
        workerEnabled: true,
        outbox: { pending: 1, processing: 0, completed: 9, deadLetter: 2, staleLeases: 1 },
      } as T;
    if (path === "/staff/organizations") return [{ id: "clinic-1", name: "Dhaka Vet Clinic", kind: "CLINIC" }] as T;
    if (path === "/staff/organizations/clinic-1/memberships")
      return [{
        id: "mem-1",
        role: "VET",
        status: "ACTIVE",
        user: { id: "vet-1", displayName: "Dr. Karim", status: "ACTIVE", vetCredential: { status: "VERIFIED" } },
      }] as T;
    if (path === "/admin/reports") return { generatedAt: new Date().toISOString(), aggregates: { users: 10 } } as T;
    if (path === "/admin/exports") return { id: "exp-1" } as T;
    if (path === "/admin/exports/exp-1/download") return { payload: { users: 10 }, expiresAt: new Date().toISOString() } as T;
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new AdminWorkspace(transport, () => "roster-test", () => {});
  const press = async (label: string) => {
    const { cards, actions } = workspace.view;
    [...actions, ...cards.flatMap((c) => c.actions)].find((a) => a.label.includes(label))!.run();
    await tick();
  };

  await workspace.home();
  assert.equal(humanizeHealthKey("staleLeases"), "Stale Leases");
  assert.equal(localizeText("Stale Leases", "bn"), "স্থবির লিজ (Stale Leases)");
  assert.equal(
    localizeText("Balanced: All ledger transactions sum to zero", "bn"),
    "সমন্বিত: সকল লেজার লেনদেনের যোগফল শূন্য",
  );

  await press("Users & access");
  await press("Staff organizations");
  await press("View staff");
  const actionLabels = workspace.view.cards[0]!.actions.map((a) => a.label);
  assert.ok(actionLabels.includes("Revoke membership"));
  assert.ok(actionLabels.includes("Suspend account"));
  await press("Suspend account");
  await workspace.submit({ confirm: "true" });
  assert.deepEqual(writes, [{ path: "/staff/users/vet-1/status", body: { status: "SUSPENDED" } }]);

  await press("Back to organizations");
  await press("Back to users");
  await press("Reports");
  await press("Open audited summary export");
  const partitioned = partitionWorkspaceActions("operations", workspace.view.actions);
  assert.equal(partitioned.tabActions.length, 0);
  assert.equal(partitioned.otherActions[0]?.label, "Back to reports");
});
