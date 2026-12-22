import { test } from "node:test";
import assert from "node:assert/strict";
import { CareWorkspace, type CareRequest } from "../src/care.ts";

test("calf action is opt-in and submits mother, source and birth weight separately", async () => {
  let enabled = false;
  let saved: unknown;
  const workspace = new CareWorkspace(
    async <T>(path: string, req?: CareRequest) => {
      if (path === "/me")
        return {
          userId: "farmer",
          memberships: [],
          features: { calves: enabled },
        } as T;
      if (req?.method) {
        saved = req.body;
        return { id: "new" } as T;
      }
      return {
        items: path.startsWith("/farms") ? [{ id: "farm", name: "Farm" }] : [],
        nextCursor: null,
      } as T;
    },
    () => "test-command",
    () => {},
  );
  const action = () =>
    workspace.view.actions.find((a) => a.label.includes("Add calf"));
  await workspace.home();
  assert.equal(action(), undefined);
  enabled = true;
  await workspace.home();
  const add = action();
  assert.ok(add);
  await add.run();
  const input = {
    farmId: "farm",
    calfOrigin: "purchased",
    motherId: "none",
    name: "বাছুর",
    breed: "Local",
    species: "cattle",
    sex: "female",
    birthDate: "2025-01-01",
    birthWeightKg: "20",
    weightKg: "35",
    estimateMinor: "0",
  };
  await workspace.submit(input);
  assert.deepEqual(saved, { ...input, motherId: undefined, tag: undefined });
});
