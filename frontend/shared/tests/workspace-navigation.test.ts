import assert from "node:assert/strict";
import { test } from "node:test";
import { CareWorkspace, type CareTransport } from "../src/care.ts";
import { workspaceLinks } from "../src/workspace-navigation.ts";

test("workspace links follow the verified profile and server feature availability", () => {
  const farmer = { userId: "f", displayName: "Farmer", memberships: [] };
  assert.deepEqual(workspaceLinks(null), []);
  assert.deepEqual(workspaceLinks(farmer).map(link => link.href), ["/care", "/inbox"]);
  const bank = { ...farmer, memberships: [{ role: "BANK_STAFF" }] };
  assert.deepEqual(workspaceLinks(bank).map(link => link.href), ["/inbox"]);
  const features = { calves: false, vaccines: false, alerts: false, partnerships: false, voice: false, financeSandbox: true };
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
