import { test, expect, jest, beforeEach, afterEach } from "@jest/globals";
import {
  act,
  render,
  screen,
  waitFor,
  fireEvent,
} from "@testing-library/react-native";
import CareScreen from "../screen-enabled.native";
import Disabled from "../screen.native";
const mockAuth: {
  currentUser: { uid: string; getIdToken: () => Promise<string> } | null;
} = { currentUser: null };
let mockAuthListener: (() => void) | undefined;
jest.mock("@react-native-firebase/auth", () => ({
  getAuth: () => mockAuth,
  onAuthStateChanged: (_a: unknown, cb: () => void) => {
    mockAuthListener = cb;
    cb();
    return () => {
      mockAuthListener = undefined;
    };
  },
}));
jest.mock("expo-router", () => ({
  Link: "Text",
  useLocalSearchParams: () => ({}),
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));
jest.mock("expo-crypto", () => ({
  randomUUID: () => "synthetic-care-command-key",
}));
jest.mock("expo-image-picker", () => ({ launchImageLibraryAsync: jest.fn() }));
jest.mock("expo-file-system", () => ({ File: jest.fn() }));
const originalFetch = globalThis.fetch;
const profile = {
  userId: "farmer",
  displayName: "Farmer",
  locale: "en" as "bn" | "en",
  features: { appointmentBooking: false },
  memberships: [] as { role: string }[],
};
const appointments: Record<string, unknown>[] = [];
const writes: { path: string; body: unknown }[] = [];
const farms: { id: string; name: string; district: string; address: string; areaAcres: string; version: number }[] = [];
let revision = "initial";
beforeEach(() => {
  process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED = "true";
  process.env.EXPO_PUBLIC_PALITO_API_ORIGIN = "https://api.palito.test";
  profile.userId = "farmer";
  profile.locale = "en";
  profile.features.appointmentBooking = false;
  profile.memberships = [];
  appointments.length = 0;
  writes.length = 0;
  farms.length = 0;
  revision = 'initial';
  mockAuth.currentUser = {
    uid: "farmer",
    getIdToken: async () => "synthetic-sdk-token",
  };
  Object.defineProperty(globalThis, "fetch", {
    writable: true,
    configurable: true,
    value: jest.fn(async (input: unknown, init?: RequestInit) => {
      const path = String(input).split("/api/v1")[1]!;
      let value: unknown = { items: [], nextCursor: null };
      if (path === "/me") value = profile;
      else if (path === "/vets/me/availability") value = { version: 3, items: [
        { id: "reserved", startsAt: new Date(Date.now() + 3600000).toISOString(), status: "BOOKED" },
      ] };
      else if (path === "/admin/system-health")
        value = {
          deploymentTier: "test",
          workerEnabled: true,
          outbox: { pending: 2, processing: 1, completed: 14, deadLetter: 1, staleLeases: 3 },
        };
      else if (path.startsWith("/admin/users?"))
        value = {
          items: [
            { id: "u-farmer-01", displayName: "Rahim Farmer", status: "ACTIVE", memberships: [] },
            { id: "u-vet-02", displayName: "Dr. Karim", status: "SUSPENDED", memberships: [{ role: "VET", status: "ACTIVE" }] },
          ],
          nextCursor: null,
        };
      else if (path === "/staff/organizations")
        value = [{ id: "clinic-1", name: "Dhaka Vet Clinic", kind: "CLINIC" }];
      else if (path === "/staff/unlinked-farmers") value = [];
      else if (path === "/staff/farmer-activations") value = [{
        id: "activation", userId: "owner", displayName: "Farmer", phoneEnding: "4321",
        status: "PENDING", requestedByYou: false, caseReference: "SUP-123", expiresAt: "2026-12-31T00:00:00Z",
      }];
      else if (path === "/sync/revisions?workspace=care")
        value = { revision, userId: profile.userId, access: "same-scope" };
      else if (path.startsWith("/farms?"))
        value = { items: farms, nextCursor: null };
      else if (profile.features.appointmentBooking && path.startsWith("/animals?"))
        value = { items: [{ id: "cow", name: "Shapla", tag: "C-01", species: "cattle", status: "ACTIVE" }] };
      else if (path === "/animals/cow/urgent-slots")
        value = { windowMinutes: 15, items: [{ id: "time", vetName: "Local vet", district: "Dhaka",
          startsAt: new Date(Date.now() + 600_000).toISOString() }] };
      else if (path.startsWith("/appointments?"))
        value = { items: appointments, nextCursor: null };
      else if (path.startsWith("/prescriptions?"))
        value = {
          items: [{ id: "rx", animalName: "Synced cow", animalTag: "SYNC-01", signedAt: new Date().toISOString() }],
          nextCursor: null,
        };
      else if (path === "/prescriptions/rx")
        value = {
          id: "rx",
          advice: "Signed synthetic advice",
          signedAt: new Date().toISOString(),
          items: [
            {
              medicineName: "Synthetic item",
              dose: "Synthetic dose",
              frequency: "Synthetic frequency",
              days: 1,
            },
          ],
        };
      if (init?.method && init.method !== "GET") {
        writes.push({ path, body: JSON.parse(String(init.body)) });
        value = { id: "new", version: 2, prescriptionId: "rx" };
        if (path === "/staff/farmer-activations/activation/approve")
          value = { activationCode: "private-activation", expiresAt: "2026-12-31T00:00:00Z" };
        if (path.includes("/consultations"))
          appointments[0]!.status = "IN_PROGRESS";
      }
      return { ok: true, json: async () => value };
    }),
  });
});
afterEach(() => {
  Object.defineProperty(globalThis, "fetch", {
    writable: true,
    configurable: true,
    value: originalFetch,
  });
  delete process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED;
  delete process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
});
test("bank staff can open the inbox and support without loading farm or finance data", async () => {
  profile.memberships = [{ role: "BANK_STAFF" }];
  await render(<CareScreen inboxOnly />);
  await screen.findByText(/No notifications yet/);
  expect(screen.queryByText(/Add farm/)).toBeNull();
  await fireEvent.press(screen.getByText(/Unread only/));
  await screen.findByText(/No unread messages/);
  await fireEvent.press(screen.getByText(/Help & support/));
  await screen.findByText(/No support requests yet/);
  await fireEvent.press(screen.getByText(/Back to inbox/));
  await screen.findByText(/No notifications yet/);
  const paths = jest.mocked(globalThis.fetch).mock.calls.map(([path]) => String(path));
  expect(paths.some(path => /\/(farms|animals|loans|appointments|policies)(\?|$)/.test(path))).toBe(false);
});

test("native support request needs consent before sending the message", async () => {
  await render(<CareScreen inboxOnly />);
  await fireEvent.press(await screen.findByText(/Help & support/));
  await fireEvent.press(await screen.findByText(/Request help/));
  await fireEvent.changeText(screen.getByLabelText(/Describe the issue/), "Help with settings");
  await fireEvent.press(screen.getByText("Save"));
  expect(writes).toEqual([]);
  await fireEvent(screen.getByLabelText(/Share with Palito administrators/), "valueChange", true);
  await fireEvent.press(screen.getByText("Save"));
  await waitFor(() => expect(writes).toEqual([{
    path: "/me/support-requests", body: { message: "Help with settings" },
  }]));
});

test("native care home keeps main features in side drawer instead of quick actions", async () => {
  await render(<CareScreen />);
  await screen.findByText(/Add farm/);
  expect(screen.queryByText(/Find a vet/i)).toBeNull();
  expect(screen.queryByText(/Help & support/i)).toBeNull();
  await fireEvent.press(screen.getByLabelText(/Open navigation menu/));
  expect(await screen.findByText(/Find a Vet/)).toBeTruthy();
});

test("native vet sees Clinical Desk tabs (without Farmer Herd tab) and adds Bangladesh visit times", async () => {
  profile.userId = "vet";
  profile.memberships = [{ role: "VET" }];
  mockAuth.currentUser = { uid: "vet", getIdToken: async () => "synthetic-sdk-token" };
  await render(<CareScreen />);
  expect(await screen.findByText("Triage & Requests")).toBeTruthy();
  expect(screen.queryByText(/Farms & Herd|Farms & animals/)).toBeNull();
  await fireEvent.press(screen.getByText("My Schedule"));
  expect((await screen.findAllByText("Booked")).length).toBeGreaterThan(0);
  expect(screen.queryByText(/Withdraw time/)).toBeNull();
  await fireEvent.press(screen.getByText(/Add visit times/));
  const day = new Date(Date.now() + 48 * 3600000).toISOString().slice(0, 10);
  await fireEvent.changeText(await screen.findByLabelText(/Date \(YYYY-MM-DD\)/), day);
  await fireEvent.changeText(screen.getByLabelText(/Bangladesh time/), "১৪:০০");
  await fireEvent.press(screen.getByLabelText(/Consecutive visits: 2 · 60 min/));
  await fireEvent(screen.getByLabelText(/Publish these times/), "valueChange", true);
  await fireEvent.press(screen.getByText("Save"));
  await waitFor(() => expect(writes).toEqual([{
    path: "/vets/me/availability",
    body: { action: "add", startsAt: [day + "T08:00:00.000Z", day + "T08:30:00.000Z"] },
  }]));
});

test("native urgent visit modal auto-selects single animal and confirms clinician and consent", async () => {
  profile.features.appointmentBooking = true;
  await render(<CareScreen />);
  await fireEvent.press(await screen.findByText("Urgent Visit"));
  await fireEvent.press(await screen.findByText("Local vet"));
  expect(await screen.findByText(/Shapla · C-01 · Local vet/)).toBeTruthy();
  await fireEvent.changeText(screen.getByLabelText("Urgent symptoms"), "Needs a visit");
  expect(writes).toEqual([]);
  await fireEvent(screen.getByLabelText(/I allow this assigned vet/), "valueChange", true);
  await fireEvent.press(screen.getByText("Confirm Urgent Visit"));
  await waitFor(() => expect(writes).toEqual([{
    path: "/appointments", body: { urgent: true, mode: "visit", animalId: "cow", slotId: "time",
      reason: "Needs a visit", consent: true, consentVersion: "care-v1" },
  }]));
});

test("native farmer form writes the real API and SDK sign-out discards private state", async () => {
  await render(<CareScreen />);
  await fireEvent.press(screen.getByText("Load / refresh care"));
  await waitFor(() => expect(screen.getAllByText("Farmer").length).toBeGreaterThan(0));
  await fireEvent.press(screen.getByText("Add farm"));
  await waitFor(() =>
    expect(screen.getByLabelText("Farm name")).toBeTruthy(),
  );
  for (const [label, value] of [
    ["Farm name", "Test farm"],
    ["District", "Dhaka"],
    ["Address", "Private address"],
    ["Area (acres)", "1.25"],
  ])
    await fireEvent.changeText(screen.getByLabelText(label!), value);
  await fireEvent.press(screen.getByText("Save"));
  await waitFor(() => expect(writes[0]?.path).toBe("/farms"));
  expect(writes[0]!.body).toEqual({
    name: "Test farm",
    district: "Dhaka",
    address: "Private address",
    areaAcres: "1.25",
  });
  mockAuth.currentUser = null;
  await act(async () => {
    mockAuthListener?.();
  });
  await waitFor(() => expect(screen.queryByText("Farmer")).toBeNull());
});
test("native verified-vet consultation form sends structured medicines and renders signed prescription", async () => {
  profile.userId = "vet";
  profile.memberships = [{ role: "VET" }];
  mockAuth.currentUser = {
    uid: "vet",
    getIdToken: async () => "synthetic-mfa-token",
  };
  appointments.push({
    id: "appointment",
    animalId: "animal",
    vetId: "vet",
    farmerId: "farmer",
    startsAt: new Date().toISOString(),
    mode: "visit",
    reason: "Synthetic",
    decisionNote: "",
    status: "IN_PROGRESS",
    version: 3,
  });
  await render(<CareScreen />);
  await fireEvent.press(screen.getByText("Load / refresh care"));
  await waitFor(() =>
    expect(screen.getByText("Sign consultation & prescription")).toBeTruthy(),
  );
  await fireEvent.press(screen.getByText("Sign consultation & prescription"));
  await waitFor(() =>
    expect(screen.getByLabelText("Clinical finding")).toBeTruthy(),
  );
  for (const [label, value] of [
    ["Clinical finding", "Synthetic finding"],
    ["Advice", "Signed synthetic advice"],
    ["Medicine 1 name", "Synthetic item"],
    ["Medicine 1 dose", "Synthetic dose"],
    ["Medicine 1 frequency", "Synthetic frequency"],
    ["Medicine 1 days", "1"],
  ])
    await fireEvent.changeText(screen.getByLabelText(label!), value);
  await fireEvent.press(screen.getByText("Save"));
  await waitFor(() =>
    expect(screen.getByText("Signed synthetic advice")).toBeTruthy(),
  );
  expect(writes[0]?.path).toBe("/consultations/appointment/completion");
  expect(writes[0]?.body).toMatchObject({
    medicines: [
      {
        name: "Synthetic item",
        dose: "Synthetic dose",
        frequency: "Synthetic frequency",
        days: 1,
      },
    ],
  });
});
test("native dashboard reads the signed prescription list through the authenticated API", async () => {
  await render(<CareScreen />);
  await waitFor(() => expect(screen.getByText("Farmer dashboard")).toBeTruthy());
  await fireEvent.press(screen.getByRole("tab", { name: "Prescriptions" }));
  await waitFor(() => expect(screen.getByText("Synced cow · SYNC-01")).toBeTruthy());
  expect(globalThis.fetch).toHaveBeenCalledWith(
    "https://api.palito.test/api/v1/prescriptions?limit=100",
    expect.objectContaining({
      headers: { Authorization: "Bearer synthetic-sdk-token" },
    }),
  );
  await fireEvent.press(screen.getByText("View signed prescription"));
  await waitFor(() => expect(screen.getByText("Signed synthetic advice")).toBeTruthy());
});
test("disabled native care never initializes provider transport", async () => {
  process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED = "false";
  await render(<Disabled />);
  expect(
    screen.getByText("Sign in on the Palito website to access this workspace."),
  ).toBeTruthy();
  expect(globalThis.fetch).not.toHaveBeenCalled();
});

test("native administration hides operational actions without an administrator session", async () => {
  await render(<CareScreen operations />);
  await waitFor(() => expect(screen.getByRole("alert")).toHaveTextContent(/সেশন বা অনুমতি যাচাই করুন|Check sign-in and access/));
  expect(screen.queryByRole("button", { name: /Users & access/ })).toBeNull();
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
  expect(globalThis.fetch).toHaveBeenCalledWith(
    "https://api.palito.test/api/v1/me",
    expect.objectContaining({ headers: { Authorization: "Bearer synthetic-sdk-token" } }),
  );
});

test("mobile activation requires a named support review and hides the returned code", async () => {
  profile.memberships = [{ role: "ADMIN" }];
  await render(<CareScreen operations />);
  await fireEvent.press(await screen.findByText(/Users & access/));
  await fireEvent.press(await screen.findByText("Farmer account activation"));
  await fireEvent.press(await screen.findByText("Approve farmer activation"));
  await screen.findByText(/Approve · Farmer · Phone ending 4321 · SUP-123/);
  expect(writes).toHaveLength(0);
  await fireEvent(screen.getByLabelText(/I checked the support case/), "valueChange", true);
  await fireEvent.press(screen.getByText("Save"));
  await screen.findByText("private-activation");
  expect(writes).toEqual([{ path: "/staff/farmer-activations/activation/approve", body: {} }]);
  await fireEvent.press(screen.getByText("Hide code"));
  expect(screen.queryByText("private-activation")).toBeNull();
});

test("mobile admin operations displays all 5 health metrics including Stale Leases, sub-view back navigation, and user filters", async () => {
  profile.memberships = [{ role: "ADMIN" }];
  await render(<CareScreen operations />);
  await screen.findByText("Stale Leases");
  expect(screen.getByText("Dead Letter")).toBeTruthy();
  expect(screen.getByText("3")).toBeTruthy();

  await fireEvent.press(await screen.findByText(/Users & access/));
  await screen.findByText("Rahim Farmer");
  expect(screen.getByText("Dr. Karim")).toBeTruthy();

  await fireEvent.press(screen.getByRole("button", { name: "Suspended" }));
  expect(screen.queryByText("Rahim Farmer")).toBeNull();
  expect(screen.getByText("Dr. Karim")).toBeTruthy();

  await fireEvent.press(screen.getByText("Staff organizations"));
  await screen.findByText("Dhaka Vet Clinic");
  expect(screen.getByText("Approve organization")).toBeTruthy();
  await fireEvent.press(screen.getByText("Back to users"));
  await screen.findByText("Rahim Farmer");
});

test("a failed sync locks native edits until the same account reconnects", async () => {
  jest.useFakeTimers();
  try {
    const view = await render(<CareScreen />);
    await screen.findAllByText("Farmer");
    await fireEvent.press(screen.getByText("Add farm"));
    const label = "Farm name";
    await fireEvent.changeText(screen.getByLabelText(label), "Unsubmitted name");
    jest.mocked(globalThis.fetch).mockRejectedValueOnce(new Error("Network unavailable"));
    await act(() => jest.advanceTimersByTimeAsync(3_000));
    expect(screen.getByText(/Sync paused/)).toBeTruthy();
    expect(screen.getByLabelText(label).props.editable).toBe(false);
    await act(() => jest.advanceTimersByTimeAsync(3_000));
    expect(screen.queryByText(/Sync paused/)).toBeNull();
    expect(screen.getByLabelText(label).props.editable).toBe(true);
    expect(screen.getByLabelText(label).props.value).toBe("Unsubmitted name");
    expect(writes).toHaveLength(0);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});

test("native foreground polling refreshes a remotely created farm", async () => {
  jest.useFakeTimers();
  try {
    const view = await render(<CareScreen />);
    await screen.findAllByText("Farmer");
    await act(() => jest.advanceTimersByTimeAsync(3_000));
    farms.push({ id: "remote", name: "Farm added on the web", district: "Dhaka", address: "Remote farm", areaAcres: "1", version: 1 });
    revision = "changed";
    await act(() => jest.advanceTimersByTimeAsync(3_000));

    expect(screen.getByText("Farm added on the web")).toBeTruthy();
    const requests = jest.mocked(globalThis.fetch).mock.calls;
    const probes = requests.filter(([url]) => String(url).endsWith("/sync/revisions?workspace=care"));
    expect(probes.length).toBeGreaterThan(0);
    expect(probes[0]?.[1]?.headers).toEqual(expect.objectContaining({ Authorization: "Bearer synthetic-sdk-token" }));
    expect(writes).toHaveLength(0);
    await view.unmount();
  } finally {
    jest.useRealTimers();
  }
});
