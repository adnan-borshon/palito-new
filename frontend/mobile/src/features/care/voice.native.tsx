import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";
import {
  RecordingPresets,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioPlayer,
  useAudioRecorder,
} from "expo-audio";
import { File } from "expo-file-system";
import {
  banglaDigits,
  dictatedNumber,
  narrate,
  narrateEnglish,
  parseVoiceCommand,
  voiceCommandExamplesForRole,
  type SpokenView,
  type VoiceFieldKind,
} from "@palito/shared/bangla-voice";
import type { CareWorkspace } from "@palito/shared/care";
import { t, type UiLocale } from "@palito/shared/i18n";
import { Icon } from "@/components/ui";
import { MobileApiError, mobileAuthedRequest } from "@/lib/mobile-session";
import { colors, radii, spacing } from "@/theme";
import {
  speakNativeFarmerText,
  stopNativeFarmerSpeech,
} from "./voice-speak.native";

const MAX_RECORD_SECONDS = 25;
const MAX_UPLOAD_BYTES = 2_097_152;

type ActiveSession = {
  id: symbol;
  cancel: () => Promise<void>;
};

let activeSession: ActiveSession | null = null;

export function isVoiceDictationAvailable(): boolean {
  return true;
}

function inferAudioMimeType(uri: string): string {
  const lower = uri.toLowerCase();
  if (lower.endsWith(".wav")) return "audio/wav";
  if (lower.endsWith(".webm")) return "audio/webm";
  if (lower.endsWith(".ogg")) return "audio/ogg";
  if (lower.endsWith(".mp3")) return "audio/mpeg";
  if (lower.endsWith(".aac")) return "audio/aac";
  return "audio/mp4";
}

function formatTimer(seconds: number, locale: UiLocale): string {
  const clamped = Math.max(0, Math.min(99, seconds));
  const raw = `0:${String(clamped).padStart(2, "0")}`;
  return locale === "bn" ? banglaDigits(raw) : raw;
}

type Props = {
  workspace?: CareWorkspace;
  view: SpokenView;
  operations: boolean;
  isVet?: boolean;
  locale?: UiLocale;
};

type DictationProps = {
  label: string;
  numeric: boolean;
  locale?: UiLocale;
  fieldKind?: VoiceFieldKind;
  compact?: boolean;
  onStatus?: (message: string) => void;
  onText: (value: string) => void;
};

function useVoiceRecorder(options: {
  locale: UiLocale;
  fieldKind: VoiceFieldKind;
  fieldLabel: string;
  onTranscript: (text: string) => void;
}) {
  const { locale, fieldKind, fieldLabel, onTranscript } = options;
  const ownerId = useRef(Symbol("voice-recorder"));
  const recorder = useAudioRecorder(RecordingPresets.HIGH_QUALITY);
  const recorderRef = useRef(recorder);
  const onTranscriptRef = useRef(onTranscript);
  useEffect(() => {
    recorderRef.current = recorder;
    onTranscriptRef.current = onTranscript;
  }, [recorder, onTranscript]);

  const mountedRef = useRef(true);
  const [phase, setPhase] = useState<"idle" | "recording" | "transcribing">(
    "idle",
  );
  const phaseRef = useRef<"idle" | "recording" | "transcribing">("idle");
  const setPhaseSafe = useCallback((next: "idle" | "recording" | "transcribing") => {
    phaseRef.current = next;
    if (mountedRef.current) setPhase(next);
  }, []);

  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState("");
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const clearStatusTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (clearStatusTimerRef.current) {
      clearTimeout(clearStatusTimerRef.current);
      clearStatusTimerRef.current = null;
    }
  }, []);

  const showTransientStatus = useCallback((message: string, autoClearMs = 0) => {
    if (clearStatusTimerRef.current) {
      clearTimeout(clearStatusTimerRef.current);
      clearStatusTimerRef.current = null;
    }
    if (!mountedRef.current) return;
    setStatus(message);
    if (autoClearMs > 0) {
      clearStatusTimerRef.current = setTimeout(() => {
        if (mountedRef.current) setStatus("");
      }, autoClearMs);
    }
  }, []);

  const cancelSilently = useCallback(async () => {
    clearTimers();
    if (activeSession?.id === ownerId.current) {
      activeSession = null;
    }
    try {
      if (recorderRef.current.isRecording) {
        await recorderRef.current.stop();
      }
    } catch {
      // Ignore stop errors during abort/unmount
    }
    try {
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      });
    } catch {
      // Ignore audio mode reset errors
    }
    setPhaseSafe("idle");
    if (mountedRef.current) setElapsed(0);
  }, [clearTimers, setPhaseSafe]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      void cancelSilently();
    };
  }, [cancelSilently]);

  const stopAndTranscribe = useCallback(async () => {
    if (phaseRef.current !== "recording") return;
    clearTimers();
    setPhaseSafe("transcribing");
    showTransientStatus(t(locale, "লেখা হচ্ছে…", "Writing…"));

    let audioUri: string | null = null;
    try {
      await recorderRef.current.stop();
      audioUri = recorderRef.current.uri;
    } catch {
      audioUri = recorderRef.current.uri;
    } finally {
      if (activeSession?.id === ownerId.current) {
        activeSession = null;
      }
      await setAudioModeAsync({
        allowsRecording: false,
        playsInSilentMode: true,
      }).catch(() => {});
    }

    if (!audioUri) {
      setPhaseSafe("idle");
      showTransientStatus(
        t(
          locale,
          "রেকর্ডিং পাওয়া যায়নি। আবার চেষ্টা করুন।",
          "No recording captured. Please try again.",
        ),
        5000,
      );
      return;
    }

    const tempFile = new File(audioUri);
    try {
      const bytes = await tempFile.bytes();
      if (bytes.byteLength < 100) {
        showTransientStatus(
          t(
            locale,
            "খুব কম সময় রেকর্ড হয়েছে — একটু স্পষ্ট করে বলুন।",
            "Recording too short — please speak clearly.",
          ),
          5000,
        );
        return;
      }
      if (bytes.byteLength > MAX_UPLOAD_BYTES) {
        showTransientStatus(
          t(
            locale,
            "রেকর্ডিং খুব বড় হয়েছে — ২৫ সেকেন্ডের মধ্যে বলুন।",
            "Recording too long — keep voice input under 25 seconds.",
          ),
          5000,
        );
        return;
      }

      const params = new URLSearchParams({
        locale,
        fieldKind,
        ...(fieldLabel ? { fieldLabel: fieldLabel.slice(0, 80) } : {}),
      });
      const contentType = inferAudioMimeType(audioUri);
      const body = bytes.buffer.slice(
        bytes.byteOffset,
        bytes.byteOffset + bytes.byteLength,
      ) as ArrayBuffer;

      const result = await mobileAuthedRequest<{
        text: string;
        locale: "bn" | "en";
      }>(`/ai/transcribe?${params.toString()}`, {
        method: "POST",
        headers: { "Content-Type": contentType },
        body,
      });

      const transcript = result.text?.trim() ?? "";
      if (!transcript) {
        showTransientStatus(
          t(
            locale,
            "স্পষ্ট শোনা যায়নি — আবার বলুন।",
            "Didn't catch that — please speak again.",
          ),
          5000,
        );
        return;
      }
      onTranscriptRef.current(transcript);
      showTransientStatus(
        t(locale, "বসানো হয়েছে — যাচাই করুন", "Added — please review"),
        4000,
      );
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 429) {
        showTransientStatus(
          t(
            locale,
            "দৈনিক কণ্ঠ সীমা পূর্ণ হয়েছে। হাতে লিখুন।",
            "Daily voice limit reached. Please type instead.",
          ),
          6000,
        );
      } else if (err instanceof MobileApiError && err.status === 503) {
        showTransientStatus(
          t(
            locale,
            "কণ্ঠ সেবা সাময়িকভাবে ব্যস্ত। একটু পর চেষ্টা করুন বা হাতে লিখুন।",
            "Voice service is temporarily busy. Try again or type.",
          ),
          6000,
        );
      } else {
        showTransientStatus(
          t(
            locale,
            "কথা রূপান্তর করা যায়নি। আবার চেষ্টা করুন।",
            "Could not transcribe speech. Please try again.",
          ),
          5000,
        );
      }
    } finally {
      try {
        tempFile.delete();
      } catch {
        // Ignore temp file cleanup errors
      }
      setPhaseSafe("idle");
      if (mountedRef.current) setElapsed(0);
    }
  }, [clearTimers, fieldKind, fieldLabel, locale, setPhaseSafe, showTransientStatus]);

  const startRecording = useCallback(async () => {
    if (phaseRef.current !== "idle") return;
    if (activeSession && activeSession.id !== ownerId.current) {
      await activeSession.cancel();
    }

    try {
      stopNativeFarmerSpeech();
      const permission = await requestRecordingPermissionsAsync();
      if (!mountedRef.current) return;
      if (!permission.granted) {
        showTransientStatus(
          t(
            locale,
            "মাইক্রোফোনের অনুমতি দিন",
            "Microphone permission required",
          ),
          5000,
        );
        return;
      }

      await setAudioModeAsync({
        allowsRecording: true,
        playsInSilentMode: true,
      });
      await recorderRef.current.prepareToRecordAsync();
      if (!mountedRef.current) return;

      recorderRef.current.record();
      activeSession = { id: ownerId.current, cancel: cancelSilently };
      setElapsed(0);
      setPhaseSafe("recording");
      setStatus("");

      const startedAt = Date.now();
      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startedAt) / 1000);
        if (mountedRef.current) setElapsed(secs);
        if (secs >= MAX_RECORD_SECONDS) {
          void stopAndTranscribe();
        }
      }, 400);
    } catch {
      await cancelSilently();
      showTransientStatus(
        t(
          locale,
          "মাইক্রোফোন চালু করা যায়নি। আবার চেষ্টা করুন।",
          "Could not start microphone. Please try again.",
        ),
        5000,
      );
    }
  }, [cancelSilently, locale, setPhaseSafe, showTransientStatus, stopAndTranscribe]);

  const toggle = useCallback(() => {
    if (phaseRef.current === "recording") {
      void stopAndTranscribe();
    } else if (phaseRef.current === "idle") {
      void startRecording();
    }
  }, [startRecording, stopAndTranscribe]);

  return {
    phase,
    elapsed,
    status,
    toggle,
    listening: phase === "recording",
    transcribing: phase === "transcribing",
  };
}

export function DictationButton({
  label,
  numeric,
  locale = "bn",
  fieldKind,
  compact = false,
  onStatus,
  onText,
}: DictationProps) {
  const [numericError, setNumericError] = useState("");
  const resolvedKind: VoiceFieldKind =
    fieldKind ?? (numeric ? "numeric" : "text");

  const { toggle, status, listening, transcribing, elapsed } = useVoiceRecorder({
    locale,
    fieldKind: resolvedKind,
    fieldLabel: label,
    onTranscript: (text) => {
      if (numeric) {
        const value = dictatedNumber(text);
        if (value) {
          setNumericError("");
          onText(value);
        } else {
          setNumericError(
            t(locale, "সংখ্যাটি আবার বলুন।", "Please say the number again."),
          );
        }
      } else {
        setNumericError("");
        onText(text);
      }
    },
  });

  const feedback = numericError || status;

  useEffect(() => {
    if (onStatus) onStatus(feedback);
  }, [feedback, onStatus]);

  if (compact) {
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={
          listening
            ? t(locale, "রেকর্ডিং থামান", "Stop recording")
            : transcribing
              ? t(locale, "লেখা হচ্ছে…", "Writing…")
              : label
        }
        accessibilityState={{ busy: transcribing, selected: listening }}
        disabled={transcribing}
        onPress={toggle}
        style={[
          styles.compactBtn,
          listening && styles.compactBtnRecording,
          transcribing && styles.disabled,
        ]}
      >
        {transcribing ? (
          <ActivityIndicator size="small" color={colors.brand} />
        ) : (
          <Icon
            name={listening ? "stop-circle-outline" : "mic-outline"}
            size={20}
            color={listening ? colors.surface : colors.brandDeep}
          />
        )}
        {listening && (
          <Text style={styles.compactTimerText}>
            {formatTimer(elapsed, locale)}
          </Text>
        )}
      </Pressable>
    );
  }

  return (
    <View style={styles.dictateWrap}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${t(locale, "বলুন", "Speak")} — ${label}`}
        accessibilityState={{ busy: transcribing, selected: listening }}
        disabled={transcribing}
        onPress={toggle}
        style={[
          styles.pillButton,
          listening && styles.pillButtonDanger,
          transcribing && styles.disabled,
        ]}
      >
        {transcribing ? (
          <ActivityIndicator size="small" color={colors.brandDark} />
        ) : (
          <Icon
            name={listening ? "stop-circle-outline" : "mic-outline"}
            size={16}
            color={listening ? colors.surface : colors.brandDark}
          />
        )}
        <Text style={[styles.pillText, listening && styles.pillTextDanger]}>
          {transcribing
            ? t(locale, "লেখা হচ্ছে…", "Writing…")
            : listening
              ? `${t(locale, "থামুন", "Stop")} · ${formatTimer(elapsed, locale)}`
              : t(locale, "বলুন", "Speak")}
        </Text>
      </Pressable>
      {!!feedback && !listening && (
        <Text style={styles.statusText} accessibilityLiveRegion="polite">
          {feedback}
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
  }, [
    requested,
    view.cards,
    view.form,
    view.busy,
    auto,
    textBn,
    textEn,
    rate,
    play,
  ]);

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
    [
      locale,
      operations,
      play,
      rate,
      textBn,
      textEn,
      view.cards,
      view.form,
      workspace,
    ],
  );

  const { toggle, status, listening, transcribing, elapsed } = useVoiceRecorder({
    locale,
    fieldKind: "text",
    fieldLabel: t(locale, "কণ্ঠ নির্দেশ", "Voice command"),
    onTranscript: runCommand,
  });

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
        {!operations && !view.form && (
          <Pressable
            accessibilityRole="button"
            disabled={view.busy || transcribing}
            style={[
              styles.primaryPill,
              listening && styles.pillButtonDanger,
              (view.busy || transcribing) && styles.disabled,
            ]}
            onPress={toggle}
          >
            {transcribing ? (
              <ActivityIndicator size="small" color={colors.surface} />
            ) : (
              <Icon
                name={listening ? "stop-circle-outline" : "mic-outline"}
                size={16}
                color={colors.surface}
              />
            )}
            <Text style={styles.primaryPillText}>
              {transcribing
                ? t(locale, "লেখা হচ্ছে…", "Writing…")
                : listening
                  ? `${t(locale, "থামুন", "Stop")} · ${formatTimer(elapsed, locale)}`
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
              <Text style={styles.pillText}>
                {t(locale, "সহায়তা", "Help")}
              </Text>
            </Pressable>
            <View style={styles.switchWrap}>
              <Text style={styles.switchLabel}>
                {t(locale, "স্বয়ংক্রিয়ভাবে পড়ুন", "Auto-read")}
              </Text>
              <Switch
                accessibilityLabel={t(
                  locale,
                  "স্বয়ংক্রিয়ভাবে পড়ুন",
                  "Auto-read",
                )}
                value={auto}
                onValueChange={setAuto}
                trackColor={{ false: colors.border, true: colors.brand }}
              />
            </View>
            <Pressable
              accessibilityRole="button"
              style={styles.pillButton}
              onPress={() =>
                setRate(rate === 1 ? 1.25 : rate === 1.25 ? 0.75 : 1)
              }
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
    flexDirection: "row",
    gap: 6,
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
    flexDirection: "row",
    gap: 6,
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
    opacity: 0.65,
  },
  dictateWrap: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: spacing.sm,
  },
  compactBtn: {
    minWidth: 44,
    height: 44,
    flexDirection: "row",
    gap: 4,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "#D8E9DE",
    backgroundColor: colors.brandPale,
    alignItems: "center",
    justifyContent: "center",
  },
  compactBtnRecording: {
    paddingHorizontal: 10,
    backgroundColor: colors.danger,
    borderColor: colors.danger,
  },
  compactTimerText: {
    fontSize: 12,
    fontWeight: "700",
    color: colors.surface,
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
