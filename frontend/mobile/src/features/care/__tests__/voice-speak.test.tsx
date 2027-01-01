import { afterEach, beforeEach, expect, jest, test } from '@jest/globals';
import {
  speakNativeFarmerText,
  splitNativeSpeechChunks,
  stopNativeFarmerSpeech,
} from '../voice-speak.native';

const mockSetAudioMode = jest.fn<(...args: unknown[]) => Promise<void>>(async () => {});
const mockPlay = jest.fn<() => void>();
const mockPause = jest.fn<() => void>();
const mockRemove = jest.fn<() => void>();
let statusCallback:
  | ((status: { didJustFinish?: boolean; error?: string | null; playing?: boolean }) => void)
  | null = null;
const mockCreateAudioPlayer = jest.fn<(...args: unknown[]) => unknown>(() => ({
  play: mockPlay,
  pause: mockPause,
  remove: mockRemove,
  addListener: jest.fn((_event: string, cb: typeof statusCallback) => {
    statusCallback = cb;
    return { remove: jest.fn() };
  }),
}));

const mockSpeechStop = jest.fn<() => Promise<void>>(async () => {});
const mockSpeechSpeak = jest.fn<(chunk: string, opts?: { onDone?: () => void }) => void>();
const mockGetVoices = jest.fn<() => Promise<unknown[]>>(async () => []);

jest.mock('expo-audio', () => ({
  setAudioModeAsync: (...args: unknown[]) => mockSetAudioMode(...args),
  createAudioPlayer: (...args: unknown[]) => mockCreateAudioPlayer(...args),
}));

jest.mock('expo-speech', () => ({
  stop: () => mockSpeechStop(),
  speak: (chunk: string, opts?: { onDone?: () => void }) => mockSpeechSpeak(chunk, opts),
  getAvailableVoicesAsync: () => mockGetVoices(),
}));

beforeEach(() => {
  jest.clearAllMocks();
  statusCallback = null;
  process.env.EXPO_PUBLIC_PALITO_API_ORIGIN = 'https://api.palito.test';
});

afterEach(() => {
  stopNativeFarmerSpeech();
  delete process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
});

test('splitNativeSpeechChunks splits Bangla and English cleanly at sentence punctuation', () => {
  const chunks = splitNativeSpeechChunks(
    'আপনার খামারে ২টি গরু আছে। আজকের ভিজিট সকাল ১০টায়। জরুরি প্রয়োজনে সরাসরি চিকিৎসক ডাকুন।',
    55,
  );
  expect(chunks.length).toBeGreaterThanOrEqual(2);
  expect(chunks[0]).toMatch(/।$/);
});

test('speakNativeFarmerText configures silent-mode playback and plays Bangla MP3 audio via backend /api/v1/tts', async () => {
  mockPlay.mockImplementation(() => {
    statusCallback?.({ playing: true });
    statusCallback?.({ didJustFinish: true });
  });

  await speakNativeFarmerText('card-1', 'স্বাগতম পালিতো।', 'Welcome to Palito.', 'bn');

  expect(mockSetAudioMode).toHaveBeenCalledWith({
    playsInSilentMode: true,
    allowsRecording: false,
  });
  expect(mockCreateAudioPlayer).toHaveBeenCalledWith(
    expect.objectContaining({
      uri: expect.stringContaining('https://api.palito.test/api/v1/tts?lang=bn&text='),
    }),
    expect.objectContaining({ downloadFirst: true }),
  );
  expect(mockSpeechSpeak).not.toHaveBeenCalled();
});

test('speakNativeFarmerText falls back cleanly to device expo-speech when network TTS errors', async () => {
  mockPlay.mockImplementation(() => {
    statusCallback?.({ error: 'Network unavailable' });
  });
  mockSpeechSpeak.mockImplementation((_chunk, opts) => {
    opts?.onDone?.();
  });

  await speakNativeFarmerText('card-2', 'স্বাগতম পালিতো।', 'Welcome to Palito.', 'bn');

  expect(mockSpeechSpeak).toHaveBeenCalledWith(
    'স্বাগতম পালিতো।',
    expect.objectContaining({ language: 'bn-BD' }),
  );
});
