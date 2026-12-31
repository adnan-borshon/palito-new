import { useSyncExternalStore } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';
import { t, type UiLocale } from '@palito/shared/i18n';
import { Icon } from '@/components/ui';
import { colors, fonts, radii } from '@/theme';

interface ExpoSpeechLite {
  stop: () => Promise<void>;
  getAvailableVoicesAsync: () => Promise<Array<{ identifier: string; language: string }>>;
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

function getSpeech(): ExpoSpeechLite | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-speech') as ExpoSpeechLite;
  } catch {
    return null;
  }
}

let activeNativeSpeakId: string | null = null;
let nativeSpeakSerial = 0;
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

export function stopNativeFarmerSpeech() {
  nativeSpeakSerial += 1;
  activeNativeSpeakId = null;
  const speech = getSpeech();
  if (speech) void speech.stop().catch(() => {});
  emit();
}

export async function speakNativeFarmerText(
  id: string,
  textBn: string,
  textEn: string,
  locale: UiLocale = 'bn',
) {
  if (activeNativeSpeakId === id) {
    stopNativeFarmerSpeech();
    return;
  }
  stopNativeFarmerSpeech();
  const speech = getSpeech();
  if (!speech) return;

  const runId = nativeSpeakSerial;
  activeNativeSpeakId = id;
  emit();

  try {
    const available = await speech.getAvailableVoicesAsync().catch(() => []);
    if (runId !== nativeSpeakSerial) return;
    const bnVoices = available.filter((v) => /^bn\b/i.test(v.language));
    const bnVoice =
      bnVoices.find((v) => /^bn-BD$/i.test(v.language)) ?? bnVoices[0];
    const enVoice =
      available.find((v) => /^en\b/i.test(v.language)) ?? available[0];

    const useEnglish = locale === 'en' || !bnVoice;
    const voice = useEnglish ? enVoice : bnVoice;
    const copy = useEnglish ? textEn || textBn : textBn || textEn;
    const parts = copy.match(/[\s\S]{1,180}(?:\s|$)|[\s\S]{1,180}/g) ?? [];
    if (!parts.length) {
      activeNativeSpeakId = null;
      emit();
      return;
    }

    const next = () => {
      if (runId !== nativeSpeakSerial) return;
      const chunk = parts.shift();
      if (!chunk) {
        activeNativeSpeakId = null;
        emit();
        return;
      }
      speech.speak(chunk, {
        ...(voice ? { voice: voice.identifier, language: voice.language } : { language: useEnglish ? 'en-US' : 'bn-BD' }),
        rate: 0.96,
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
