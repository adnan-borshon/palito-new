import assert from "node:assert/strict";
import { test } from "node:test";
import { CareFailure, type CareRequest, type CareTransport } from "../src/care.ts";
import { WorkspaceSync } from "../src/workspace-sync.ts";

test("only changed revisions reload, and an open form retains the pending update", async () => {
  let revision = "one";
  let formOpen = false;
  let refreshed = 0;
  let calls = 0;
  const transport: CareTransport = async <T>(path: string) => {
    assert.equal(path, "/sync/revisions?workspace=care");
    calls++;
    return { userId: "farmer", revision, access: "scope" } as T;
  };
  const sync = new WorkspaceSync(transport);
  const options = {
    workspace: "care" as const,
    userId: "farmer",
    refresh: async () => {
      if (formOpen) return false;
      refreshed++;
      return true;
    },
    clear: () => assert.fail("Scope stayed the same"),
  };
  await sync.poll(options);
  await sync.poll(options);
  assert.equal(refreshed, 1);
  formOpen = true;
  revision = "two";
  await sync.poll(options);
  formOpen = false;
  await sync.poll(options);
  await sync.poll(options);
  assert.equal(refreshed, 2);
  assert.equal(calls, 5);
});

test("account change, permission change and expired credentials drop the old workspace", async () => {
  let userId = "farmer";
  let access = "scope";
  let denied = false;
  const transport: CareTransport = async <T>() => {
    if (denied) throw new CareFailure(403);
    return { userId, revision: "one", access } as T;
  };
  const sync = new WorkspaceSync(transport);
  const events: string[] = [];
  const options = {
    workspace: "care" as const,
    userId: "farmer",
    refresh: async () => { events.push("refresh"); return true; },
    clear: (sameUser: boolean) => { events.push(sameUser ? "reopen" : "close"); sync.reset(); },
  };
  await sync.poll(options);
  access = "different-scope";
  await sync.poll(options);
  userId = "other-farmer";
  await sync.poll(options);
  denied = true;
  await sync.poll(options);
  assert.deepEqual(events, ["refresh", "reopen", "close", "close"]);
});

test("offline aborts the old probe, preserves the scope check and refreshes unchanged data on reconnect", async () => {
  let access = "farmer";
  const events: string[] = [];
  const sync = new WorkspaceSync(async <T>() => ({ userId: "owner", revision: "same", access }) as T);
  const options = {
    workspace: "operations" as const, userId: "owner",
    refresh: async () => { events.push("refresh"); return true; },
    clear: () => { events.push("clear"); },
  };
  await sync.poll(options);
  await sync.poll(options);
  sync.disconnect();
  await sync.poll(options);
  sync.disconnect();
  access = "reduced";
  await sync.poll(options);
  assert.deepEqual(events, ["refresh", "refresh", "clear"]);
});

test("an abandoned request cannot refresh a new session or overlap the next probe", async () => {
  let release: ((value: unknown) => void) | undefined;
  let signal: AbortSignal | undefined;
  let requests = 0;
  const transport: CareTransport = async <T>(_path: string, request?: CareRequest) => {
    signal = request?.signal;
    requests++;
    return await new Promise<unknown>(resolve => { release = resolve; }) as T;
  };
  const sync = new WorkspaceSync(transport);
  const options = {
    workspace: "finance" as const,
    userId: "old",
    refresh: async () => { assert.fail("Old request must not update the new session"); },
    clear: () => assert.fail("Old request must not clear the new session"),
  };
  const first = sync.poll(options);
  await sync.poll(options);
  assert.equal(requests, 1);
  sync.reset();
  assert.equal(signal?.aborted, true);
  release?.({ userId: "old", revision: "old", access: "old" });
  await first;
});
