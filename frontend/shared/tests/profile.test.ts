import { test } from "node:test";
import assert from "node:assert/strict";
import { ProfileEditor, type Profile, type ProfileApi } from "../src/profile.ts";

function account(): Profile {
  return { userId: "owner", displayName: "Farmer", capabilities: ["profile:rename"],
    locale: "bn", memberships: [], profileTag: "original" };
}

test("an offline draft survives reconnect and cannot silently overwrite a newer profile", async () => {
  const profile = account();
  const writes: string[] = [];
  const editor = new ProfileEditor(profile, async (_, init) => {
    if (init.method) writes.push(init.method);
    return { ...profile, displayName: "Remote", profileTag: "second" };
  }, () => "key", () => {}, () => {});
  const stop = editor.watch();
  try {
    editor.edit();
    editor.change({ displayName: "Draft" });
    editor.disconnect();
    editor.change({ displayName: "Offline" });
    await editor.save();
    assert.equal(editor.view.draft?.displayName, "Draft");
    await editor.refresh();
    assert.equal(editor.view.conflict, true);
    await editor.save();
    assert.deepEqual(writes, []);
    await editor.reload();
    assert.equal(editor.view.draft?.displayName, "Remote");
    assert.equal(editor.view.conflict, false);
  } finally { stop(); }
});

test("staff locale updates never send a display name and an interrupted save reuses its command key", async () => {
  const user = { ...account(), capabilities: ["profile:read"] };
  let count = 0;
  const writes: RequestInit[] = [];
  const api: ProfileApi = async (path, init) => {
    if (!init.method) return user;
    assert.equal(path, "/me/preferences");
    writes.push(init);
    if (writes.length === 1) throw new Error("Interrupted");
    return { saved: true };
  };
  const editor = new ProfileEditor(user, api, () => String(++count), () => {}, () => {});
  const stop = editor.watch();
  try {
    editor.edit();
    editor.change({ displayName: "Different", locale: "en" });
    await editor.save();
    assert.equal(editor.view.paused, true);
    await editor.refresh();
    assert.equal(writes.length, 1);
    await editor.save();
    assert.equal(writes.length, 2);
    assert.equal(writes[0]!.body, JSON.stringify({ locale: "en" }));
    assert.deepEqual(writes[0]!.headers, writes[1]!.headers);
    assert.equal(count, 1);
    assert.equal(editor.view.draft, undefined);
  } finally { stop(); }
});

test("profile changes from another account and late responses after logout never render", async () => {
  const profile = account();
  const updates: (Profile | null)[] = [];
  const editor = new ProfileEditor(profile, async () => ({ ...profile, userId: "other" }),
    () => "key", value => updates.push(value), () => {});
  const stop = editor.watch();
  await editor.refresh();
  assert.deepEqual(updates, [null]);
  const late = editor.refresh();
  stop();
  await late;
  assert.deepEqual(updates, [null]);
});

test("a rejected stale save requires a reload and cannot be submitted twice", async () => {
  let writes = 0;
  const editor = new ProfileEditor(account(), async () => {
    writes++;
    throw { status: 409 };
  }, () => "key", () => {}, () => {});
  const stop = editor.watch();
  try {
    editor.edit();
    editor.change({ displayName: "  " });
    await editor.save();
    assert.equal(writes, 0);
    editor.change({ displayName: "Updated" });
    await Promise.all([editor.save(), editor.save()]);
    await editor.save();
    assert.equal(editor.view.conflict, true);
    assert.equal(writes, 1);
  } finally { stop(); }
});
