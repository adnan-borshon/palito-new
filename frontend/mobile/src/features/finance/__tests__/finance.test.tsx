import { test, expect, jest, beforeEach, afterEach } from "@jest/globals";
import {
  act,
  render,
  screen,
  waitFor,
  fireEvent,
} from "@testing-library/react-native";
import FinanceScreen from "../screen-enabled.native";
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
  useFocusEffect: (effect: () => void) =>
    jest.requireActual<typeof import("react")>("react").useEffect(effect, [effect]),
}));
jest.mock("expo-crypto", () => ({
  randomUUID: () => "synthetic-finance-command-key",
}));

const originalFetch = globalThis.fetch;
const profile = {
  userId: "farmer",
  displayName: "Farmer",
  locale: "en" as "bn" | "en",
  features: { financeSandbox: true },
  memberships: [] as { role: string }[],
};
const writes: { path: string; body: unknown }[] = [];

beforeEach(() => {
  process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED = "true";
  process.env.EXPO_PUBLIC_PALITO_API_ORIGIN = "https://api.palito.test";
  profile.userId = "farmer";
  profile.locale = "en";
  profile.memberships = [];
  writes.length = 0;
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
      else if (path === "/me/wallet") {
        value = {
          accountCode: "USER_WALLET:farmer",
          balanceMinor: "3500000",
          currency: "BDT",
          sandboxMode: true,
          withdrawable: false,
          disclosure:
            "Sandbox ledger preview only — no real-money transfer or withdrawal is enabled.",
          entries: [],
          paymentIntents: [],
        };
      } else if (path.startsWith("/animals?")) {
        value = { items: [{ id: "animal-1", name: "Maya", tag: "PAL-04", species: "cattle", status: "ACTIVE" }], nextCursor: null };
      } else if (path.startsWith("/insurers?")) {
        value = { items: [{ id: "insurer-1", name: "Insurer A" }], nextCursor: null };
      } else if (path.startsWith("/animals/animal-1/files?")) {
        value = { items: [{ id: "evidence-1", purpose: "clinical-evidence", createdAt: "2026-12-01T08:00:00Z" }], nextCursor: null };
      } else if (path.startsWith("/loans?")) {
        value = {
          items: [
            {
              id: "loan-1",
              quoteId: "quote-1",
              animalId: "animal-1",
              farmerId: "farmer",
              bankOrganizationId: "bank-1",
              purpose: "Dairy feed",
              repaymentSource: "Farm income",
              termVersion: "sandbox-v1",
              principalMinor: "3500000",
              totalPayableMinor: "3500000",
              totalRepayableMinor: "3500000",
              repaidMinor: "0",
              outstandingMinor: "3500000",
              termMonths: 3,
              currency: "BDT",
              status: "ACTIVE",
              decisionNote: "Approved in sandbox",
              version: 2,
              createdAt: new Date().toISOString(),
            },
          ],
          nextCursor: null,
        };
      }
      if (init?.method && init.method !== "GET") {
        writes.push({ path, body: JSON.parse(String(init.body)) });
        value = {
          paymentIntent: { id: "pi-1", status: "CONFIRMED" },
          loanStatus: "PAID",
          outstandingMinor: "0",
          repaidMinor: "3500000",
          allocations: [],
        };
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

test("native finance sandbox separates wallet & loans, converts BDT to poisha on repayment, and clears on sign-out", async () => {
  await render(<FinanceScreen />);
  await fireEvent.press(screen.getByText("Refresh financial services"));
  await waitFor(() => expect(screen.getAllByText("Farmer").length).toBeGreaterThan(0));
  expect(screen.getAllByText("BDT 35,000.00").length).toBeGreaterThan(0);
  await fireEvent.press(screen.getByRole("button", { name: "Loans" }));
  await fireEvent.press(await screen.findByText("Repay from sandbox wallet"));
  await waitFor(() =>
    expect(screen.getByLabelText("Amount (BDT) (<= 3500000)")).toBeTruthy(),
  );
  await fireEvent.press(screen.getByText("Submit"));
  expect(writes.length).toBe(0);
  await fireEvent.press(screen.getByRole("checkbox", { name: /Confirm repayment/ }));
  await fireEvent.press(screen.getByText("Submit"));
  await waitFor(() => expect(writes.length).toBe(1));
  expect(writes[0]).toEqual({
    path: "/loans/loan-1/repayment-intents",
    body: { amountMinor: "3500000", provider: "WALLET" },
  });
  mockAuth.currentUser = null;
  await act(async () => {
    mockAuthListener?.();
  });
  await waitFor(() => expect(screen.queryByText("Farmer")).toBeNull());
});

test("native policy enrollment converts whole BDT entry into exact integer poisha before consent", async () => {
  await render(<FinanceScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Insurance & Claims" }));
  await fireEvent.press(await screen.findByText(/Apply for policy/));
  await fireEvent.press(await screen.findByText("Choose this animal"));
  expect(await screen.findByRole("header", { name: /Apply for insurance · Maya · PAL-04/ })).toBeTruthy();
  await fireEvent.press(screen.getByRole("radio", { name: /Insurer A/ }));
  await fireEvent.changeText(screen.getByLabelText("Coverage amount (BDT)"), "60000");
  await fireEvent.changeText(screen.getByLabelText("Premium amount (BDT)"), "2000");
  await fireEvent.press(screen.getByRole("radio", { name: /Clinical evidence/ }));
  await fireEvent.press(screen.getByText("Submit"));
  expect(writes).toEqual([]);
  await fireEvent.press(screen.getByRole("checkbox", { name: /I agree/ }));
  await fireEvent.press(screen.getByText("Submit"));
  await waitFor(() => expect(writes).toEqual([{
    path: "/policies",
    body: { animalId: "animal-1", insurerOrganizationId: "insurer-1", evidenceFileId: "evidence-1",
      coverageMinor: "6000000", premiumMinor: "200000", termMonths: 6, consent: true, consentVersion: "ins-sandbox-v1" },
  }]));
});

test("native finance screen stays fail-closed when EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED is false", async () => {
  process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED = "false";
  await render(<Disabled />);
  expect(
    screen.getByText(/Financial services are unavailable/i),
  ).toBeTruthy();
});

test("native insurer has a named claims control after verified sign-in", async () => {
  profile.memberships = [{ role: "INSURER_STAFF" }];
  await render(<FinanceScreen />);
  await waitFor(() => expect(screen.getByRole("header", { name: /Insurer dashboard/ })).toBeTruthy());
  await fireEvent.press(screen.getByRole("button", { name: "Claims" }));
  await waitFor(() => expect(screen.getByRole("header", { name: /Insurer dashboard.*claims/ })).toBeTruthy());
  expect(globalThis.fetch).toHaveBeenCalledWith(
    "https://api.palito.test/api/v1/claims?limit=25",
    expect.objectContaining({ headers: { Authorization: "Bearer synthetic-sdk-token" } }),
  );
});
