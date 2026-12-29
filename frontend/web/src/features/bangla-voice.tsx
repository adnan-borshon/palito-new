"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SpokenView } from "@palito/shared/bangla-voice";
import type { CareWorkspace } from "@palito/shared/care";
import {
  dictatedNumber,
  narrate,
  narrateEnglish,
  parseVoiceCommand,
  voiceCommandExamplesForRole,
} from "@palito/shared/bangla-voice";
import { t, type UiLocale } from "@palito/shared/i18n";
import { WebIcon } from "@/components/ui";

interface Recognition {
  lang: string;
  interimResults?: boolean;
  start(): void;
  abort(): void;
  onresult: (event: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onerror: (event?: { error?: string }) => void;
  onend: () => void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

const missing =
  "কণ্ঠস্বর চালু করা যায়নি · No speech voice is available in this browser.";
const englishFallbackNotice =
  "বাংলা কণ্ঠ ডিভাইসে নেই — ইংরেজি কণ্ঠে শোনানো হচ্ছে · Using system English voice (install Bangla TTS in OS settings for Bangla speech).";
const pillButton =
  "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#D8E9DE] bg-[#EBF4EE]/60 px-3 py-2 text-xs sm:text-sm font-semibold text-[#0F602D] transition-colors hover:bg-[#D8E9DE] cursor-pointer disabled:opacity-50";

let sessionMicConsent = false;
let sessionRemoteTtsConsent = false;

function useAvailableVoices() {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>(() =>
    typeof window !== "undefined" && window.speechSynthesis
      ? window.speechSynthesis.getVoices()
      : [],
  );

  useEffect(() => {
    if (typeof window === "undefined" || !window.speechSynthesis) return;
    const synth = window.speechSynthesis;
    const update = () => setVoices(synth.getVoices());
    update();
    synth.addEventListener?.("voiceschanged", update);
    const prev = synth.onvoiceschanged;
    synth.onvoiceschanged = update;
    return () => {
      synth.removeEventListener?.("voiceschanged", update);
      if (synth.onvoiceschanged === update) synth.onvoiceschanged = prev;
    };
  }, []);

  return voices;
}

function selectVoice(allVoices: SpeechSynthesisVoice[]) {
  const bnVoices = allVoices.filter((v) => /^bn\b/i.test(v.lang));
  const bnVoice =
    bnVoices.find((v) => v.localService && /^bn-BD$/i.test(v.lang)) ??
    bnVoices.find((v) => v.localService) ??
    bnVoices[0];
  if (bnVoice) {
    return { voice: bnVoice, mode: "bn" as const };
  }
  const enVoices = allVoices.filter((v) => /^en\b/i.test(v.lang));
  const fallback =
    enVoices.find((v) => v.localService) ??
    enVoices[0] ??
    allVoices.find((v) => v.localService) ??
    allVoices[0];
  if (fallback) {
    return { voice: fallback, mode: "en" as const };
  }
  return null;
}

function useMic(onText: (text: string) => void, lang = "bn-BD") {
  const active = useRef<Recognition | null>(null);
  const [status, setStatus] = useState("");
  const [listening, setListening] = useState(false);

  useEffect(
    () => () => {
      const old = active.current;
      active.current = null;
      old?.abort();
    },
    [],
  );

  function listen() {
    const win = window as SpeechWindow;
    const Engine = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Engine) {
      setStatus(
        "এই ব্রাউজারে মাইক্রোফোন সাপোর্ট নেই · Speech recognition requires Chrome or Edge.",
      );
      return;
    }
    if (active.current) {
      active.current.abort();
      setListening(false);
      return;
    }
    if (!sessionMicConsent) {
      if (
        !window.confirm(
          "বাংলা শনাক্ত করতে ব্রাউজার আপনার কণ্ঠ অনলাইনে পাঠাতে পারে। রাজি আছেন?",
        )
      ) {
        return;
      }
      sessionMicConsent = true;
    }
    window.speechSynthesis?.cancel();
    try {
      const mic = new Engine();
      active.current = mic;
      mic.lang = lang;
      mic.interimResults = false;
      setListening(true);
      setStatus("বলুন… Listening");
      mic.onresult = (e) => {
        if (active.current !== mic) return;
        const text = e.results[0]?.[0]?.transcript?.trim();
        if (text) {
          setStatus(text);
          onText(text);
        }
      };
      mic.onerror = (event) => {
        if (active.current !== mic) return;
        setListening(false);
        if (event?.error === "not-allowed") {
          setStatus(
            "মাইক্রোফোনের অনুমতি বন্ধ আছে · Allow microphone permission in browser settings.",
          );
        } else {
          setStatus("শোনা যায়নি। অনুমতি যাচাই করুন · Could not hear speech.");
        }
      };
      mic.onend = () => {
        if (active.current === mic) {
          active.current = null;
          setListening(false);
          setStatus((old) =>
            old === "বলুন… Listening" ? "আবার চেষ্টা করুন · Try again." : old,
          );
        }
      };
      mic.start();
    } catch {
      active.current = null;
      setListening(false);
      setStatus("মাইক্রোফোন চালু করা যায়নি · Microphone could not start.");
    }
  }
  return { listen, status, listening };
}

export function Dictate({
  label,
  numeric,
  onValue,
}: {
  label: string;
  numeric: boolean;
  onValue: (value: string) => void;
}) {
  const [error, setError] = useState("");
  const { listen, status, listening } = useMic((text) => {
    const value = numeric ? dictatedNumber(text) : text;
    setError(value ? "যাচাই করুন" : "সংখ্যা বোঝা যায়নি");
    if (value) onValue(value);
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        aria-label={`বলুন — ${label}`}
        aria-pressed={listening}
        className={
          listening
            ? "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#BE123C] bg-[#FFF1F2] px-3 py-2 text-xs sm:text-sm font-semibold text-[#BE123C] cursor-pointer"
            : pillButton
        }
        type="button"
        onClick={listen}
      >
        <WebIcon name="radio" className="h-3.5 w-3.5 shrink-0" />
        <span>{listening ? "শুনছি…" : "বলুন"}</span>
      </button>
      <span role="status" className="text-xs text-[#475569]">
        {status} {error}
      </span>
    </span>
  );
}

export function BanglaVoice({
  view,
  workspace,
  operations,
  isVet = false,
  locale = "bn",
}: {
  view: SpokenView;
  workspace?: CareWorkspace;
  operations: boolean;
  isVet?: boolean;
  locale?: UiLocale;
}) {
  const [rate, setRate] = useState(1);
  const [message, setMessage] = useState("");
  const [auto, setAuto] = useState(false);
  const [showSettings, setShowSettings] = useState(false);
  const voices = useAvailableVoices();
  const examples = voiceCommandExamplesForRole(isVet);
  const textBn = narrate(view);
  const textEn = narrateEnglish(view);
  const [requested, requestRead] = useState<SpokenView["cards"]>();
  const serial = useRef(0);

  const stop = useCallback(() => {
    serial.current++;
    window.speechSynthesis?.cancel();
  }, []);

  const speak = useCallback(
    (copyBn: string, copyEn: string, speed: number) => {
      stop();
      const speech = window.speechSynthesis;
      const liveVoices = speech?.getVoices() ?? [];
      const chosen = selectVoice(liveVoices.length ? liveVoices : voices);
      if (!speech || !chosen) {
        setMessage(missing);
        void new Audio("/voice/no-voice.wav").play().catch(() => {});
        return;
      }
      if (!chosen.voice.localService && !sessionRemoteTtsConsent) {
        if (
          !window.confirm(
            "কণ্ঠ তৈরি করতে এই তথ্য অনলাইনে পাঠানো হবে। রাজি আছেন?",
          )
        ) {
          return;
        }
        sessionRemoteTtsConsent = true;
      }
      setMessage(chosen.mode === "en" ? englishFallbackNotice : "");
      const copy = chosen.mode === "bn" ? copyBn : copyEn;
      const id = serial.current;
      const parts = copy.match(/[\s\S]{1,190}(?:\s|$)|[\s\S]{1,190}/g) ?? [];
      function next() {
        if (serial.current !== id || !parts.length) return;
        const line = new SpeechSynthesisUtterance(parts.shift()!);
        line.voice = chosen!.voice;
        line.lang = chosen!.voice.lang;
        line.rate = speed;
        line.onend = next;
        line.onerror = () => {
          if (serial.current === id) setMessage(missing);
        };
        speech.speak(line);
      }
      next();
    },
    [stop, voices],
  );

  useEffect(() => {
    const liveVoices =
      typeof window !== "undefined" ? window.speechSynthesis?.getVoices() ?? [] : [];
    const available = liveVoices.length ? liveVoices : voices;
    if (auto && available.some((v) => v.localService)) {
      const timer = setTimeout(() => speak(textBn, textEn, rate), 250);
      return () => {
        clearTimeout(timer);
        stop();
      };
    }
    return stop;
  }, [auto, textBn, textEn, rate, speak, stop, voices]);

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
        if (!auto) speak(textBn, textEn, rate);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [requested, view.cards, view.form, view.busy, auto, textBn, textEn, rate, speak]);

  const runVoiceCommand = useCallback(
    (transcript: string) => {
      const command = parseVoiceCommand(transcript);
      if (command === "stop") {
        setAuto(false);
        stop();
      } else if (command === "read") {
        speak(textBn, textEn, rate);
      } else if (command && !operations && !view.form) {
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
          "নির্দেশ বোঝা যায়নি। বলুন: 'আমার গরুগুলো দেখাও' বা 'Show visits' · Command not recognized.",
        );
      }
    },
    [operations, rate, speak, stop, textBn, textEn, view.cards, view.form, workspace],
  );

  const { listen, status, listening } = useMic(runVoiceCommand);

  return (
    <section
      aria-label={t(locale, "বাংলা সহায়তা", "Voice assistant")}
      className="rounded-[16px] border border-[#D8E9DE] bg-white p-3.5 sm:p-4 shadow-2xs space-y-2.5"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF4EE] px-2.5 py-1 text-xs font-bold text-[#0F602D]">
            <WebIcon name="radio" className="h-3.5 w-3.5 shrink-0" />
            {t(locale, "বাংলা কণ্ঠ", "Voice")}
          </span>
          {!operations && !view.form && (
            <button
              type="button"
              aria-pressed={listening}
              className={
                listening
                  ? "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#BE123C] bg-[#BE123C] px-3 py-2 text-xs sm:text-sm font-semibold text-white cursor-pointer"
                  : "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#15803D] bg-[#15803D] px-3 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#0F602D] cursor-pointer disabled:opacity-50"
              }
              onClick={listen}
              disabled={view.busy}
            >
              <WebIcon name="radio" className="h-3.5 w-3.5 shrink-0" />
              <span>
                {listening
                  ? t(locale, "শুনছি… থামান", "Listening… Stop")
                  : t(locale, "নির্দেশ বলুন", "Speak command")}
              </span>
            </button>
          )}
          <button
            type="button"
            className={pillButton}
            onClick={() => speak(textBn, textEn, rate)}
          >
            {t(locale, "শুনুন / আবার শুনুন", "Read aloud")}
          </button>
          <button
            type="button"
            className={pillButton}
            onClick={() => {
              setAuto(false);
              stop();
            }}
          >
            {t(locale, "থামুন", "Stop")}
          </button>
        </div>
        <button
          type="button"
          aria-expanded={showSettings}
          onClick={() => setShowSettings((open) => !open)}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs font-semibold text-[#475569] hover:bg-[#EBF4EE]/60"
        >
          <span>
            {!operations && !view.form
              ? t(locale, "কী বলতে পারেন ও সেটিংস", "Commands & settings")
              : t(locale, "কণ্ঠ সেটিংস", "Voice settings")}
          </span>
          <WebIcon name="chevron-right" className="h-4 w-4 shrink-0" />
        </button>
      </div>

      {showSettings && (
        <div className="space-y-2.5 border-t border-[#E2E8F0] pt-2.5 px-1">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              className={pillButton}
              onClick={() =>
                void new Audio("/voice/help.wav")
                  .play()
                  .catch(() => speak(textBn, textEn, rate))
              }
            >
              {t(locale, "সহায়তা", "Help")}
            </button>
            <label className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#E2E8F0] bg-white px-2.5 text-xs sm:text-sm font-semibold text-[#475569]">
              {t(locale, "গতি", "Speed")}{" "}
              <select
                className="rounded-md border border-[#CBD5E1] bg-white px-2 py-1 text-xs sm:text-sm font-semibold text-[#1F2937]"
                value={rate}
                onChange={(e) => setRate(Number(e.target.value))}
              >
                {[0.75, 1, 1.25].map((r) => (
                  <option key={r}>{r}</option>
                ))}
              </select>
            </label>
            <label className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#E2E8F0] bg-white px-3 text-xs sm:text-sm font-semibold text-[#1F2937] cursor-pointer">
              <input
                type="checkbox"
                className="size-5 shrink-0 accent-[#15803D]"
                checked={auto}
                onChange={(e) => setAuto(e.target.checked)}
              />{" "}
              {t(locale, "নিজে পড়ুন (স্থানীয় কণ্ঠ)", "Auto read (local voice)")}
            </label>
          </div>
          {!operations && !view.form && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold text-[#475569]">
                {t(locale, "বলুন অথবা ট্যাপ করুন:", "Speak or tap a safe command:")}
              </p>
              <div className="flex flex-wrap gap-1.5">
                {examples.map((example) => (
                  <button
                    key={example.command}
                    type="button"
                    disabled={view.busy}
                    onClick={() => runVoiceCommand(example.phraseBn)}
                    className="inline-flex min-h-11 items-center gap-1 rounded-[10px] border border-[#D8E9DE] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#0F602D] hover:bg-[#EBF4EE] cursor-pointer"
                  >
                    <span>
                      {locale === "en" ? example.phraseEn : example.phraseBn}
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {(status || message) && (
        <p role="status" className="text-xs sm:text-sm text-[#475569]">
          {status} {message}
        </p>
      )}
    </section>
  );
}
