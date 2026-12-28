import { test } from "node:test";
import assert from "node:assert/strict";
import { initialStaffView, StaffJourney, staffLayout, type StaffProvider } from "../src/staff-access.ts";

function startStaff(overrides: Partial<StaffProvider> = {}) {
  const events: string[] = [];
  const provider: StaffProvider = {
    login: async () => async code => { events.push("code " + code); },
    create: async email => { events.push("create " + email); },
    enroll: async phone => { events.push("enroll " + phone); return async code => { events.push("enrollment " + code); }; },
    accept: async invitation => { events.push("accept " + invitation.displayName); },
    open: async () => { events.push("open"); return true; },
    clear: async () => { events.push("clear"); },
    reset: async () => { events.push("reset"); },
    lost: async () => { events.push("lost"); },
    revoke: async () => { events.push("revoke"); },
    ...overrides,
  };
  let view = initialStaffView();
  const journey = new StaffJourney(provider, next => { view = next; });
  journey.input("email", "staff@example.test");
  journey.input("password", "local-only");
  return { events, journey, get view() { return view; } };
}

test("staff cannot navigate past MFA or reuse code and invitation fields", async () => {
  const fx = startStaff();
  const { journey, events } = fx;
  journey.navigate("verified");
  await journey.run("open");
  await journey.run("accept");
  assert.deepEqual(events, []);
  await journey.run("login");
  assert.equal(fx.view.form.password, "");
  assert.deepEqual(staffLayout[fx.view.step].fields, ["code"]);
  await journey.run("verify");
  assert.deepEqual(events, []);
  journey.input("code", "০১২৩৪৫");
  await Promise.all([journey.run("verify"), journey.run("verify")]);
  assert.deepEqual(events, ["code 012345"]);
  assert.equal(fx.view.form.code, "");
  journey.navigate("invitation");
  journey.input("displayName", "Staff");
  journey.input("invitationToken", "incomplete");
  await journey.run("accept");
  assert.equal(events.length, 1);
  journey.input("invitationToken", "a".repeat(64));
  await journey.run("accept");
  assert.equal(fx.view.form.invitationToken, "");
  assert.equal(fx.view.step, "verified");
  await journey.run("revoke");
  assert.equal(events.length, 2);
  journey.navigate("revoke");
  journey.navigate("verified");
  await journey.run("open");
  assert.deepEqual(events, ["code 012345", "accept Staff", "open"]);
});

test("enrollment uses the verified phone and requires a fresh sign-in", async () => {
  const fx = startStaff();
  const { journey } = fx;
  journey.navigate("create");
  journey.input("password", "local-only");
  await journey.run("create");
  journey.input("phone", "০১৭০০০০০০২১");
  await journey.run("enroll");
  journey.input("code", "123456");
  await journey.run("verify");
  await journey.run("open");
  assert.deepEqual(fx.events, ["create staff@example.test", "enroll +8801700000021", "enrollment 123456", "clear"]);
  assert.equal(fx.view.step, "login");
  assert.equal(fx.view.form.phone, "");
});

test("unverified email, invalid SMS, recovery and stale challenges cannot open staff access", async () => {
  const pending = startStaff({ login: async () => null, enroll: async () => null });
  await pending.journey.run("login");
  pending.journey.input("phone", "01700000021");
  await pending.journey.run("enroll");
  assert.equal(pending.view.step, "enroll");
  assert.match(pending.view.message, /verification link/);
  const fx = startStaff({ login: async () => async () => { throw { code: "auth/invalid-verification-code" }; } });
  const { journey } = fx;
  await journey.run("login");
  journey.input("code", "123456");
  await journey.run("verify");
  assert.match(fx.view.message, /Check the SMS/);
  assert.equal(fx.view.form.code, "");
  await journey.run("clear");
  await journey.run("verify");
  journey.navigate("recover");
  journey.input("email", "staff@example.test");
  await journey.run("lost");
  await journey.run("open");
  assert.deepEqual(fx.events, ["clear", "lost"]);
});
