import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CareWorkspace,
  type CareRequest,
  type CareTransport,
} from "../src/care.ts";
import { FinanceWorkspace } from "../src/finance-workspace.ts";
import {
  WORKSPACE_SYNC_IDLE_MS,
  WORKSPACE_SYNC_MS,
  WorkspaceSync,
} from "../src/workspace-sync.ts";

const farmerProfile = {
  userId: "farmer-perf-1",
  displayName: "Perf Farmer",
  features: { financeSandbox: true },
  memberships: [] as { role: string }[],
};

test("Phase 1: FinanceWorkspace batches open/home to at most 2 /me roundtrips instead of 7+", async () => {
  const calls: string[] = [];
  const transport: CareTransport = async <T>(path: string) => {
    calls.push(path);
    if (path === "/me") return farmerProfile as T;
    if (path === "/me/wallet") {
      return {
        accountCode: "USER_WALLET:farmer-perf-1",
        balanceMinor: "100000",
        currency: "BDT",
        sandboxMode: true,
        withdrawable: false,
        disclosure: "Sandbox preview",
        entries: [],
        paymentIntents: [],
      } as T;
    }
    return { items: [], nextCursor: null } as T;
  };

  const ws = new FinanceWorkspace(transport, () => "k-1", () => {});
  await ws.act(() => ws.open());

  const meCalls = calls.filter((p) => p === "/me");
  assert.equal(
    meCalls.length,
    2,
    `Expected exactly 2 /me checks (before + after batch), got ${meCalls.length}: ${JSON.stringify(calls)}`,
  );
  assert.ok(calls.includes("/me/wallet"));
  assert.ok(calls.some((p) => p.startsWith("/loans?")));
  assert.ok(calls.some((p) => p.startsWith("/animals?")));
});

test("Phase 1: CareWorkspace coalesces concurrent in-flight /me calls in the same epoch", async () => {
  let meCount = 0;
  let releaseMe: (() => void) | undefined;
  const transport: CareTransport = async <T>(path: string, _req?: CareRequest) => {
    if (path === "/me") {
      meCount++;
      await new Promise<void>((resolve) => {
        releaseMe = resolve;
        setImmediate(resolve);
      });
      return farmerProfile as T;
    }
    return { items: [], nextCursor: null } as T;
  };

  const ws = new CareWorkspace(transport, () => "c-1", () => {});
  // Fire two read operations concurrently in the same tick
  const p1 = ws.home("home");
  const p2 = ws.home("home");
  releaseMe?.();
  await Promise.all([p1, p2]);

  // Without coalescing, 2 concurrent home() calls would fire 4 /me calls.
  // With coalescing, concurrent pre-checks share 1 /me (and post-checks share 1 /me).
  assert.ok(
    meCount <= 3,
    `Expected coalesced /me calls <= 3, got ${meCount}`,
  );
});

test("Phase 1: WorkspaceSync backs off to 12s when idle and snaps back to 3s on change or active task", async () => {
  let revision = "rev-1";
  const transport: CareTransport = async <T>() =>
    ({ userId: "farmer-1", access: "farmer", revision }) as T;

  const sync = new WorkspaceSync(transport);
  const opts = {
    workspace: "care" as const,
    userId: "farmer-1",
    refresh: async () => true,
    clear: () => assert.fail("should not clear"),
  };

  // Baseline poll (revision changed from undefined -> rev-1) => fast 3s
  await sync.poll(opts);
  assert.equal(sync.pollIntervalMs(), WORKSPACE_SYNC_MS);

  // 1st unchanged poll => still fast 3s
  await sync.poll(opts);
  assert.equal(sync.pollIntervalMs(), WORKSPACE_SYNC_MS);

  // 2nd unchanged poll => idle backoff to 12s
  await sync.poll(opts);
  assert.equal(sync.pollIntervalMs(), WORKSPACE_SYNC_IDLE_MS);

  // Active task overrides idle backoff immediately
  assert.equal(sync.pollIntervalMs(true), WORKSPACE_SYNC_MS);

  // Revision change snaps back to fast 3s
  revision = "rev-2";
  await sync.poll(opts);
  assert.equal(sync.pollIntervalMs(), WORKSPACE_SYNC_MS);
});
