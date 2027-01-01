import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Pressable, Switch, Text, View, StyleSheet } from "react-native";
import * as Speech from "expo-speech";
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
import { colors, radii, spacing } from "@/theme";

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

type Props = {
  workspace?: CareWorkspace;
  view: SpokenView;
  operations: boolean;
  isVet?: boolean;
};
type Dictation = { label: string; numeric: boolean; onText: (value: string) => void };
let current: symbol | null = null;
let rememberedOnlineMode: boolean | null = null;

function useListen(onText: (text: string) => void) {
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
      setStatus((old) => (old === "বলুন…" ? "আবার চেষ্টা করুন" : old));
    }
  });

  useSpeechEvent("error", () => {
    if (current === owner.current) {
      setListening(false);
      setStatus("শোনা যায়নি। বাংলা ভাষা ও অনুমতি যাচাই করুন।");
    }
  });

  async function begin(online: boolean) {
    if (!microphone) {
      setStatus("ভয়েস টাইপিংয়ের জন্য ইনস্টলকৃত মোবাইল বিল্ড প্রয়োজন।");
      return;
    }
    if (current) return;
    current = owner.current;
    rememberedOnlineMode = online;
    try {
      await Speech.stop();
      const permission = await microphone.requestPermissionsAsync();
      if (current !== owner.current) return;
      if (!permission.granted) {
        current = null;
        setStatus("মাইক্রোফোনের অনুমতি প্রয়োজন");
        return;
      }
      setListening(true);
      setStatus("বলুন…");
      microphone.start({
        lang: "bn-BD",
        requiresOnDeviceRecognition: !online,
        interimResults: false,
        continuous: false,
      });
    } catch {
      current = null;
      setListening(false);
      setStatus("কথা শনাক্ত করা যায়নি। হাতে লিখুন।");
    }
  }

  function listen() {
    if (!microphone) {
      setStatus("ভয়েস টাইপিংয়ের জন্য ইনস্টলকৃত মোবাইল বিল্ড প্রয়োজন।");
      return;
    }
    if (current === owner.current) {
      microphone.stop();
      setListening(false);
      return;
    }
    if (rememberedOnlineMode !== null) {
      void begin(rememberedOnlineMode);
      return;
    }
    Alert.alert(
      "বাংলায় বলুন",
      "অনলাইন বেছে নিলে আপনার কথা ফোনের ভাষা সেবায় পাঠানো হতে পারে।",
      [
        { text: "বাতিল", style: "cancel" },
        { text: "এই ফোনে", onPress: () => void begin(false) },
        { text: "অনলাইনে রাজি", onPress: () => void begin(true) },
      ],
    );
  }

  return { status, listen, listening };
}

export function DictationButton({ label, numeric, onText }: Dictation) {
  const [error, setError] = useState("");
  const { listen, status, listening } = useListen((text) => {
    const value = numeric ? dictatedNumber(text) : text;
    if (value) {
      onText(value);
      setError("যাচাই করুন");
    } else setError("সংখ্যাটি আবার বলুন।");
  });
  return (
    <View style={styles.dictateWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`বলুন — ${label}`}
        onPress={listen}
        style={[styles.pillButton, listening && styles.pillButtonDanger]}
      >
        <Text style={[styles.pillText, listening && styles.pillTextDanger]}>
          {listening ? "শুনছি…" : "বলুন"}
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

let playId = 0;
function stop() {
  playId++;
  void Speech.stop();
}

export default function VoicePanel({
  view,
  workspace,
  operations,
  isVet = false,
}: Props) {
  const help = useAudioPlayer(require("../../../assets/voice/help.wav"));
  const missing = useAudioPlayer(require("../../../assets/voice/no-voice.wav"));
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
      const id = ++playId;
      const fail = () => {
        if (id === playId)
          setMessage("কণ্ঠ চালু হয়নি। ফোনের ভাষা সেটিংস যাচাই করুন।");
      };
      try {
        await Speech.stop();
        const available = await Speech.getAvailableVoicesAsync();
        if (id !== playId) return;
        const bnVoices = available.filter((v) => /^bn\b/i.test(v.language));
        const bnVoice =
          bnVoices.find((v) => /^bn-BD$/i.test(v.language)) ?? bnVoices[0];
        const enVoice =
          available.find((v) => /^en\b/i.test(v.language)) ?? available[0];
        const voice = bnVoice ?? enVoice;
        if (!voice) {
          fail();
          await missing.seekTo(0);
          if (id === playId) missing.play();
          return;
        }
        const usingEnglish = !bnVoice;
        const copy = usingEnglish ? copyEn : copyBn;
        setMessage(
          usingEnglish
            ? "বাংলা কণ্ঠ নেই — ইংরেজি কণ্ঠে শোনানো হচ্ছে"
            : "",
        );
        const parts = copy.match(/[\s\S]{1,190}(?:\s|$)|[\s\S]{1,190}/g) ?? [];
        function next() {
          if (id !== playId || !parts.length) return;
          Speech.speak(parts.shift()!, {
            voice: voice!.identifier,
            language: voice!.language,
            rate: speed,
            onDone: next,
            onError: fail,
          });
        }
        next();
      } catch {
        fail();
      }
    },
    [missing],
  );

  useEffect(() => {
    const timer = auto
      ? setTimeout(() => void play(textBn, textEn, rate), 300)
      : undefined;
    return () => {
      clearTimeout(timer);
      stop();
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
        stop();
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
        setMessage("বলুন: আমার গরুগুলো দেখাও বা Show visits");
      }
    },
    [operations, play, rate, textBn, textEn, view.cards, view.form, workspace],
  );

  const { listen, status, listening } = useListen(runCommand);

  return (
    <View style={styles.panel}>
      <View style={styles.headerRow}>
        <Text style={styles.title}>বাংলা সহায়তা · Voice</Text>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: showSettings }}
          onPress={() => setShowSettings((prev) => !prev)}
          style={styles.hintToggle}
        >
          <Text style={styles.hintToggleText}>
            {showSettings ? "লুকান · Hide" : "সেটিংস ও নির্দেশ · Options"}
          </Text>
        </Pressable>
      </View>

      {/* Primary compact voice action row */}
      <View style={styles.row}>
        {!operations && !view.form && (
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
              {listening ? "শুনছি…" : "নির্দেশ বলুন"}
            </Text>
          </Pressable>
        )}
        <Pressable
          accessibilityRole="button"
          style={styles.pillButton}
          onPress={() => void play(textBn, textEn, rate)}
        >
          <Text style={styles.pillText}>শুনুন / আবার শুনুন</Text>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          style={styles.pillButton}
          onPress={() => {
            stop();
            help.pause();
            missing.pause();
            setAuto(false);
          }}
        >
          <Text style={styles.pillText}>থামুন</Text>
        </Pressable>
      </View>

      {/* Secondary settings & role-filtered command hints revealed on tap */}
      {showSettings && (
        <View style={styles.settingsBox}>
          <View style={styles.controlsRow}>
            <Pressable
              accessibilityRole="button"
              style={styles.pillButton}
              onPress={() => {
                stop();
                void help.seekTo(0).then(() => help.play());
              }}
            >
              <Text style={styles.pillText}>সহায়তা</Text>
            </Pressable>
            <View style={styles.switchWrap}>
              <Text style={styles.switchLabel}>নিজে পড়ুন</Text>
              <Switch
                accessibilityLabel="নিজে পড়ুন"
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
              <Text style={styles.pillText}>{"গতি ×" + rate}</Text>
            </Pressable>
          </View>
          {!operations && !view.form && (
            <View style={styles.hintsBox}>
              {examples.slice(0, 8).map((item) => (
                <Pressable
                  key={item.command}
                  accessibilityRole="button"
                  style={styles.hintChip}
                  onPress={() => runCommand(item.phraseBn)}
                >
                  <Text style={styles.hintChipText}>
                    {item.phraseBn} · {item.phraseEn}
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
