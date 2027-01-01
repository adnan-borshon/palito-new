import { test } from "node:test";
import assert from "node:assert/strict";
import { CareWorkspace, type CareRequest } from "../src/care.ts";
import { classifyCardPresentation } from "../src/workspace-presentation.ts";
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

test("farm cards expose View farm and Add animal (pre-selecting that farm), and Farm Details supports photo upload/delete", async () => {
  let hasPhoto = false;
  const calls: { method: string; path: string }[] = [];
  const workspace = new CareWorkspace(
    async <T>(path: string, request?: CareRequest) => {
      calls.push({ method: request?.method ?? "GET", path });
      if (path === "/me")
        return {
          userId: "farmer-1",
          displayName: "Karim",
          memberships: [],
          features: { calves: true, alerts: false, voice: true, vaccines: true },
        } as T;
      if (path.startsWith("/farms/farm-2/photo")) {
        if (request?.method === "PUT") {
          hasPhoto = true;
          return { farmId: "farm-2", hasPhoto: true, photoVersion: "abc123def456" } as T;
        }
        if (request?.method === "DELETE") {
          hasPhoto = false;
          return { farmId: "farm-2", hasPhoto: false, photoVersion: null } as T;
        }
        return new Uint8Array([0xff, 0xd8, 0xff, 0xe0]).buffer as T;
      }
      if (path === "/farms/farm-2") {
        return {
          farm: {
            id: "farm-2",
            name: "আপুল",
            district: "ঢাকা",
            address: "১২৫ মধ্য বাসাবো",
            areaAcres: "1",
            version: 1,
            hasPhoto,
            photoVersion: hasPhoto ? "abc123def456" : null,
            activeAnimalCount: 0,
          },
          animals: [],
          summary: {
            totalAnimalCount: 0,
            activeAnimalCount: 0,
            archivedAnimalCount: 0,
            speciesBreakdown: {},
            totalEstimateMinor: "0",
            openVisitCount: 0,
          },
        } as T;
      }
      if (path.startsWith("/farms")) {
        return {
          items: [
            {
              id: "farm-1",
              name: "শাপলা ডেইরি খামার",
              district: "Dhaka",
              address: "Savar",
              areaAcres: "2.5",
              version: 1,
              hasPhoto: false,
              photoVersion: null,
              activeAnimalCount: 1,
            },
            {
              id: "farm-2",
              name: "আপুল",
              district: "ঢাকা",
              address: "১২৫ মধ্য বাসাবো",
              areaAcres: "1",
              version: 1,
              hasPhoto,
              photoVersion: hasPhoto ? "abc123def456" : null,
              activeAnimalCount: 0,
            },
          ],
          nextCursor: null,
        } as T;
      }
      return { items: [], nextCursor: null } as T;
    },
    () => "req-farm-001",
    () => {},
  );

  await workspace.home("animals");
  const apulCard = workspace.view.cards.find((c) => c.id === "farm-2");
  assert.ok(apulCard, "Second farm card should render");
  // Even without "খামার" in its name, classifyCardPresentation detects farm group
  const pres = classifyCardPresentation(apulCard, "bn");
  assert.equal(pres.icon, "layout-dashboard");

  // Clicking Add animal on farm-2 pre-selects farm-2
  const addAnimalBtn = apulCard.actions.find((a) => a.label.includes("Add animal"));
  assert.ok(addAnimalBtn);
  addAnimalBtn.run();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(workspace.view.form?.fields.find((f) => f.key === "farmId")?.value, "farm-2");
  workspace.dismiss();

  // Clicking View farm opens full Farm Details with uploadFarmId & empty-herd CTA
  const viewFarmBtn = apulCard.actions.find((a) => a.label.includes("View farm"));
  assert.ok(viewFarmBtn);
  viewFarmBtn.run();
  await new Promise<void>((resolve) => setImmediate(resolve));
  assert.equal(workspace.view.uploadFarmId, "farm-2");
  assert.equal(workspace.view.farmHasPhoto, false);
  assert.ok(workspace.view.cards.some((c) => c.id === "farm-overview-farm-2"));
  assert.ok(workspace.view.cards.some((c) => c.id === "farm-animals-empty-farm-2"));

  // Uploading a farm photo calls PUT /farms/farm-2/photo and updates farmPhoto
  const fakeJpeg = new Uint8Array(128);
  await workspace.uploadFarmPhoto("farm-2", fakeJpeg.buffer, "image/jpeg");
  assert.equal(workspace.view.farmHasPhoto, true);
  assert.ok(workspace.view.farmPhoto?.startsWith("data:image/jpeg;base64,"));
  assert.ok(calls.some((c) => c.method === "PUT" && c.path === "/farms/farm-2/photo"));

  // Deleting the farm photo calls DELETE /farms/farm-2/photo and clears farmPhoto
  await workspace.deleteFarmPhoto("farm-2");
  assert.equal(workspace.view.farmHasPhoto, false);
  assert.equal(workspace.view.farmPhoto, null);
  assert.ok(calls.some((c) => c.method === "DELETE" && c.path === "/farms/farm-2/photo"));
});
