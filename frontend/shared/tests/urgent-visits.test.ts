import { test } from "node:test";
import assert from "node:assert/strict";
import { careDisplayGroups, CareFailure, CareWorkspace, visitStartTimes, type CareRequest, type CareTransport } from "../src/care.ts";

test("vet schedule converts Bangladesh times, validates dates and preserves 30-minute intervals", () => {
  const now = Date.parse("2026-12-01T00:00:00.000Z");
  assert.deepEqual(visitStartTimes("২০২৬-১২-০২", "০০:১৫", "৩", now), [
    "2026-12-01T18:15:00.000Z", "2026-12-01T18:45:00.000Z", "2026-12-01T19:15:00.000Z",
  ]);
  for (const [day, time, count] of [
    ["2026-12-01", "06:00", "1"], ["2026-12-01", "26:30", "1"],
    ["2027-02-30", "16:00", "1"], ["2027-01-01", "10:00", "32"],
    ["2027-03-01", "06:00", "2"],
  ] as const) assert.throws(() => visitStartTimes(day, time, count, now));
});

function visits() {
  const profile = {
    userId: "owner", displayName: "Owner", features: { appointmentBooking: true },
    memberships: [] as { role: string }[],
  };
  const patient = { id: "animal", name: "Shapla", species: "cattle", tag: "S-1", status: "ACTIVE" };
  const slot = { id: "slot", startsAt: new Date(Date.now() + 600_000).toISOString(), district: "Dhaka", vetName: "Clinic vet" };
  const visit = { id: "first", animalId: "animal", farmerId: "owner", vetId: "vet", animal: patient,
    mode: "visit", startsAt: slot.startsAt, reason: "Check animal", status: "REQUESTED" };
  const state = { profile, available: false, slotReads: 0, requests: [] as unknown[], visits: [visit] as unknown[] };
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    if (path === "/me") return profile as T;
    if (path.startsWith("/sync/revisions")) return { userId: profile.userId, revision: "1", access: "scope" } as T;
    if (path.startsWith("/animals?")) return { items: [patient] } as T;
    if (path.startsWith("/appointments?")) return { items: state.visits } as T;
    if (path === "/animals/animal/urgent-slots") {
      state.slotReads++;
      return { windowMinutes: 15, items: state.available ? [slot] : [] } as T;
    }
    if (path === "/appointments" && request?.method === "POST") {
      state.requests.push(request.body);
      if (!state.available) throw new CareFailure(409);
      state.visits.push({ ...visit, id: "urgent", urgent: true });
      return { id: "urgent" } as T;
    }
    return { items: [] } as T;
  };
  const workspace = new CareWorkspace(transport, () => "request-key", () => {});
  const press = async (text: string) => {
    const action = [...workspace.view.actions, ...workspace.view.cards.flatMap(card => card.actions)]
      .find(item => item.label.includes(text));
    assert.ok(action, text);
    action.run();
    await new Promise(resolve => setImmediate(resolve));
  };
  return { workspace, press, state };
}

test("urgent times refresh as the window moves and a lost slot never switches the selected request", async () => {
  const { workspace, press, state } = visits();
  await workspace.home();
  await press("Urgent visit");
  await press("Check urgent times");
  assert.match(workspace.view.notice, /No request was sent/);
  await workspace.sync();
  state.available = true;
  await workspace.sync();
  assert.equal(state.slotReads, 3);
  await press("Request urgent visit");
  assert.match(workspace.view.form!.title, /Shapla · S-1 · Clinic vet/);
  await workspace.submit({ reason: "Check animal", consent: "false" });
  assert.equal(state.requests.length, 0);
  state.available = false;
  await workspace.sync();
  assert.equal(state.slotReads, 3);
  await workspace.submit({ reason: "Check animal", consent: "true" });
  assert.equal(state.requests.length, 1);
  assert.match(workspace.view.notice, /no longer available/);
  assert.equal(workspace.view.cards.length, 0);
  assert.equal(workspace.view.form, null);
});

test("farmer sees a pending urgent visit first and the assigned vet can review the same request", async () => {
  const { workspace, press, state } = visits();
  state.available = true;
  await workspace.home();
  await press("Urgent visit");
  await press("Check urgent times");
  await press("Request urgent visit");
  await workspace.submit({ reason: "Check animal", consent: "true" });
  assert.equal(workspace.view.cards[0]?.id, "urgent");
  assert.equal(workspace.view.cards[0]?.urgent, true);
  const groups = careDisplayGroups(workspace.view);
  assert.equal(groups.urgentActions.length, 1);
  assert.equal(groups.urgentCards.length, 1);
  assert.ok(!groups.otherCards.some(card => card.id === "urgent"));
  assert.match(workspace.view.cards[0]!.lines.join(" "), /Awaiting the vet/);
  workspace.clear();
  state.profile.userId = "vet";
  state.profile.memberships.push({ role: "VET" });
  await workspace.home();
  assert.equal(workspace.view.cards[0]?.id, "urgent");
  assert.equal(workspace.view.cards[0]?.urgent, true);
  assert.ok(workspace.view.cards[0]!.actions.some(action => action.label === "Accept appointment"));
  assert.ok(!workspace.view.actions.some(action => action.label.includes("Urgent visit")));
});

test("withdrawn appointments cannot be reopened by a reschedule or video action", async () => {
  const { workspace, state } = visits();
  state.visits = [{ ...(state.visits[0] as object), consentActive: false, vetName: "Previous vet",
    urgent: true, status: "REQUESTED" }];
  await workspace.home("visits");
  const visit = workspace.view.cards[0]!;
  assert.ok(!visit.urgent);
  assert.match(visit.lines.join(" "), /Previous vet/);
  assert.match(visit.lines.join(" "), /access for this appointment has ended/);
  assert.doesNotMatch(visit.lines.join(" "), /Awaiting/);
  assert.deepEqual(visit.actions.map(a => a.label), ["Patient passport", "Cancel appointment"]);
});
