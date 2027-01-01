import assert from "node:assert/strict";
import { test } from "node:test";
import { CareWorkspace, type CareTransport } from "../src/care.ts";
import {
  isSidebarItemActive,
  workspaceLinks,
  workspaceSidebarGroups,
} from "../src/workspace-navigation.ts";

test("workspace links follow the verified profile and server feature availability", () => {
  const farmer = { userId: "f", displayName: "Farmer", memberships: [] };
  assert.deepEqual(workspaceLinks(null), []);
  assert.deepEqual(workspaceLinks(farmer).map(link => link.href), ["/care", "/inbox"]);
  const bank = { ...farmer, memberships: [{ role: "BANK_STAFF" }] };
  assert.deepEqual(workspaceLinks(bank).map(link => link.href), ["/inbox"]);
  const features = { calves: false, vaccines: false, alerts: false, voice: false, financeSandbox: true };
  assert.deepEqual(workspaceLinks({ ...bank, features }).map(link => link.href), ["/finance", "/inbox"]);
  assert.deepEqual(workspaceLinks({ ...farmer, memberships: [{ role: "ADMIN" }] }).map(link => link.href), ["/operations", "/inbox"]);
});

test("farmer and veterinarian overviews count the loaded, account-scoped API records", async () => {
  const visits = [
    { id: "requested", status: "REQUESTED" },
    { id: "accepted", status: "ACCEPTED" },
    { id: "closed", status: "COMPLETED" },
  ];
  for (const role of ["FARMER", "VET"]) {
    const transport: CareTransport = async <T>(path: string) => {
      if (path === "/me") return {
        userId: role, displayName: role, memberships: role === "VET" ? [{ role }] : [],
      } as T;
      const items = path.startsWith("/farms?") ? [{ id: "farm", name: "Actual holding" }]
        : path.startsWith("/animals?") ? [{ id: "active", status: "ACTIVE" }, { id: "archived", status: "ARCHIVED" }]
        : path.startsWith("/appointments?") ? visits
        : [];
      return { items, nextCursor: null } as T;
    };
    const workspace = new CareWorkspace(transport, () => "key", () => {});
    await workspace.home();
    const counts = Object.fromEntries(workspace.view.overview!.map(metric => [metric.kind, metric.value]));
    assert.deepEqual(counts, role === "VET" ? { request: 1, visit: 1 } : { farm: 1, animal: 1, visit: 2 });
    await workspace.home("visits");
    assert.equal(workspace.view.overview, undefined);
  }
});

test("workspaceSidebarGroups promotes main features into role-scoped sidebar groups across all 5 stakeholders", () => {
  const fullFeatures = {
    vaccines: true,
    alerts: true,
    vetAdvisory: true,
    educationalContent: true,
    extensionsSandbox: true,
    financeSandbox: true,
  };

  // Farmer: Farm & Herd, Health & Services (all main features!), Financial Services, Inbox
  const farmerGroups = workspaceSidebarGroups(
    { userId: "f1", displayName: "Karim", locale: "en", memberships: [], features: fullFeatures },
    "web",
  );
  const farmerHrefs = farmerGroups.flatMap((g) => g.items.map((i) => i.href));
  assert.ok(farmerHrefs.includes("/care?view=animals"));
  assert.ok(farmerHrefs.includes("/care?view=vets"));
  assert.ok(farmerHrefs.includes("/care?view=vaccines"));
  assert.ok(farmerHrefs.includes("/care?view=alerts"));
  assert.ok(farmerHrefs.includes("/care?view=advisory"));
  assert.ok(farmerHrefs.includes("/care?view=pharmacy"));
  assert.ok(farmerHrefs.includes("/care?view=content"));
  assert.ok(farmerHrefs.includes("/finance?tab=loans"));
  assert.ok(farmerHrefs.includes("/finance?tab=insurance"));
  assert.ok(!farmerHrefs.includes("/operations"));

  // Disabled features are never shown
  const minimalFarmer = workspaceSidebarGroups(
    { userId: "f2", displayName: "Rahim", locale: "bn", memberships: [], features: {} },
    "web",
  );
  const minimalHrefs = minimalFarmer.flatMap((g) => g.items.map((i) => i.href));
  assert.ok(minimalHrefs.includes("/care?view=vets"));
  assert.ok(!minimalHrefs.includes("/care?view=vaccines"));
  assert.ok(!minimalHrefs.includes("/care?view=pharmacy"));
  assert.ok(!minimalHrefs.includes("/finance?tab=wallet"));

  // Veterinarian: Clinical Desk + Resources & Reviews
  const vetGroups = workspaceSidebarGroups(
    { userId: "v1", displayName: "Dr. Nabila", locale: "en", memberships: [{ role: "VET" }], features: fullFeatures },
    "web",
  );
  const vetHrefs = vetGroups.flatMap((g) => g.items.map((i) => i.href));
  assert.ok(vetHrefs.includes("/care?view=schedule"));
  assert.ok(vetHrefs.includes("/care?view=alerts"));
  assert.ok(vetHrefs.includes("/finance"));
  assert.ok(!vetHrefs.includes("/care?view=animals"));

  // Bank Staff: Credit & Underwriting queues
  const bankHrefs = workspaceSidebarGroups(
    { userId: "b1", displayName: "Bank Officer", locale: "en", memberships: [{ role: "BANK_STAFF" }], features: fullFeatures },
    "web",
  ).flatMap((g) => g.items.map((i) => i.href));
  assert.ok(bankHrefs.includes("/finance?tab=SUBMITTED"));
  assert.ok(bankHrefs.includes("/finance?tab=requests"));
  assert.ok(bankHrefs.includes("/finance?tab=valuations"));

  // Insurer Staff: Policy & Claim queues
  const insurerHrefs = workspaceSidebarGroups(
    { userId: "i1", displayName: "Insurer", locale: "en", memberships: [{ role: "INSURER_STAFF" }], features: fullFeatures },
    "web",
  ).flatMap((g) => g.items.map((i) => i.href));
  assert.ok(insurerHrefs.includes("/finance?tab=SUBMITTED"));
  assert.ok(insurerHrefs.includes("/finance?tab=claims"));

  // Admin: Operations sections + Governance (web includes /identity/admin, mobile omits it)
  const adminWebHrefs = workspaceSidebarGroups(
    { userId: "a1", displayName: "Admin", locale: "en", memberships: [{ role: "ADMIN" }], features: fullFeatures },
    "web",
  ).flatMap((g) => g.items.map((i) => i.href));
  assert.ok(adminWebHrefs.includes("/operations?section=users"));
  assert.ok(adminWebHrefs.includes("/operations?section=content"));
  assert.ok(adminWebHrefs.includes("/operations?section=pharmacy"));
  assert.ok(adminWebHrefs.includes("/identity/admin"));

  const adminMobileHrefs = workspaceSidebarGroups(
    { userId: "a1", displayName: "Admin", locale: "en", memberships: [{ role: "ADMIN" }], features: fullFeatures },
    "mobile",
  ).flatMap((g) => g.items.map((i) => i.href));
  assert.ok(adminMobileHrefs.includes("/operations?section=users"));
  assert.ok(!adminMobileHrefs.includes("/identity/admin"));

  // Active state matching with URLSearchParams
  const overviewItem = farmerGroups[0]!.items[0]!;
  const vaccinesItem = farmerGroups[1]!.items.find((i) => i.id === "farmer-vaccines")!;
  assert.equal(isSidebarItemActive(overviewItem, "/care", new URLSearchParams("")), true);
  assert.equal(isSidebarItemActive(overviewItem, "/care", new URLSearchParams("view=vaccines")), false);
  assert.equal(isSidebarItemActive(vaccinesItem, "/care", new URLSearchParams("view=vaccines")), true);
});

test("CareWorkspace.openCareView cold-loads profile and navigates directly to promoted sidebar features", async () => {
  const transport: CareTransport = async <T>(path: string) => {
    if (path === "/me") {
      return {
        userId: "f1",
        displayName: "Karim",
        locale: "en",
        memberships: [],
        features: { vaccines: true },
      } as T;
    }
    if (path === "/vaccination-schedule") {
      return { items: [{ id: "v1", name: "Maya", vaccine: "FMD", due: "2027-02-01" }] } as T;
    }
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new CareWorkspace(transport, () => "k", () => {});
  await workspace.openCareView("vaccines");
  assert.equal(workspace.view.profile?.userId, "f1");
  assert.match(workspace.view.title, /Vaccination schedule/i);
  assert.equal(workspace.view.cards.length, 1);
});
