import { expect, jest, test } from "@jest/globals";
import { render, waitFor } from "@testing-library/react-native";
import NotificationEntry from "../notification-entry.native";

function response(identifier: string, route: string) {
  return {
    notification: {
      request: {
        identifier,
        content: { data: { route, linkId: "untrusted", url: "/admin" } },
      },
    },
  };
}

const mockCold = response("first", "inbox");
const mockPush = jest.fn();
const mockClear = jest.fn();
const mockRemove = jest.fn();
let mockReceive: (value: typeof mockCold) => void;

jest.mock("expo-router", () => ({ router: { push: (path: string) => mockPush(path) } }));
jest.mock("../load-notifications.native", () => ({
  loadNotifications: async () => ({
    setNotificationHandler: jest.fn(),
    getLastNotificationResponse: () => mockCold,
    clearLastNotificationResponse: mockClear,
    addNotificationResponseReceivedListener: (listener: typeof mockReceive) => {
      mockReceive = listener;
      return { remove: mockRemove };
    },
  }),
}));

test("cold and active push responses open only the inbox and cannot replay on unmount", async () => {
  const nativeEnabled = process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED;
  const pushEnabled = process.env.EXPO_PUBLIC_PUSH_ENABLED;
  process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED = "true";
  process.env.EXPO_PUBLIC_PUSH_ENABLED = "true";
  try {
    const view = await render(<NotificationEntry />);
    await waitFor(() => expect(mockPush).toHaveBeenCalledTimes(1));
    mockReceive(mockCold);
    mockReceive(response("other", "/admin"));
    expect(mockPush.mock.calls).toEqual([["/inbox"]]);
    mockReceive(response("second", "inbox"));
    await view.unmount();
    expect(mockRemove).toHaveBeenCalledTimes(1);
    mockReceive(response("late", "inbox"));
    expect(mockPush.mock.calls).toEqual([["/inbox"], ["/inbox"]]);
    expect(mockClear).toHaveBeenCalledTimes(2);
  } finally {
    if (nativeEnabled === undefined) delete process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED;
    else process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED = nativeEnabled;
    if (pushEnabled === undefined) delete process.env.EXPO_PUBLIC_PUSH_ENABLED;
    else process.env.EXPO_PUBLIC_PUSH_ENABLED = pushEnabled;
  }
});
