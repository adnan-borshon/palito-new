import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { t, type UiLocale } from '@palito/shared/i18n';
import { Icon } from '@/components/ui';
import { resolveMobileApiOrigin } from '@/lib/mobile-session';
import { colors, fonts, radii } from '@/theme';

interface ExpoSpeechLite {
  stop: () => Promise<void>;
  getAvailableVoicesAsync: () => Promise<{ identifier: string; language: string }[]>;
  speak: (
    text: string,
    options?: {
      voice?: string;
      language?: string;
      rate?: number;
      onDone?: () => void;
      onError?: () => void;
    },
  ) => void;
}

interface ExpoAudioPlayerLite {
  play: () => void;
  pause: () => void;
  remove?: () => void;
  addListener: (
    event: 'playbackStatusUpdate',
    listener: (status: {
      didJustFinish?: boolean;
      error?: string | null;
      playing?: boolean;
      isLoaded?: boolean;
    }) => void,
  ) => { remove: () => void };
}

interface ExpoAudioLite {
  setAudioModeAsync?: (mode: {
    playsInSilentMode?: boolean;
    allowsRecording?: boolean;
  }) => Promise<void>;
  createAudioPlayer?: (
    source: { uri: string; headers?: Record<string, string> },
    options?: { updateInterval?: number; downloadFirst?: boolean },
  ) => ExpoAudioPlayerLite;
}

function getSpeech(): ExpoSpeechLite | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-speech') as ExpoSpeechLite;
  } catch {
    return null;
  }
}

function getExpoAudio(): ExpoAudioLite | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-audio') as ExpoAudioLite;
  } catch {
    return null;
  }
}

let activeNativeSpeakId: string | null = null;
let nativeSpeakSerial = 0;
let activeAudioPlayer: ExpoAudioPlayerLite | null = null;
let activeAudioSub: { remove: () => void } | null = null;
let activeAudioTimer: ReturnType<typeof setTimeout> | null = null;
let audioModeConfigured = false;
const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot() {
  return activeNativeSpeakId;
}

function disposeActivePlayer() {
  if (activeAudioTimer) {
    clearTimeout(activeAudioTimer);
    activeAudioTimer = null;
  }
  if (activeAudioSub) {
    try {
      activeAudioSub.remove();
    } catch {
      // Ignore cleanup errors
    }
    activeAudioSub = null;
  }
  if (activeAudioPlayer) {
    try {
      activeAudioPlayer.pause();
      activeAudioPlayer.remove?.();
    } catch {
      // Ignore cleanup errors
    }
    activeAudioPlayer = null;
  }
}

export function stopNativeFarmerSpeech() {
  nativeSpeakSerial += 1;
  activeNativeSpeakId = null;
  disposeActivePlayer();
  const speech = getSpeech();
  if (speech) void speech.stop().catch(() => {});
  emit();
}

export function splitNativeSpeechChunks(text: string, maxLen = 160): string[] {
  const normalized = text.replace(/\s+/g, ' ').trim();
  if (!normalized) return [];
  const sentences = normalized.split(/(?<=[।.!?])\s+/);
  const chunks: string[] = [];
  let buffer = '';

  const pushChunk = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return;
    if (trimmed.length <= maxLen) {
      chunks.push(trimmed);
      return;
    }
    let remaining = trimmed;
    while (remaining.length > maxLen) {
      const slice = remaining.slice(0, maxLen);
      const breakIdx = Math.max(
        slice.lastIndexOf(', '),
        slice.lastIndexOf('; '),
        slice.lastIndexOf(' '),
      );
      const cut = breakIdx > 30 ? breakIdx : maxLen;
      chunks.push(remaining.slice(0, cut).trim());
      remaining = remaining.slice(cut).trim();
    }
    if (remaining) chunks.push(remaining);
  };

  for (const sentence of sentences) {
    const next = buffer ? `${buffer} ${sentence}` : sentence;
    if (next.length <= maxLen) {
      buffer = next;
    } else {
      if (buffer) pushChunk(buffer);
      if (sentence.length <= maxLen) {
        buffer = sentence;
      } else {
        pushChunk(sentence);
        buffer = '';
      }
    }
  }
  if (buffer) pushChunk(buffer);
  return chunks;
}

async function ensureAudioPlaybackMode() {
  if (audioModeConfigured) return;
  const audio = getExpoAudio();
  if (!audio?.setAudioModeAsync) return;
  try {
    await audio.setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
    });
    audioModeConfigured = true;
  } catch {
    // Best-effort; continue with playback
  }
}

async function speakChunksWithDeviceSpeech(
  chunks: string[],
  lang: UiLocale,
  runId: number,
  rate = 0.96,
): Promise<void> {
  const speech = getSpeech();
  if (!speech || !chunks.length) {
    if (runId === nativeSpeakSerial) {
      activeNativeSpeakId = null;
      emit();
    }
    return;
  }

  const available = await speech.getAvailableVoicesAsync().catch(() => []);
  if (runId !== nativeSpeakSerial) return;

  const bnVoices = available.filter((v) => /^bn\b/i.test(v.language));
  const bnVoice =
    bnVoices.find((v) => /^bn-BD$/i.test(v.language)) ?? bnVoices[0];
  const enVoice =
    available.find((v) => /^en\b/i.test(v.language)) ?? available[0];
  const voice = lang === 'en' ? enVoice : bnVoice;
  const queue = [...chunks];

  const next = () => {
    if (runId !== nativeSpeakSerial) return;
    const chunk = queue.shift();
    if (!chunk) {
      activeNativeSpeakId = null;
      emit();
      return;
    }
    speech.speak(chunk, {
      ...(voice
        ? { voice: voice.identifier, language: voice.language }
        : { language: lang === 'en' ? 'en-US' : 'bn-BD' }),
      rate,
      onDone: next,
      onError: () => {
        if (runId === nativeSpeakSerial) {
          activeNativeSpeakId = null;
          emit();
        }
      },
    });
  };
  next();
}

function buildTtsCandidateUrls(chunk: string, lang: UiLocale): string[] {
  const encoded = encodeURIComponent(chunk);
  const urls: string[] = [];
  try {
    const origin = resolveMobileApiOrigin();
    urls.push(`${origin}/api/v1/tts?lang=${lang}&text=${encoded}`);
  } catch {
    // Ignore when API origin isn't configured in unit tests
  }
  urls.push(
    `https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=${lang}&q=${encoded}`,
  );
  return urls;
}

function playSingleAudioUrl(
  url: string,
  runId: number,
): Promise<boolean> {
  const createPlayer = getExpoAudio()?.createAudioPlayer;
  if (!createPlayer) return Promise.resolve(false);

  return new Promise<boolean>((resolve) => {
    if (runId !== nativeSpeakSerial) {
      resolve(false);
      return;
    }
    disposeActivePlayer();
    let settled = false;
    let startedPlaying = false;

    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      disposeActivePlayer();
      resolve(ok);
    };

    try {
      const player = createPlayer(
        {
          uri: url,
          headers: {
            'User-Agent':
              'Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36',
            Accept: 'audio/mpeg,audio/*;q=0.9,*/*;q=0.8',
          },
        },
        { updateInterval: 150, downloadFirst: true },
      );
      activeAudioPlayer = player;

      // Guard against dead/hanging network URLs so we fall back cleanly
      activeAudioTimer = setTimeout(() => {
        if (!startedPlaying) finish(false);
      }, 7500);

      activeAudioSub = player.addListener('playbackStatusUpdate', (status) => {
        if (runId !== nativeSpeakSerial) {
          finish(false);
          return;
        }
        if (status.error) {
          finish(false);
          return;
        }
        if (status.playing) {
          startedPlaying = true;
          if (activeAudioTimer) {
            clearTimeout(activeAudioTimer);
            activeAudioTimer = null;
          }
        }
        if (status.didJustFinish) {
          finish(true);
        }
      });

      player.play();
    } catch {
      finish(false);
    }
  });
}

async function speakChunksWithTtsAudio(
  chunks: string[],
  lang: UiLocale,
  runId: number,
  rate = 0.96,
): Promise<void> {
  const audio = getExpoAudio();
  if (!audio?.createAudioPlayer) {
    await speakChunksWithDeviceSpeech(chunks, lang, runId, rate);
    return;
  }

  for (let i = 0; i < chunks.length; i++) {
    if (runId !== nativeSpeakSerial) return;
    const chunk = chunks[i]!;
    const urls = buildTtsCandidateUrls(chunk, lang);
    let played = false;
    for (const url of urls) {
      if (runId !== nativeSpeakSerial) return;
      played = await playSingleAudioUrl(url, runId);
      if (played) break;
    }
    if (!played) {
      if (runId !== nativeSpeakSerial) return;
      // Offline / network fallback: finish remaining chunks with device speech
      await speakChunksWithDeviceSpeech(chunks.slice(i), lang, runId, rate);
      return;
    }
  }

  if (runId === nativeSpeakSerial) {
    activeNativeSpeakId = null;
    emit();
  }
}

export async function speakNativeFarmerText(
  id: string,
  textBn: string,
  textEn: string,
  locale: UiLocale = 'bn',
  rate = 0.96,
) {
  if (activeNativeSpeakId === id) {
    stopNativeFarmerSpeech();
    return;
  }
  stopNativeFarmerSpeech();

  const runId = nativeSpeakSerial;
  const copy = locale === 'en' ? textEn || textBn : textBn || textEn;
  const chunks = splitNativeSpeechChunks(copy, 160);
  if (!chunks.length) return;

  activeNativeSpeakId = id;
  emit();

  try {
    await ensureAudioPlaybackMode();
    if (runId !== nativeSpeakSerial) return;

    // Match Web behavior: always use high-quality MP3 TTS for Bangla (since most phones lack
    // a preinstalled bn-BD voice) and also prefer natural TTS audio with device-speech fallback.
    if (locale === 'bn') {
      await speakChunksWithTtsAudio(chunks, 'bn', runId, rate);
    } else {
      const speech = getSpeech();
      const voices = speech
        ? await speech.getAvailableVoicesAsync().catch(() => [])
        : [];
      if (runId !== nativeSpeakSerial) return;
      const hasEnVoice = voices.some((v) => /^en\b/i.test(v.language));
      if (hasEnVoice) {
        await speakChunksWithDeviceSpeech(chunks, 'en', runId, rate);
      } else {
        await speakChunksWithTtsAudio(chunks, 'en', runId, rate);
      }
    }
  } catch {
    if (runId === nativeSpeakSerial) {
      activeNativeSpeakId = null;
      emit();
    }
  }
}

export function NativeVoiceSpeakButton({
  id,
  textBn,
  textEn,
  locale = 'bn',
  variant = 'icon',
  label,
  dark = false,
}: {
  id: string;
  textBn: string;
  textEn: string;
  locale?: UiLocale;
  variant?: 'icon' | 'guide';
  label?: string;
  dark?: boolean;
}) {
  const currentId = useSyncExternalStore(subscribe, getSnapshot, () => null);
  const speaking = currentId === id;

  if (variant === 'guide') {
    const idleLabel =
      label ?? t(locale, 'এই পাতার নির্দেশনা শুনুন', 'Page Voice Guide');
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ selected: speaking }}
        accessibilityLabel={
          speaking ? t(locale, 'শোনা বন্ধ করুন', 'Stop voice guide') : idleLabel
        }
        onPress={() => void speakNativeFarmerText(id, textBn, textEn, locale)}
        style={[styles.guideBtn, speaking && styles.guideBtnActive]}
      >
        <Icon
          name={speaking ? 'stop-circle-outline' : 'volume-high-outline'}
          size={16}
          color={speaking ? colors.danger : colors.brandDeep}
        />
        <Text style={[styles.guideText, speaking && styles.guideTextActive]}>
          {speaking ? t(locale, 'থামুন', 'Stop') : idleLabel}
        </Text>
      </Pressable>
    );
  }

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: speaking }}
      accessibilityLabel={
        speaking
          ? t(locale, 'শোনা বন্ধ করুন', 'Stop reading')
          : label ?? t(locale, 'শুনে নিন', 'Listen to this message')
      }
      onPress={() => void speakNativeFarmerText(id, textBn, textEn, locale)}
      style={[
        styles.iconBtn,
        dark && styles.iconBtnDark,
        speaking && styles.iconBtnActive,
      ]}
    >
      <Icon
        name={speaking ? 'stop-circle-outline' : 'volume-high-outline'}
        size={18}
        color={
          speaking
            ? colors.danger
            : dark
              ? colors.surface
              : colors.brandDeep
        }
      />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  guideBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.md,
    backgroundColor: colors.brandPale,
    borderWidth: 1,
    borderColor: '#D8E9DE',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
  },
  guideBtnActive: {
    backgroundColor: colors.dangerPale,
    borderColor: '#FECDD3',
  },
  guideText: {
    fontSize: 12,
    fontFamily: fonts.bold,
    color: colors.brandDeep,
  },
  guideTextActive: {
    color: colors.danger,
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#D8E9DE',
    backgroundColor: colors.brandPale,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconBtnDark: {
    borderColor: 'rgba(255,255,255,0.28)',
    backgroundColor: 'rgba(255,255,255,0.14)',
  },
  iconBtnActive: {
    borderColor: '#FECDD3',
    backgroundColor: colors.dangerPale,
  },
});
