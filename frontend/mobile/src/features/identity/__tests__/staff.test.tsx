import { afterEach, expect, jest, test } from "@jest/globals";
import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import StaffScreen from "../staff-enabled.native";

const mockReplace = jest.fn();
const mockVerify = jest.fn(async () => "challenge");
const mockResolve = jest.fn(async (_assertion: unknown) => undefined);
const originalFetch = globalThis.fetch;

jest.mock("expo-router", () => ({ useRouter: () => ({ replace: mockReplace }) }));
jest.mock("@react-native-firebase/auth", () => ({
  getAuth: () => ({ currentUser: { uid: "staff", getIdToken: async () => "synthetic-token" } }),
  signInWithEmailAndPassword: async () => { throw { code: "auth/multi-factor-auth-required" }; },
  getMultiFactorResolver: () => ({
    hints: [{ factorId: "phone" }], session: {}, resolveSignIn: mockResolve,
  }),
  PhoneAuthProvider: class {
    verifyPhoneNumber = mockVerify;
    static credential(id: string, code: string) { return { id, code }; }
  },
  PhoneMultiFactorGenerator: { assertion: (credential: unknown) => credential },
}));

afterEach(() => {
  Object.defineProperty(globalThis, "fetch", { writable: true, configurable: true, value: originalFetch });
  delete process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED;
  delete process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
});

test("staff phone challenge gates profile access and an inactive membership stays signed out of the staff workspace", async () => {
  process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED = "true";
  process.env.EXPO_PUBLIC_PALITO_API_ORIGIN = "https://api.palito.test";
  let approved = false;
  Object.defineProperty(globalThis, "fetch", { writable: true, configurable: true, value: jest.fn(async () => ({
    ok: true, json: async () => ({ memberships: approved ? [{ role: "VET" }] : [] }),
  })) });
  await render(<StaffScreen />);
  expect(screen.queryByLabelText("SMS code")).toBeNull();
  expect(screen.queryByLabelText("Invitation token")).toBeNull();
  await fireEvent.changeText(screen.getByLabelText("Email"), "staff@example.test");
  await fireEvent.changeText(screen.getByLabelText("Password"), "local-only");
  await fireEvent.press(screen.getByText("Sign in"));
  await fireEvent.changeText(await screen.findByLabelText("SMS code"), "০১২৩৪৫");
  expect(screen.queryByLabelText("Password")).toBeNull();
  expect(screen.queryByText("Open staff session")).toBeNull();
  await fireEvent.press(screen.getByText("Verify MFA code"));
  await waitFor(() => expect(mockResolve).toHaveBeenCalledWith({ id: "challenge", code: "012345" }));
  await fireEvent.press(await screen.findByText("Open staff session"));
  expect(await screen.findByText(/check staff approval/)).toBeTruthy();
  expect(mockReplace).not.toHaveBeenCalled();
  approved = true;
  await fireEvent.press(screen.getByText("Open staff session"));
  await waitFor(() => expect(mockReplace).toHaveBeenCalledWith("/identity"));
});
