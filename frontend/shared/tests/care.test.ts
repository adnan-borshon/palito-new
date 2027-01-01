import { test } from "node:test";
import assert from "node:assert/strict";
import {
  CareWorkspace,
  CareFailure,
  careBase64,
  type CareTransport,
  type CareView,
  type CareRequest,
} from "../src/care.ts";
const profile = { userId: "alice", displayName: "Alice", memberships: [] };
function fixture() {
  let identity = profile;
  let failure = false;
  const calls: { path: string; key?: string; body?: unknown }[] = [];
  let view: CareView;
  const transport: CareTransport = async <T>(
    path: string,
    request?: CareRequest,
  ) => {
    calls.push({ path, key: request?.key, body: request?.body });
    if (path.startsWith("/sync/revisions")) {
      if (failure) throw new Error("Disconnected");
      return { userId: identity.userId, access: "farmer", revision: "1" } as T;
    }
    if (path === "/me") return identity as T;
    if (request?.method) {
      if (failure) throw new Error("Lost response");
      return { id: "new", version: 1 } as T;
    }
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new CareWorkspace(
    transport,
    () => `command-${calls.length}`,
    (v) => {
      view = v;
    },
  );
  return {
    workspace,
    calls,
    get view() {
      return view!;
    },
    setIdentity: () => {
      identity = { ...profile, userId: "bob" };
    },
    fail: (value: boolean) => {
      failure = value;
    },
  };
}
test("care workspace keeps real transport separate, validates forms, and retains command key across network retry", async () => {
  const fx = fixture();
  await fx.workspace.act(() => fx.workspace.home());
  fx.view.actions.find((a) => a.label.includes("Add farm"))!.run();
  await new Promise((r) => setImmediate(r));
  const values = {
    name: "Farm",
    district: "Dhaka",
    address: "Private",
    areaAcres: "1",
  };
  fx.fail(true);
  await fx.workspace.submit(values);
  fx.fail(false);
  await fx.workspace.submit(values);
  const writes = fx.calls.filter((c) => c.path === "/farms" && c.key);
  assert.equal(writes.length, 2);
  assert.equal(writes[0]!.key, writes[1]!.key);
  assert.deepEqual(writes[1]!.body, values);
  assert.equal(fx.view.form, null);
  assert.ok(!fx.calls.some((c) => c.path.includes("demo")));
});
test("a lost connection freezes an open form without replaying a write on reconnect", async () => {
  const fx = fixture();
  await fx.workspace.home();
  fx.view.actions.find(action => action.label.includes("Add farm"))!.run();
  await new Promise(resolve => setImmediate(resolve));
  const id = fx.view.form!.id;
  const values = { name: "Farm", district: "Dhaka", address: "Private", areaAcres: "1" };
  fx.fail(true);
  await fx.workspace.sync();
  assert.equal(fx.view.paused, true);
  await fx.workspace.submit(values, id);
  fx.fail(false);
  await fx.workspace.sync(true);
  assert.equal(fx.view.paused, false);
  assert.equal(fx.view.form?.id, id);
  assert.ok(!fx.calls.some(call => call.key));
  await fx.workspace.submit(values, id);
  assert.equal(fx.calls.filter(call => call.key).length, 1);
});

test("care does not offer disabled extension workflows", async () => {
  const fx = fixture();
  await fx.workspace.act(() => fx.workspace.home());
  const actions = fx.view.actions.map(action => action.label).join(" ");
  assert.doesNotMatch(actions, /Published content|AI triage|Pharmacy/);
  assert.match(actions, /Add farm|Notifications/);
});

test("a stale edit form cannot submit its values to another farm", async () => {
  const writes: { path: string; body: unknown }[] = [];
  const farms = [
    { id: "one", name: "First farm", district: "Dhaka", address: "First address", areaAcres: "1", version: 1 },
    { id: "two", name: "Second farm", district: "Rangpur", address: "Second address", areaAcres: "2", version: 2 },
  ];
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    if (path === "/me") return profile as T;
    if (request?.method === "PATCH") {
      writes.push({ path, body: request.body });
      return {} as T;
    }
    return { items: path.startsWith("/farms?") ? farms : [], nextCursor: null } as T;
  };
  const workspace = new CareWorkspace(transport, () => "farm-update", () => {});
  await workspace.home();
  workspace.view.cards[0]!.actions.find(a => a.label.includes("Edit farm"))!.run();
  await new Promise(resolve => setImmediate(resolve));
  const first = workspace.view.form!;
  workspace.dismiss();
  workspace.view.cards[1]!.actions.find(a => a.label.includes("Edit farm"))!.run();
  await new Promise(resolve => setImmediate(resolve));
  const second = workspace.view.form!;
  assert.notEqual(first.id, second.id);
  assert.match(second.title, /Second farm/);
  const draft = (form: typeof second) => Object.fromEntries(form.fields.map(field => [field.key, field.value]));
  await workspace.submit({ ...draft(first), name: "Old edit" }, first.id);
  assert.deepEqual(writes, []);
  await workspace.submit({ ...draft(second), name: "Updated second farm" }, second.id);
  assert.deepEqual(writes, [{
    path: "/farms/two",
    body: { name: "Updated second farm", district: "Rangpur", address: "Second address", areaAcres: "2" },
  }]);
});

test("a veterinarian must confirm the named appointment and selected decision", async () => {
  const decisions: unknown[] = [];
  const appointment = {
    id: "visit", animalId: "animal", animal: { name: "Maya", tag: "PAL-01" },
    farmerId: "farmer", farmer: { displayName: "Jamal" }, vetId: profile.userId,
    startsAt: "2026-12-30T03:00:00Z", status: "REQUESTED", version: 1,
  };
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    if (path === "/me") return { ...profile, memberships: [{ role: "VET", organizationId: "clinic" }] } as T;
    if (path === "/appointments/visit/decision") {
      decisions.push(request?.body);
      return {} as T;
    }
    return { items: path.startsWith("/appointments?") ? [appointment] : [], nextCursor: null } as T;
  };
  const workspace = new CareWorkspace(transport, () => "visit-decision", () => {});
  await workspace.home();
  workspace.view.cards[0]!.actions.find(action => action.label === "Reject appointment")!.run();
  await new Promise(resolve => setImmediate(resolve));
  const form = workspace.view.form!;
  assert.match(form.title, /Reject appointment.*Maya · PAL-01.*Jamal.*Dhaka/);
  await workspace.submit({ note: "Please choose another time" }, form.id);
  assert.deepEqual(decisions, []);
  await workspace.submit({ note: "Please choose another time", confirm: "true" }, form.id);
  assert.deepEqual(decisions, [{ decision: "reject", note: "Please choose another time" }]);
});

test("sensor passport pairs with a one-time code and renders only readings returned by the API", async () => {
  const deviceId = "50000000-0000-4000-8000-000000000042";
  const animalId = "animal-with-sensor";
  const pairingCode = "a".repeat(64);
  let paired = false;
  let view: CareView;
  const transport: CareTransport = async <T>(path: string, command?: CareRequest) => {
    if (path === "/me") return { ...profile, features: { telemetry: true } } as T;
    if (path === "/alerts") return { items: [{ id: "alert", title: "Sensor battery low", summary: "Check the battery",
      status: "OPEN", createdAt: "2026-12-27T09:00:00Z", version: 1,
      animal: { id: animalId, name: "Maya", tag: "PAL-314" } }], nextCursor: null } as T;
    if (path === `/animals/${animalId}/device-bindings`) {
      assert.equal(command?.method, "POST");
      assert.deepEqual(command?.body, { deviceId, provisioningSecret: pairingCode });
      paired = true;
      return { id: "binding" } as T;
    }
    assert.equal(path, `/animals/${animalId}/telemetry`);
    return paired ? { status: "CONNECTED", activeBinding: { id: "binding", lastObservedAt: "2026-12-27T09:00:00Z",
      device: { serialNumber: "PAL-42", reportingIntervalSeconds: 60 } }, sampleCount: 3, missingSampleRatio: 0.25,
      items: [{ id: "sample", observedAt: "2026-12-27T09:00:00Z", temperatureC: "37.14", heartRateBpm: 83, activityIndex: 21, batteryPct: 46 }] } as T
      : { status: "UNPAIRED", activeBinding: null, items: [] } as T;
  };
  const workspace = new CareWorkspace(transport, () => "sensor-test-command", v => { view = v; });
  await workspace.animalSensor(animalId, "Maya");
  assert.match(view!.cards[0]!.title, /No sensor paired/);
  view!.actions.find(action => action.label.includes("Pair sensor"))!.run();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(view!.form?.fields.find(field => field.key === "pairingCode")?.type, "secret");
  await workspace.submit({ deviceId, pairingCode });
  assert.match(view!.cards[0]!.lines.join(" "), /PAL-42.*Missed intervals 25%/);
  assert.match(view!.cards[1]!.lines.join(" "), /37\.14 °C.*46%/);
  assert.equal(view!.form, null);
  await workspace.sensorAlerts();
  assert.ok(view!.cards[0]!.lines.includes("Maya · PAL-314"));
  view!.cards[0]!.actions.find(action => action.label.includes("Animal sensor"))!.run();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(view!.title, /Maya.*Sensor/);
});
test("account changes invalidate workspace before a write and background clear fences pending reads", async () => {
  const fx = fixture();
  await fx.workspace.act(() => fx.workspace.home());
  fx.setIdentity();
  await fx.workspace.act(() => fx.workspace.home());
  assert.equal(fx.view.profile, null);
  assert.equal(fx.view.cards.length, 0);
  let release: ((v: unknown) => void) | undefined;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  const transport: CareTransport = async <T>() => pending as Promise<T>;
  const workspace = new CareWorkspace(
    transport,
    () => "command-key",
    () => {},
  );
  const loading = workspace.act(() => workspace.home());
  workspace.clear();
  release!(profile);
  await loading;
  assert.equal(workspace.view.profile, null);
  assert.equal(workspace.view.busy, false);
});
test("care refresh reads the active list again and leaves an open form alone", async () => {
  const calls: string[] = [];
  const farm = { id: "farm", name: "Original name", district: "Dhaka", address: "Private", areaAcres: "1", version: 1 };
  const transport: CareTransport = async <T>(path: string) => {
    calls.push(path);
    if (path === "/me") return profile as T;
    return { items: path.startsWith("/farms?") ? [{ ...farm }] : [], nextCursor: null } as T;
  };
  const workspace = new CareWorkspace(transport, () => "synthetic-key", () => {});
  await workspace.act(() => workspace.home("animals"));
  assert.equal(workspace.view.cards[0]?.title, "Original name");
  farm.name = "Updated on another client";
  await workspace.refresh();
  assert.equal(workspace.view.section, "animals");
  assert.equal(workspace.view.cards[0]?.title, farm.name);
  assert.ok(calls.every((path) => !path.startsWith("/appointments")));

  workspace.view.actions.find((action) => action.label.includes("Add farm"))!.run();
  await new Promise((resolve) => setImmediate(resolve));
  const before = calls.length;
  await workspace.refresh();
  assert.equal(calls.length, before);
  assert.ok(workspace.view.form);
});
test("care base64 is portable and errors distinguish stale data from a disabled pilot", () => {
  for (const text of ["", "a", "ab", "abc", "hello"])
    assert.equal(
      careBase64(new TextEncoder().encode(text)),
      Buffer.from(text).toString("base64"),
    );
  assert.match(new CareFailure(409).message, /Refresh/);
  assert.match(new CareFailure(503).message, /not enabled/);
});

test("care workspace loads notifications, updates notify-v1 preferences, and marks adherence", async () => {
  const unreadId = "00000000-0000-4000-8000-000000000101";
  const reminderId = "00000000-0000-4000-8000-000000000201";
  const calls: { path: string; method?: string; version?: number; body?: unknown }[] = [];
  let prefs = {
    inAppEnabled: true,
    smsEnabled: true,
    pushEnabled: false,
    consentVersion: "notify-v1",
    version: 1,
  };
  let readAt: string | null = null;
  let lastAdherence: { localDate: string; status: "taken" | "skipped" } | null = null;

  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    calls.push({ path, method: request?.method, version: request?.version, body: request?.body });
    if (path === "/me") return profile as T;
    if (path.startsWith("/notifications?")) {
      return {
        items: [
          {
            id: unreadId,
            topic: "REMINDER_DUE",
            category: "reminder",
            title: "Treatment reminder due",
            body: "Open Palito to review your due reminder.",
            linkKind: "reminder",
            linkId: reminderId,
            readAt,
            createdAt: "2026-11-15T10:00:00.000Z",
          },
        ],
        unreadCount: readAt ? 0 : 1,
        nextCursor: null,
      } as T;
    }
    if (path === "/notifications/read" && request?.method === "POST") {
      readAt = "2026-11-15T10:05:00.000Z";
      return { updated: 1 } as T;
    }
    if (path === "/me/notification-preferences" && !request?.method) {
      return prefs as T;
    }
    if (path === "/me/notification-preferences" && request?.method === "PATCH") {
      prefs = { ...(request.body as typeof prefs), version: prefs.version + 1 };
      return prefs as T;
    }
    if (path.startsWith("/animals?")) {
      return { items: [{ id: "animal-1", name: "Lal", tag: "TAG-1" }], nextCursor: null } as T;
    }
    if (path.startsWith("/reminders?") && !request?.method) {
      return {
        items: [
          {
            id: reminderId,
            animalId: "animal-1",
            title: "Morning vitamin dose",
            dueAt: "2026-11-15T08:00:00.000Z",
            status: "OPEN",
            adherenceEvents: lastAdherence ? [lastAdherence] : [],
          },
        ],
        nextCursor: null,
      } as T;
    }
    if (path === `/reminders/${reminderId}/adherence-events` && request?.method === "POST") {
      lastAdherence = request.body as typeof lastAdherence;
      return { id: "adh-1", ...lastAdherence } as T;
    }
    return { items: [], nextCursor: null } as T;
  };

  const workspace = new CareWorkspace(transport, () => `cmd-${calls.length}`, () => {});
  await workspace.act(() => workspace.home());
  workspace.view.actions.find((a) => a.label.includes("Notifications"))!.run();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.match(workspace.view.title, /1 unread/);
  workspace.view.actions.find((a) => a.label === "Mark all read")!.run();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.match(workspace.view.title, /0 unread/);

  await workspace.act(() => workspace.preferencesForm());
  assert.ok(workspace.view.form);
  assert.deepEqual(workspace.view.form.fields.map(field => field.key), ["inAppEnabled"]);
  await workspace.submit({ inAppEnabled: "true" });
  const patchCall = calls.find((c) => c.path === "/me/notification-preferences" && c.method === "PATCH");
  assert.ok(patchCall);
  assert.equal(patchCall.version, 1);
  assert.deepEqual(patchCall.body, {
    inAppEnabled: true,
    smsEnabled: true,
    pushEnabled: false,
    consentVersion: "notify-v1",
  });

  await workspace.act(() => workspace.home());
  const reminderCard = workspace.view.cards.find((c) => c.id === reminderId);
  assert.ok(reminderCard);
  assert.match(reminderCard.title, /Lal · TAG-1/);
  reminderCard.actions.find((a) => a.label === "Taken today")!.run();
  await new Promise((r) => setImmediate(r));
  assert.match(workspace.view.form!.title, /Taken today · Lal · TAG-1/);
  await workspace.submit({ confirm: "false" });
  assert.equal(lastAdherence, null);
  await workspace.submit({ confirm: "true" });
  assert.ok(calls.some((c) => c.path === `/reminders/${reminderId}/adherence-events` && c.method === "POST"));
  assert.ok(!workspace.view.cards.find(c => c.id === reminderId)!.actions.some(a => a.label.endsWith("today")));
});

test("care workspace loads M8 published content, submits bounded AI triage, and views pharmacy catalog", async () => {
  const calls: { path: string; method?: string; body?: unknown }[] = [];
  const animalId = "00000000-0000-4000-8000-000000000301";
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    calls.push({ path, method: request?.method, body: request?.body });
    if (path === "/me") return { ...profile, features: { extensionsSandbox: true } } as T;
    if (path.startsWith("/animals?")) {
      return {
        items: [{ id: animalId, name: "Lal", tag: "TAG-1", species: "cattle", status: "ACTIVE", weightKg: "250" }],
        nextCursor: null,
      } as T;
    }
    if (path.startsWith("/content?")) {
      return {
        items: [
          {
            id: "c1",
            slug: "heat-care",
            titleBn: "গরমে যত্ন",
            titleEn: "Summer Care",
            bodyBn: "পর্যাপ্ত পানি দিন।",
            bodyEn: "Ensure cool shade and water.",
            category: "HEALTH",
          },
        ],
        nextCursor: null,
      } as T;
    }
    if (path === "/ai/requests" && request?.method === "POST") {
      return {
        guidanceText: "Observe temperature and book a vet consultation.",
        uncertaintyNote: "Sandbox advisory only.",
      } as T;
    }
    if (path.startsWith("/products?")) {
      return {
        items: [
          {
            id: "p1",
            sku: "SKU-1",
            nameBn: "ওআরএস",
            nameEn: "Oral Rehydration",
            category: "SUPPLEMENT",
            requiresPrescription: false,
            unitPriceMinor: "5000",
            stockQuantity: 15,
          },
        ],
        nextCursor: null,
      } as T;
    }
    return { items: [], nextCursor: null } as T;
  };

  let seq = 0;
  const workspace = new CareWorkspace(transport, () => `m8-${++seq}`, () => {});
  await workspace.act(() => workspace.home());
  workspace.view.actions.find((a) => a.label.includes("Published content"))!.run();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.match(workspace.view.title, /Published educational content/);
  assert.equal(workspace.view.cards.length, 1);

  await workspace.act(() => workspace.home());
  workspace.view.actions.find((a) => a.label.includes("Pharmacy"))!.run();
  await new Promise((r) => setImmediate(r));
  await new Promise((r) => setImmediate(r));
  assert.match(workspace.view.title, /Verified veterinary pharmacy/);

  await workspace.act(() => workspace.home());
  workspace.view.actions.find((a) => a.label.includes("AI triage"))!.run();
  await new Promise((r) => setImmediate(r));
  await workspace.submit({
    animalId,
    modality: "TEXT",
    promptText: "Reduced appetite since morning",
  });
  assert.ok(calls.some((c) => c.path === "/ai/requests" && c.method === "POST"));
});

test("live veterinary advisory requires photo consent and refreshes a queued result from the server", async () => {
  const animalId = "00000000-0000-4000-8000-000000000301";
  const photoId = "00000000-0000-4000-8000-000000000401";
  const submitted: unknown[] = [];
  let status = "QUEUED";
  const item = () => ({
    id: "advisory", status, guidanceText: status === "QUEUED" ? "Waiting" : "Contact a veterinarian.",
    uncertaintyNote: "Advisory assistance.", createdAt: "2026-12-27T12:00:00Z",
  });
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    if (path === "/me") return { ...profile, locale: "en", features: { vetAdvisory: true } } as T;
    if (path.startsWith("/sync/revisions")) return { userId: profile.userId, access: "scope", revision: status } as T;
    if (path.startsWith("/animals?")) return {
      items: [{ id: animalId, name: "Lal", status: "ACTIVE", photoFileId: photoId }], nextCursor: null,
    } as T;
    if (path === "/ai/requests" && request?.method === "POST") {
      submitted.push(request.body);
      return item() as T;
    }
    if (path === "/ai/requests") return { items: submitted.length ? [item()] : [] } as T;
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new CareWorkspace(transport, () => "advisory-request-1", () => {});
  const settle = () => new Promise(resolve => setImmediate(resolve));
  await workspace.act(() => workspace.home());
  workspace.view.actions.find(action => action.label.includes("Veterinary advisory"))!.run();
  await settle();
  workspace.view.actions.find(action => action.label.includes("Use an animal photo"))!.run();
  await settle();
  await workspace.submit({ animalId, observations: "Reduced appetite", consent: "false" });
  assert.equal(submitted.length, 0);
  await workspace.submit({ animalId, observations: "Reduced appetite", consent: "true" });
  assert.deepEqual(submitted, [{
    animalId, modality: "PHOTO", promptText: "Reduced appetite", locale: "en",
    providerConsentVersion: "openai-advisory-v1", mediaFileId: photoId,
  }]);
  assert.match(workspace.view.cards[0]!.title, /Queued/);
  await workspace.sync(true);
  status = "COMPLETED";
  await workspace.sync();
  assert.match(workspace.view.cards[0]!.title, /Guidance ready/);
  assert.ok(workspace.view.actions.some(action => action.label.includes("Find a vet")));
});

test("video joins only an enabled appointment and is cleared when room authorization is withdrawn", async () => {
  const calls: string[] = [];
  const transport: CareTransport = async <T>(path: string, request?: CareRequest) => {
    calls.push(path);
    if (path === "/me") return { ...profile, features: { consultationVideo: true } } as T;
    if (path.startsWith("/appointments?")) return { items: [{
      id: "video-visit", animalId: "animal", farmerId: profile.userId, vetId: "vet", mode: "video",
      status: "ACCEPTED", reason: "Examine movement", startsAt: new Date().toISOString(),
    }], nextCursor: null } as T;
    if (path === "/consultations/video-visit/video" && request?.method === "POST") return {
      roomId: "room", serverUrl: "wss://local-fixture.livekit.cloud", token: "fixture-token",
      closesAt: new Date(Date.now() + 60_000).toISOString(),
    } as T;
    if (path === "/consultations/video-visit/video/room") throw new CareFailure(403);
    return { items: [], nextCursor: null } as T;
  };
  const workspace = new CareWorkspace(transport, () => "video-test-key", () => {});
  await workspace.home();
  workspace.view.cards[0]!.actions.find(action => action.label.includes("Join video consultation"))!.run();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(workspace.view.videoCall?.roomId, "room");
  const stop = workspace.watchVideoAccess(workspace.view.videoCall!);
  await new Promise(resolve => setImmediate(resolve));
  stop();
  assert.ok(calls.includes("/consultations/video-visit/video/room"));
  assert.equal(workspace.view.videoCall, null);
  assert.match(workspace.view.notice, /Video access ended/);
});
