import { test } from "node:test";
import assert from "node:assert/strict";
import { CareWorkspace, type CareRequest } from "../src/care.ts";
import { sampleView } from "../src/pilot-sample.ts";

function fixture(vet = false) {
  const writes: { path: string; body: unknown; version?: number }[] = [];
  const workspace = new CareWorkspace(
    async <T>(path: string, request?: CareRequest) => {
      if (path === "/me")
        return {
          userId: "me",
          memberships: vet ? [{ role: "VET" }] : [],
          features: {
            calves: true,
            alerts: true,
            voice: true,
            vaccines: true,
            partnerships: true,
          },
        } as T;
      if (request?.method) {
        writes.push({ path, body: request.body, version: request.version });
        return { id: "saved" } as T;
      }
      if (path.startsWith("/notifications?")) {
        assert.match(path, /newestFirst=true/);
        assert.match(path, /unreadOnly=true/);
        const older = path.includes("cursor=older");
        return {
          items: [
            {
              id: older ? "old" : "latest",
              title: "বার্তা",
              body: "খবর",
              category: "info",
              createdAt: "2026-01-01T08:00:00Z",
            },
          ],
          unreadCount: 26,
          nextCursor: older ? null : "older",
        } as T;
      }
      if (path === "/local-areas")
        return {
          items: [{ code: "savar.dhaka", district: "ঢাকা", upazila: "সাভার" }],
          current: { area: "savar.dhaka", version: 1 },
        } as T;
      if (path === "/partnerships")
        return { me: { district: "ঢাকা" }, pending: [], items: [] } as T;
      const items = path.startsWith("/farms")
        ? [{ name: "Farm", id: "farm" }]
        : path.startsWith("/appointments") && vet
          ? [
              {
                id: "visit",
                vetId: "me",
                farmerId: "farmer",
                animalId: "animal",
                version: 3,
                status: "IN_PROGRESS",
                startsAt: "2026-05-01T03:00:00Z",
              },
            ]
          : [];
      return { items, nextCursor: null } as T;
    },
    () => "request-001",
    () => {},
  );
  async function press(label: string) {
    const action = [
      ...workspace.view.actions,
      ...workspace.view.cards.flatMap((c) => c.actions),
    ].find((a) => a.label.includes(label));
    assert.ok(action, label);
    action.run();
    await new Promise<void>((resolve) => setImmediate(resolve));
  }
  return { workspace, writes, press };
}
test("first vet view offers vaccine-only completion with explicit confirmation and Dhaka reminder", async () => {
  const { workspace, writes, press } = fixture(true);
  await workspace.home();
  await press("Vaccination visit");
  const values = { mode: "given", vaccine: "Example", due: "2030-01-01" };
  await workspace.submit(values);
  assert.equal(writes.length, 0);
  await workspace.submit({ ...values, confirm: "true" });
  assert.deepEqual(writes, [
    {
      path: "/consultations/visit/vaccinations",
      version: 3,
      body: {
        vaccine: "Example",
        administered: true,
        nextDue: "2030-01-01T03:00:00Z",
      },
    },
  ]);
});
test("voice navigation opens alert list, only vets have publish controls", async () => {
  for (const vet of [true, false]) {
    const { workspace, writes } = fixture(vet);
    await workspace.home();
    await workspace.spokenNavigation("alerts");
    assert.equal(
      workspace.view.actions.some((a) => a.label.includes("Issue alert")),
      vet,
    );
    assert.equal(writes.length, 0);
  }
});
test("voice opens an unsaved calf draft and cannot submit", async () => {
  const { workspace, writes } = fixture();
  await workspace.home();
  await workspace.spokenNavigation("calf");
  assert.match(workspace.view.form!.title, /Add calf/);
  await workspace.spokenNavigation("save");
  assert.equal(writes.length, 0);
});
test("proposal amounts convert to integer poisha with no floating point drift", async () => {
  const { workspace, writes, press } = fixture();
  await workspace.home();
  await workspace.partnerships();
  await press("New proposal");
  await workspace.submit({
    title: "Test",
    farmId: "farm",
    months: "12",
    requested: "80000.01",
    contribution: "20000",
    terms: "test",
    photoId: "none",
    confirm: "true",
  });
  assert.equal((writes[0]!.body as { requested: string }).requested, "8000001");
});
test("spoken inbox reads newest unread notices and pages without marking them read", async () => {
  const { workspace, press, writes } = fixture();
  await workspace.home();
  await workspace.spokenNavigation("inbox");
  assert.equal(workspace.view.cards[0]?.id, "latest");
  await press("Older messages");
  assert.equal(workspace.view.cards[0]?.id, "old");
  assert.deepEqual(writes, []);
});
test("sample walkthrough does not retain scenario changes", () => {
  const first = sampleView(0, false);
  sampleView(0, true);
  assert.deepEqual(first, sampleView(0, false));
});
