"use client";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { dictatedNumber } from "@palito/shared/bangla-voice";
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

let sessionMicConsent = false;
let activeSpeakId: string | null = null;
let speakSerial = 0;
const speakListeners = new Set<() => void>();

function notifySpeakListeners() {
  speakListeners.forEach((listener) => listener());
}

function subscribeSpeak(listener: () => void) {
  speakListeners.add(listener);
  return () => {
    speakListeners.delete(listener);
  };
}

function getActiveSpeakId() {
  return activeSpeakId;
}

export function stopFarmerSpeech() {
  speakSerial += 1;
  activeSpeakId = null;
  if (typeof window !== "undefined") {
    window.speechSynthesis?.cancel();
  }
  notifySpeakListeners();
}

function pickBrowserVoice(preferredLocale: UiLocale): {
  voice: SpeechSynthesisVoice;
  mode: "bn" | "en";
} | null {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const allVoices = window.speechSynthesis.getVoices();
  if (!allVoices.length) return null;

  const bnVoices = allVoices.filter((v) => /^bn\b/i.test(v.lang));
  const enVoices = allVoices.filter((v) => /^en\b/i.test(v.lang));

  if (preferredLocale === "en") {
    const en =
      enVoices.find((v) => v.localService) ??
      enVoices[0] ??
      allVoices.find((v) => v.localService) ??
      allVoices[0];
    return en ? { voice: en, mode: "en" } : null;
  }

  const bn =
    bnVoices.find((v) => v.localService && /^bn-BD$/i.test(v.lang)) ??
    bnVoices.find((v) => v.localService) ??
    bnVoices[0];
  if (bn) return { voice: bn, mode: "bn" };

  const fallbackEn =
    enVoices.find((v) => v.localService) ??
    enVoices[0] ??
    allVoices.find((v) => v.localService) ??
    allVoices[0];
  return fallbackEn ? { voice: fallbackEn, mode: "en" } : null;
}

export function speakFarmerText(
  id: string,
  textBn: string,
  textEn: string,
  locale: UiLocale = "bn",
) {
  if (activeSpeakId === id) {
    stopFarmerSpeech();
    return;
  }
  stopFarmerSpeech();
  if (typeof window === "undefined" || !window.speechSynthesis) return;

  const speech = window.speechSynthesis;
  const chosen = pickBrowserVoice(locale);
  const copy =
    locale === "en"
      ? textEn || textBn
      : chosen?.mode === "en"
        ? textEn || textBn
        : textBn || textEn;
  const parts = copy.match(/[\s\S]{1,180}(?:\s|$)|[\s\S]{1,180}/g) ?? [];
  if (!parts.length) return;

  const runId = speakSerial;
  activeSpeakId = id;
  notifySpeakListeners();

  function next() {
    if (speakSerial !== runId) return;
    const chunk = parts.shift();
    if (!chunk) {
      activeSpeakId = null;
      notifySpeakListeners();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(chunk);
    if (chosen) {
      utterance.voice = chosen.voice;
      utterance.lang = chosen.voice.lang;
    } else {
      utterance.lang = locale === "bn" ? "bn-BD" : "en-US";
    }
    utterance.rate = 0.96;
    utterance.onend = next;
    utterance.onerror = () => {
      if (speakSerial === runId) {
        activeSpeakId = null;
        notifySpeakListeners();
      }
    };
    speech.speak(utterance);
  }
  next();
}

export function VoiceSpeakButton({
  id,
  textBn,
  textEn,
  locale = "bn",
  variant = "icon",
  label,
  dark = false,
}: {
  id: string;
  textBn: string;
  textEn: string;
  locale?: UiLocale;
  variant?: "icon" | "guide";
  label?: string;
  dark?: boolean;
}) {
  const currentId = useSyncExternalStore(
    subscribeSpeak,
    getActiveSpeakId,
    () => null,
  );
  const speaking = currentId === id;

  // Prime browser voice list once on mount
  useEffect(() => {
    if (typeof window !== "undefined" && window.speechSynthesis) {
      window.speechSynthesis.getVoices();
    }
  }, []);

  if (variant === "guide") {
    const idleLabel =
      label ?? t(locale, "এই পাতার নির্দেশনা শুনুন", "Page Voice Guide");
    return (
      <button
        type="button"
        aria-pressed={speaking}
        aria-label={speaking ? t(locale, "শোনা বন্ধ করুন", "Stop voice guide") : idleLabel}
        onClick={() => speakFarmerText(id, textBn, textEn, locale)}
        className={`inline-flex min-h-11 items-center gap-2 rounded-[10px] border px-3.5 text-xs sm:text-sm font-semibold transition-colors cursor-pointer ${
          speaking
            ? "border-[#BE123C] bg-[#FFF1F2] text-[#BE123C] hover:bg-[#FFE4E6]"
            : "border-[#D8E9DE] bg-white text-[#0F602D] hover:bg-[#EBF4EE]"
        }`}
      >
        <WebIcon
          name={speaking ? "stop" : "volume"}
          className="h-4 w-4 shrink-0"
        />
        <span>{speaking ? t(locale, "থামুন", "Stop") : idleLabel}</span>
      </button>
    );
  }

  return (
    <button
      type="button"
      aria-pressed={speaking}
      aria-label={
        speaking
          ? t(locale, "শোনা বন্ধ করুন", "Stop reading")
          : label ?? t(locale, "শুনে নিন", "Listen to this message")
      }
      title={
        speaking
          ? t(locale, "শোনা বন্ধ করুন", "Stop")
          : label ?? t(locale, "শুনে নিন", "Listen")
      }
      onClick={(event) => {
        event.stopPropagation();
        speakFarmerText(id, textBn, textEn, locale);
      }}
      className={`inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full border transition-colors cursor-pointer ${
        speaking
          ? "border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]"
          : dark
            ? "border-white/25 bg-white/10 text-white hover:bg-white/20"
            : "border-[#D8E9DE] bg-[#EBF4EE]/70 text-[#0F602D] hover:bg-[#D8E9DE]"
      }`}
    >
      <WebIcon
        name={speaking ? "stop" : "volume"}
        className="h-4 w-4 shrink-0"
      />
    </button>
  );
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
      setStatus("এই ব্রাউজারে মাইক্রোফোন সাপোর্ট নেই");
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
          "কথা শনাক্ত করতে ব্রাউজার আপনার কণ্ঠ অনলাইনে পাঠাতে পারে। রাজি আছেন?",
        )
      ) {
        return;
      }
      sessionMicConsent = true;
    }
    stopFarmerSpeech();
    try {
      const mic = new Engine();
      active.current = mic;
      mic.lang = lang;
      mic.interimResults = false;
      setListening(true);
      setStatus("শুনছি…");
      mic.onresult = (e) => {
        if (active.current !== mic) return;
        const text = e.results[0]?.[0]?.transcript?.trim();
        if (text) {
          setStatus("");
          onText(text);
        }
      };
      mic.onerror = (event) => {
        if (active.current !== mic) return;
        setListening(false);
        if (event?.error === "not-allowed") {
          setStatus("মাইক্রোফোনের অনুমতি দিন");
        } else {
          setStatus("শোনা যায়নি");
        }
      };
      mic.onend = () => {
        if (active.current === mic) {
          active.current = null;
          setListening(false);
          setStatus((old) => (old === "শুনছি…" ? "" : old));
        }
      };
      mic.start();
    } catch {
      active.current = null;
      setListening(false);
      setStatus("মাইক্রোফোন চালু করা যায়নি");
    }
  }
  return { listen, status, listening };
}

export function Dictate({
  label,
  numeric,
  onValue,
  locale = "bn",
  compact = false,
}: {
  label: string;
  numeric: boolean;
  onValue: (value: string) => void;
  locale?: UiLocale;
  compact?: boolean;
}) {
  const [error, setError] = useState("");
  const { listen, status, listening } = useMic(
    (text) => {
      const value = numeric ? dictatedNumber(text) : text;
      setError(
        value
          ? ""
          : t(locale, "সংখ্যা বোঝা যায়নি", "Could not recognize number"),
      );
      if (value) onValue(value);
    },
    locale === "en" ? "en-US" : "bn-BD",
  );

  if (compact) {
    return (
      <button
        type="button"
        aria-label={
          listening
            ? t(locale, "শোনা বন্ধ করুন", "Stop listening")
            : label
        }
        aria-pressed={listening}
        title={listening ? t(locale, "শুনছি…", "Listening…") : label}
        onClick={listen}
        className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border transition-colors cursor-pointer ${
          listening
            ? "border-[#BE123C] bg-[#FFF1F2] text-[#BE123C]"
            : "border-[#CBD5E1] bg-white text-[#0F602D] hover:border-[#15803D] hover:bg-[#EBF4EE]"
        }`}
      >
        <WebIcon name={listening ? "stop" : "mic"} className="h-4 w-4 shrink-0" />
      </button>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        aria-label={`${t(locale, "বলুন", "Speak")} — ${label}`}
        aria-pressed={listening}
        className={
          listening
            ? "inline-flex min-h-10 items-center gap-1.5 rounded-[10px] border border-[#BE123C] bg-[#FFF1F2] px-3 py-1.5 text-xs font-semibold text-[#BE123C] cursor-pointer"
            : "inline-flex min-h-10 items-center gap-1.5 rounded-[10px] border border-[#D8E9DE] bg-[#EBF4EE]/60 px-3 py-1.5 text-xs font-semibold text-[#0F602D] transition-colors hover:bg-[#D8E9DE] cursor-pointer"
        }
        type="button"
        onClick={listen}
      >
        <WebIcon name={listening ? "stop" : "mic"} className="h-3.5 w-3.5 shrink-0" />
        <span>
          {listening
            ? t(locale, "শুনছি…", "Listening…")
            : t(locale, "বলুন", "Speak")}
        </span>
      </button>
      {(status || error) && (
        <span role="status" className="text-xs text-[#475569]">
          {status} {error}
        </span>
      )}
    </span>
  );
}
