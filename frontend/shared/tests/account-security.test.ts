import { test } from "node:test";
import assert from "node:assert/strict";
import { accountView, AccountJourney, type AccountProvider } from "../src/account-security.ts";

function account(overrides: Partial<AccountProvider> = {}) {
  const calls: string[] = [];
  const provider: AccountProvider = {
    existing: async phone => async code => { calls.push(`verify ${phone} ${code}`); },
    check: async phone => { calls.push(`check ${phone ?? "current"}`); },
    begin: async phone => {
      calls.push(`send ${phone}`);
      return async code => { calls.push(`update ${code}`); };
    },
    sync: async () => { calls.push("sync"); },
    clear: async () => { calls.push("clear"); },
    revoke: async () => { calls.push("revoke"); },
    recover: async () => { calls.push("recover"); },
    ...overrides,
  };
  let view = accountView();
  const journey = new AccountJourney(provider, value => { view = value; });
  return { journey, calls, get view() { return view; } };
}

test("changing a number requires the same verified account before sending and applying the new code", async () => {
  const fx = account();
  const { journey } = fx;
  journey.choose("phone");
  assert.equal(fx.view.step, "home");
  journey.choose("existing");
  journey.input("০১৭০০০০০০২১");
  await journey.submit();
  journey.input("০১২৩৪৫");
  await journey.submit();
  journey.choose("phone");
  journey.input("01700000089");
  await journey.submit();
  assert.equal(fx.view.target, "+8801700000089");
  journey.input("123456");
  await Promise.all([journey.submit(), journey.submit()]);
  assert.deepEqual(fx.calls, [
    "verify +8801700000021 012345", "check current", "check +8801700000089", "send +8801700000089",
    "check +8801700000089", "update 123456", "sync", "clear",
  ]);
  assert.equal(fx.view.step, "done");
  assert.equal(fx.view.input, "");
});

test("a mismatched proof never starts the second challenge and cancel clears credentials", async () => {
  const fx = account({ check: async () => { throw new Error("Wrong account"); } });
  fx.journey.choose("existing");
  fx.journey.input("01700000021");
  await fx.journey.submit();
  fx.journey.input("123456");
  await fx.journey.submit();
  assert.equal(fx.view.step, "existing");
  fx.journey.choose("phone");
  await fx.journey.cancel();
  assert.deepEqual(fx.calls, ["verify +8801700000021 123456", "clear"]);
});

test("native phone changes retry server synchronization without updating Firebase twice", async () => {
  let attempts = 0;
  const fx = account({ existing: undefined, sync: async () => {
    if (++attempts === 1) throw new Error("Network unavailable");
  } });
  fx.journey.choose("phone");
  fx.journey.input("01700000089");
  await fx.journey.submit();
  fx.journey.input("123456");
  await fx.journey.submit();
  assert.equal(fx.view.step, "sync");
  assert.match(fx.view.message, /not confirmed/);
  await fx.journey.submit();
  assert.equal(fx.view.step, "done");
  assert.equal(fx.calls.filter(value => value.startsWith("update ")).length, 1);
  assert.equal(attempts, 2);
});

test("a failed local sign-out never repeats a completed revocation", async () => {
  const fx = account({ existing: undefined, clear: async () => { throw new Error("Busy"); } });
  fx.journey.choose("revoke");
  await fx.journey.submit();
  assert.equal(fx.view.step, "done");
  assert.match(fx.view.message, /All sessions revoked.*Local sign-out failed/);
  await fx.journey.submit();
  assert.deepEqual(fx.calls, ["revoke"]);
});
