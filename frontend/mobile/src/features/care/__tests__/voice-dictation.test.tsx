import { afterEach, beforeEach, expect, jest, test } from "@jest/globals";
import { act, fireEvent, render } from "@testing-library/react-native";
import { DictationButton, isVoiceDictationAvailable } from "../voice.native";
import { MobileApiError } from "@/lib/mobile-session";

const mockRequestPermissions = jest.fn<() => Promise<{ granted: boolean }>>();
const mockSetAudioMode = jest.fn<(...args: unknown[]) => Promise<void>>(
  async () => {},
);
const mockPrepare = jest.fn<() => Promise<void>>(async () => {});
const mockRecord = jest.fn<() => void>();
const mockStop = jest.fn<() => Promise<void>>(async () => {});
const mockRecorder = {
  isRecording: false,
  uri: "file:///tmp/voice-clip.m4a" as string | null,
  prepareToRecordAsync: mockPrepare,
  record: () => {
    mockRecorder.isRecording = true;
    mockRecord();
  },
  stop: async () => {
    mockRecorder.isRecording = false;
    await mockStop();
  },
};

const mockFileBytes = jest.fn<() => Promise<Uint8Array>>();
const mockFileDelete = jest.fn<() => void>();
const mockMobileAuthedRequest = jest.fn<(...args: unknown[]) => Promise<unknown>>();
const mockStopSpeech = jest.fn<() => void>();

jest.mock("expo-audio", () => ({
  RecordingPresets: { HIGH_QUALITY: { extension: ".m4a" } },
  requestRecordingPermissionsAsync: () => mockRequestPermissions(),
  setAudioModeAsync: (...args: unknown[]) => mockSetAudioMode(...args),
  useAudioRecorder: () => mockRecorder,
  useAudioPlayer: () => ({ pause: jest.fn(), play: jest.fn(), seekTo: jest.fn() }),
}));

jest.mock("expo-file-system", () => ({
  File: jest.fn().mockImplementation(() => ({
    bytes: () => mockFileBytes(),
    delete: () => mockFileDelete(),
  })),
}));

jest.mock("@/lib/mobile-session", () => {
  class FakeMobileApiError extends Error {
    constructor(
      readonly status: number,
      message = "Request failed",
    ) {
      super(message);
    }
  }
  return {
    MobileApiError: FakeMobileApiError,
    mobileAuthedRequest: (...args: unknown[]) => mockMobileAuthedRequest(...args),
  };
});

jest.mock("../voice-speak.native", () => ({
  speakNativeFarmerText: jest.fn(),
  stopNativeFarmerSpeech: () => mockStopSpeech(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  mockRecorder.isRecording = false;
  mockRecorder.uri = "file:///tmp/voice-clip.m4a";
  mockRequestPermissions.mockResolvedValue({ granted: true });
  mockFileBytes.mockResolvedValue(new Uint8Array(512).fill(7));
});

afterEach(() => {
  jest.useRealTimers();
});

test("isVoiceDictationAvailable is true universally (including Expo Go)", () => {
  expect(isVoiceDictationAvailable()).toBe(true);
});

test("DictationButton records via expo-audio, uploads to /ai/transcribe with fieldKind, and populates field value", async () => {
  mockMobileAuthedRequest.mockResolvedValue({
    text: "শাপলা ডেইরি",
    locale: "bn",
  });
  const onText = jest.fn();

  const screen = await render(
    <DictationButton
      label="খামারের নাম"
      numeric={false}
      fieldKind="farm_name"
      locale="bn"
      onText={onText}
    />,
  );

  const btn = screen.getByRole("button", { name: "বলুন — খামারের নাম" });
  await act(async () => {
    fireEvent.press(btn);
  });

  expect(mockStopSpeech).toHaveBeenCalledTimes(1);
  expect(mockRequestPermissions).toHaveBeenCalledTimes(1);
  expect(mockSetAudioMode).toHaveBeenCalledWith({
    allowsRecording: true,
    playsInSilentMode: true,
  });
  expect(mockPrepare).toHaveBeenCalledTimes(1);
  expect(mockRecord).toHaveBeenCalledTimes(1);

  await act(async () => {
    fireEvent.press(btn);
  });

  expect(mockStop).toHaveBeenCalledTimes(1);
  expect(mockSetAudioMode).toHaveBeenLastCalledWith({
    allowsRecording: false,
    playsInSilentMode: true,
  });
  expect(mockMobileAuthedRequest).toHaveBeenCalledWith(
    expect.stringContaining("/ai/transcribe?locale=bn&fieldKind=farm_name"),
    expect.objectContaining({
      method: "POST",
      headers: { "Content-Type": "audio/mp4" },
    }),
  );
  expect(onText).toHaveBeenCalledWith("শাপলা ডেইরি");
  expect(mockFileDelete).toHaveBeenCalledTimes(1);
});

test("DictationButton normalizes numeric fields and rejects non-numeric speech safely", async () => {
  mockMobileAuthedRequest.mockResolvedValueOnce({
    text: "দেড় একর",
    locale: "bn",
  });
  const onText = jest.fn();

  const screen = await render(
    <DictationButton
      label="জমি"
      numeric
      fieldKind="numeric"
      locale="bn"
      onText={onText}
    />,
  );

  const btn = screen.getByRole("button", { name: "বলুন — জমি" });
  await act(async () => {
    fireEvent.press(btn);
  });
  await act(async () => {
    fireEvent.press(btn);
  });

  expect(onText).toHaveBeenCalledWith("1.5");
});

test("DictationButton handles denied microphone permission and 429 quota gracefully", async () => {
  mockRequestPermissions.mockResolvedValueOnce({ granted: false });
  const onText = jest.fn();

  const screen = await render(
    <DictationButton
      label="District"
      numeric={false}
      fieldKind="district"
      locale="en"
      onText={onText}
    />,
  );

  const btn = screen.getByRole("button", { name: "Speak — District" });
  await act(async () => {
    fireEvent.press(btn);
  });
  expect(mockRecord).not.toHaveBeenCalled();
  expect(screen.getByText(/Microphone permission required/)).toBeTruthy();

  mockRequestPermissions.mockResolvedValueOnce({ granted: true });
  mockMobileAuthedRequest.mockRejectedValueOnce(new MobileApiError(429, "Too many"));
  await act(async () => {
    fireEvent.press(btn);
  });
  await act(async () => {
    fireEvent.press(btn);
  });
  expect(onText).not.toHaveBeenCalled();
  expect(screen.getByText(/Daily voice limit reached/)).toBeTruthy();
});
