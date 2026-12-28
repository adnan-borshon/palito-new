import assert from "node:assert/strict";
import { test } from "node:test";
import { narrate } from "../src/bangla-voice.ts";
import { CareFailure, CareWorkspace, type CareRequest, type CareTransport } from "../src/care.ts";

const resource = "00000000-0000-4000-8000-000000000033";
const notice = "00000000-0000-4000-8000-000000000044";
const now = new Date().toISOString();

function inbox(linkKind: string, linkId = resource) {
  const paths: string[] = [];
  const writes: unknown[] = [];
  let available = true;
  let read = false;
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    paths.push(path);
    if (path === "/me") return {
      userId: "account", displayName: "Employee", memberships: [{ role: "BANK_STAFF" }],
    } as T;
    if (path.startsWith("/notifications?")) return {
      unreadCount: read ? 0 : 1,
      items: read && path.includes("unreadOnly=true") ? [] : [{
        id: notice, linkId, linkKind, title: "New update", body: "Open for details",
        category: "SYSTEM", createdAt: now, readAt: read ? now : null,
      }], nextCursor: null,
    } as T;
    if (path === "/notifications/read") {
      read = true;
      writes.push(request?.body);
      return { markedCount: 1 } as T;
    }
    if (!available) throw new CareFailure(404);
    if (path === "/me/support-requests/" + resource) return {
      id: resource, message: "Confidential question", createdAt: now, reply: "Private response", answeredAt: now,
    } as T;
    if (path === "/appointments/" + resource) return {
      id: resource, animal: { name: "Bela", tag: "B-1" }, status: "ACCEPTED", startsAt: now, endsAt: now,
      farmerId: "account", consentActive: false, vetName: "Assigned vet",
    } as T;
    if (path === "/reminders/" + resource) return {
      id: resource, animal: { name: "Lal", tag: "L-2" }, dueAt: now, enabled: true, adherenceEvents: [],
    } as T;
    throw new Error("Unexpected path " + path);
  };
  const workspace = new CareWorkspace(transport, () => "test-command", () => {}, true);
  const press = async (label: string) => {
    const { cards, actions } = workspace.view;
    const action = [...actions, ...cards.flatMap(row => row.actions)].find(a => a.label.includes(label));
    assert.ok(action, "Missing action " + label);
    action.run();
    await new Promise(resolve => setImmediate(resolve));
  };
  return { workspace, press, paths, writes, withdraw: () => { available = false; } };
}

test("account inbox opens the selected private reply and keeps the unread filter on return", async () => {
  const { workspace, press, paths, writes } = inbox("support_request");
  await workspace.home();
  await press("Unread only");
  await press("Read reply");
  assert.ok(workspace.view.cards[0]!.lines.includes("Private response"));
  assert.doesNotMatch(narrate(workspace.view), /Confidential question|Private response/);
  assert.deepEqual(writes, [{ ids: [notice] }]);
  assert.ok(paths.indexOf("/me/support-requests/" + resource) < paths.indexOf("/notifications/read"));
  await press("Back to inbox");
  assert.match(workspace.view.notice, /No unread messages/);
  await press("All messages");
  assert.match(workspace.view.cards[0]!.title, /Read$/);
  assert.ok(!paths.some(path => /^\/(farms|animals|policies|loans|appointments)/.test(path)));
});

test("inaccessible records stay unread, and non-record links cannot start an API call", async () => {
  const { workspace, press, withdraw, writes } = inbox("appointment");
  await workspace.home();
  withdraw();
  await press("View visit");
  assert.match(workspace.view.notice, /no longer available/);
  assert.equal(workspace.view.cards[0]!.id, notice);
  assert.equal(writes.length, 0);
  const bad = inbox("appointment", "../me");
  await bad.workspace.home();
  assert.equal(bad.workspace.view.cards[0]!.actions.length, 1);
  assert.ok(bad.workspace.view.cards[0]!.actions[0]!.label.includes("Mark read"));
});

test("appointment and reminder links open the named animal and respect withdrawn consent", async () => {
  const visit = inbox("appointment");
  await visit.workspace.home();
  await visit.press("View visit");
  const card = visit.workspace.view.cards[0]!;
  assert.match(card.title, /Bela/);
  assert.match(card.lines.join(" "), /access for this appointment has ended/);
  assert.ok(!card.actions.some(action => /Reschedule|video/.test(action.label)));
  const reminder = inbox("reminder");
  await reminder.workspace.home();
  await reminder.press("View reminder");
  assert.match(reminder.workspace.view.cards[0]!.title, /Lal/);
  assert.deepEqual(reminder.writes, [{ ids: [notice] }]);
});
