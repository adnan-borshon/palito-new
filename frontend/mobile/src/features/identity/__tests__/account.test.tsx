import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import AccountSecurity from "../account-enabled.native";

const mockAuth = { currentUser: { uid: "owner", getIdToken: async () => "fresh-token" } };
const mockChallenge = jest.fn(async (_auth: unknown, _number: string) => ({ verificationId: "challenge" }));
const mockUpdate = jest.fn(async (_user: unknown, _credential: unknown) => undefined);
const mockClear = jest.fn(async (_auth: unknown) => undefined);
const originalFetch = globalThis.fetch;

jest.mock("expo-router", () => ({ Link: "Text" }));
jest.mock("@react-native-firebase/auth", () => ({
  getAuth: () => mockAuth,
  verifyPhoneNumber: (auth: unknown, phone: string) => mockChallenge(auth, phone),
  updatePhoneNumber: (user: unknown, credential: unknown) => mockUpdate(user, credential),
  signOut: (auth: unknown) => mockClear(auth),
  PhoneAuthProvider: { credential: (id: string, code: string) => ({ id, code }) },
}));

beforeEach(() => {
  jest.clearAllMocks();
  process.env.EXPO_PUBLIC_PALITO_API_ORIGIN = "https://api.palito.test";
  mockAuth.currentUser.uid = "owner";
  Object.defineProperty(globalThis, "fetch", { configurable: true, writable: true,
    value: jest.fn(async () => ({ ok: true })) });
});

afterEach(() => {
  Object.defineProperty(globalThis, "fetch", { configurable: true, writable: true, value: originalFetch });
  delete process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
});

async function changePhone() {
  await render(<AccountSecurity />);
  await fireEvent.press(screen.getByText("Change phone number"));
  await fireEvent.changeText(screen.getByLabelText("New phone"), "০১৭০০০০০০৮৯");
  await fireEvent.press(screen.getByText("Send verification code"));
  await fireEvent.changeText(await screen.findByLabelText("SMS code"), "০১২৩৪৫");
  expect(screen.queryByLabelText("New phone")).toBeNull();
  expect(mockChallenge).toHaveBeenCalledWith(mockAuth, "+8801700000089");
}

test("the new phone is checked twice and synchronized before native sign-out", async () => {
  await changePhone();
  await fireEvent.press(screen.getByRole("button", { name: "Confirm phone change and revoke sessions" }));
  await screen.findByText("Contact updated. All devices must sign in again.");
  expect(mockUpdate).toHaveBeenCalledWith(mockAuth.currentUser, { id: "challenge", code: "012345" });
  const calls = jest.mocked(globalThis.fetch).mock.calls;
  expect(calls.map(([url]) => new URL(String(url)).pathname)).toEqual([
    "/api/v1/me/contact-check", "/api/v1/me/contact-check", "/api/v1/me/verified-contact",
  ]);
  expect(mockClear).toHaveBeenCalledTimes(1);
});

test("switching accounts during verification blocks a contact change", async () => {
  await changePhone();
  mockAuth.currentUser.uid = "different";
  await fireEvent.press(screen.getByRole("button", { name: "Confirm phone change and revoke sessions" }));
  await waitFor(() => expect(screen.getByText(/sign in again with the account/)).toBeTruthy());
  expect(mockUpdate).not.toHaveBeenCalled();
  expect(mockClear).not.toHaveBeenCalled();
  expect(globalThis.fetch).toHaveBeenCalledTimes(1);
});
