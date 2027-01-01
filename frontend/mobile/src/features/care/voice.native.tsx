import { useCallback, useEffect, useRef, useState } from "react";
import { Pressable, Switch, Text, View, StyleSheet } from "react-native";
import { useAudioPlayer } from "expo-audio";
import {
  dictatedNumber,
  narrate,
  narrateEnglish,
  parseVoiceCommand,
  voiceCommandExamplesForRole,
} from "@palito/shared/bangla-voice";
import type { SpokenView } from "@palito/shared/bangla-voice";
import type { CareWorkspace } from "@palito/shared/care";
import { t, type UiLocale } from "@palito/shared/i18n";
import { colors, radii, spacing } from "@/theme";
import {
  speakNativeFarmerText,
  stopNativeFarmerSpeech,
} from "./voice-speak.native";

interface SpeechRecognitionModuleLite {
  abort: () => void;
  stop: () => void;
  requestPermissionsAsync: () => Promise<{ granted: boolean }>;
  start: (opts: {
    lang: string;
    requiresOnDeviceRecognition: boolean;
    interimResults: boolean;
    continuous: boolean;
  }) => void;
}

type SpeechEventHook = (
  event: "result" | "end" | "error",
  cb: (ev: { isFinal?: boolean; results?: { transcript?: string }[] }) => void,
) => void;

const speechRecognitionPackage: {
  ExpoSpeechRecognitionModule?: SpeechRecognitionModuleLite;
  useSpeechRecognitionEvent?: SpeechEventHook;
} | null = (() => {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("expo-speech-recognition") as {
      ExpoSpeechRecognitionModule?: SpeechRecognitionModuleLite;
      useSpeechRecognitionEvent?: SpeechEventHook;
    };
  } catch {
    return null;
  }
})();

const microphone = speechRecognitionPackage?.ExpoSpeechRecognitionModule ?? null;
const useSpeechEvent: SpeechEventHook =
  speechRecognitionPackage?.useSpeechRecognitionEvent ?? (() => {});

export function isVoiceDictationAvailable(): boolean {
  return microphone !== null;
}

type Props = {
  workspace?: CareWorkspace;
  view: SpokenView;
  operations: boolean;
  isVet?: boolean;
  locale?: UiLocale;
};
type Dictation = {
  label: string;
  numeric: boolean;
  locale?: UiLocale;
  onText: (value: string) => void;
};
let current: symbol | null = null;

function useListen(onText: (text: string) => void, locale: UiLocale = "bn") {
  const owner = useRef(Symbol());
  const [status, setStatus] = useState("");
  const [listening, setListening] = useState(false);

  useEffect(() => {
    const id = owner.current;
    return () => {
      if (current === id) {
        current = null;
        microphone?.abort();
      }
    };
  }, []);

  useSpeechEvent("result", (event) => {
    if (current !== owner.current || !event.isFinal) return;
    const transcript = event.results?.[0]?.transcript?.trim();
    if (transcript) {
      setStatus(transcript);
      onText(transcript);
    }
  });

  useSpeechEvent("end", () => {
    if (current === owner.current) {
      current = null;
      setListening(false);
      setStatus((old) =>
        old === "বলুন…" || old === "Listening…"
          ? t(locale, "আবার চেষ্টা করুন", "Try again")
          : old,
      );
    }
  });

  useSpeechEvent("error", () => {
    if (current === owner.current) {
      current = null;
      setListening(false);
      setStatus(
        t(
          locale,
          "শোনা যায়নি। মাইক্রোফোন অনুমতি যাচাই করুন।",
          "Could not hear clearly. Check microphone permission.",
        ),
      );
    }
  });

  async function begin() {
    if (!microphone) return;
    if (current) return;
    current = owner.current;
    try {
      stopNativeFarmerSpeech();
      const permission = await microphone.requestPermissionsAsync();
      if (current !== owner.current) return;
      if (!permission.granted) {
        current = null;
        setStatus(
          t(locale, "মাইক্রোফোনের অনুমতি প্রয়োজন", "Microphone permission required"),
        );
        return;
      }
      setListening(true);
      setStatus(t(locale, "বলুন…", "Listening…"));
      microphone.start({
        lang: locale === "en" ? "en-US" : "bn-BD",
        requiresOnDeviceRecognition: false,
        interimResults: false,
        continuous: false,
      });
    } catch {
      current = null;
      setListening(false);
      setStatus(
        t(locale, "কথা শনাক্ত করা যায়নি। হাতে লিখুন।", "Could not recognize speech. Please type instead."),
      );
    }
  }

  function listen() {
    if (!microphone) return;
    if (current === owner.current) {
      microphone.stop();
      setListening(false);
      return;
    }
    void begin();
  }

  return { status, listen, listening };
}

export function DictationButton({
  label,
  numeric,
  locale = "bn",
  onText,
}: Dictation) {
  const [error, setError] = useState("");
  const { listen, status, listening } = useListen((text) => {
    const value = numeric ? dictatedNumber(text) : text;
    if (value) {
      onText(value);
      setError(t(locale, "যাচাই করুন", "Check value"));
    } else {
      setError(t(locale, "সংখ্যাটি আবার বলুন।", "Please say the number again."));
    }
  }, locale);

  // Do not render non-functional dictation buttons when speech recognition isn't bundled (e.g. Expo Go)
  if (!microphone) return null;

  return (
    <View style={styles.dictateWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t(locale, "বলুন", "Speak")} — ${label}`}
        onPress={listen}
        style={[styles.pillButton, listening && styles.pillButtonDanger]}
      >
        <Text style={[styles.pillText, listening && styles.pillTextDanger]}>
          {listening
            ? t(locale, "শুনছি…", "Listening…")
            : t(locale, "বলুন", "Speak")}
        </Text>
      </Pressable>
      {!!status && (
        <Text style={styles.statusText} accessibilityLiveRegion="polite">
          {status} {error}
        </Text>
      )}
    </View>
  );
}

export default function VoicePanel({
  view,
  workspace,
  operations,
  isVet = false,
  locale = "bn",
}: Props) {
  const help = useAudioPlayer(require("../../../assets/voice/help.wav"));
  const [rate, setRate] = useState(1);
  const [message, setMessage] = useState("");
  const [auto, setAuto] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const examples = voiceCommandExamplesForRole(isVet);
  const textBn = narrate(view);
  const textEn = narrateEnglish(view);
  const [requested, requestRead] = useState<SpokenView["cards"]>();

  const play = useCallback(
    async (copyBn: string, copyEn: string, speed: number) => {
      setMessage("");
      await speakNativeFarmerText(
        "voice-panel-summary",
        copyBn,
        copyEn,
        locale,
        speed,
      );
    },
    [locale],
  );

  useEffect(() => {
    const timer = auto
      ? setTimeout(() => void play(textBn, textEn, rate), 300)
      : undefined;
    return () => {
      clearTimeout(timer);
      stopNativeFarmerSpeech();
    };
  }, [textBn, textEn, rate, auto, play]);

  const lastRead = useRef<SpokenView["cards"] | undefined>(undefined);
  useEffect(() => {
    if (
      requested &&
      requested === view.cards &&
      lastRead.current !== requested &&
      !view.busy &&
      !view.form
    ) {
      const timer = setTimeout(() => {
        lastRead.current = requested;
        if (!auto) void play(textBn, textEn, rate);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [requested, view.cards, view.form, view.busy, auto, textBn, textEn, rate, play]);

  const runCommand = useCallback(
    (transcript: string) => {
      const command = parseVoiceCommand(transcript);
      if (command === "stop") {
        stopNativeFarmerSpeech();
        setAuto(false);
      } else if (command === "read") {
        void play(textBn, textEn, rate);
      } else if (command && !view.form && !operations) {
        setMessage("");
        void workspace?.spokenNavigation(command).then(() => {
          if (
            command === "inbox" &&
            workspace.view.cards !== view.cards &&
            !workspace.view.notice
          ) {
            requestRead(workspace.view.cards);
          }
        });
      } else {
        setMessage(
          t(
            locale,
            "বলুন: আমার গরুগুলো দেখাও বা ভিজিট দেখাও",
            "Try saying: Show my animals or Show visits",
          ),
        );
      }
    },
    [locale, operations, play, rate, textBn, textEn, view.cards, view.form, workspace],
  );

  const { listen, status, listening } = useListen(runCommand, locale);

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>
          {t(locale, "কণ্ঠ সহায়তা", "Voice Assistant")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showSettings }}
          onPress={() => setShowSettings((prev) => !prev)}
          style={styles.hintToggle}
        >
          <Text style={styles.hintToggleText}>
            {showSettings
              ? t(locale, "লুকান", "Hide")
              : t(locale, "সেটিংস ও নির্দেশ", "Options")}
          </Text>
        </Pressable>
      </View>

      <View style={styles.row}>
        {microphone && !operations && !view.form && (
          <Pressable
            accessibilityRole="button"
            disabled={view.busy}
            style={[
              styles.primaryPill,
              listening && styles.pillButtonDanger,
              view.busy && styles.disabled,
            ]}
            onPress={listen}
          >
            <Text style={styles.primaryPillText}>
              {listening
                ? t(locale, "শুনছি…", "Listening…")
                : t(locale, "নির্দেশ বলুন", "Speak command")}
            </Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          style={styles.pillButton}
          onPress={() => void play(textBn, textEn, rate)}
        >
          <Text style={styles.pillText}>
            {t(locale, "শুনুন / আবার শুনুন", "Listen")}
          </Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.pillButton}
          onPress={() => {
            stopNativeFarmerSpeech();
            help.pause();
            setAuto(false);
          }}
        >
          <Text style={styles.pillText}>{t(locale, "থামুন", "Stop")}</Text>
        </Pressable>
      </View>

      {showSettings && (
        <View style={styles.settingsBox}>
          <View style={styles.controlsRow}>
            <Pressable
              accessibilityRole="button"
              style={styles.pillButton}
              onPress={() => {
                stopNativeFarmerSpeech();
                void help.seekTo(0).then(() => help.play());
              }}
            >
              <Text style={styles.pillText}>{t(locale, "সহায়তা", "Help")}</Text>
            </Pressable>
            <View style={styles.switchWrap}>
              <Text style={styles.switchLabel}>
                {t(locale, "স্বয়ংক্রিয়ভাবে পড়ুন", "Auto-read")}
              </Text>
              <Switch
                accessibilityLabel={t(locale, "স্বয়ংক্রিয়ভাবে পড়ুন", "Auto-read")}
                value={auto}
                onValueChange={setAuto}
                trackColor={{ false: colors.border, true: colors.brand }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              style={styles.pillButton}
              onPress={() => setRate(rate === 1 ? 1.25 : rate === 1.25 ? 0.75 : 1)}
            >
              <Text style={styles.pillText}>
                {t(locale, `গতি ×${rate}`, `Speed ×${rate}`)}
              </Text>
            </Pressable>
          </View>
          {!operations && !view.form && (
            <View style={styles.hintsBox}>
              {examples.slice(0, 8).map((item) => (
                <Pressable
                  key={item.command}
                  accessibilityRole="button"
                  style={styles.hintChip}
                  onPress={() =>
                    runCommand(locale === "en" ? item.phraseEn : item.phraseBn)
                  }
                >
                  <Text style={styles.hintChipText}>
                    {locale === "en" ? item.phraseEn : item.phraseBn}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
        </View>
      )}

      {!!(status || message) && (
        <Text style={styles.statusText} accessibilityLiveRegion="polite">
          {status} {message}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: "#D8E9DE",
    padding: spacing.md,
    borderRadius: radii.lg,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: spacing.sm,
  },
  title: {
    fontSize: 15,
    fontWeight: "700",
    color: colors.brandDeep,
  },
  hintToggle: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radii.pill,
    backgroundColor: colors.brandPale,
  },
  hintToggleText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.brandDark,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  controlsRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  switchWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: spacing.sm,
  },
  switchLabel: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.text,
  },
  pillButton: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "#D8E9DE",
    backgroundColor: colors.brandPale,
    alignItems: "center",
    justifyContent: "center",
  },
  pillText: {
    fontSize: 13,
    fontWeight: "600",
    color: colors.brandDark,
  },
  primaryPill: {
    minHeight: 40,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.xs,
    borderRadius: radii.md,
    backgroundColor: colors.brand,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryPillText: {
    fontSize: 13,
    fontWeight: "700",
    color: colors.surface,
  },
  pillButtonDanger: {
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  pillTextDanger: {
    color: colors.surface,
  },
  disabled: {
    opacity: 0.5,
  },
  dictateWrap: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  settingsBox: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
    borderTopWidth: 1,
    borderTopColor: colors.border,
  },
  hintsBox: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: spacing.xs,
  },
  hintChip: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: radii.md,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  hintChipText: {
    fontSize: 12,
    fontWeight: "500",
    color: colors.muted,
  },
  statusText: {
    fontSize: 12,
    color: colors.muted,
  },
});
