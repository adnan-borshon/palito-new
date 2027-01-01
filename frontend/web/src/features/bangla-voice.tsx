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
let activeAudio: HTMLAudioElement | null = null;
let speakSerial = 0;
let voicesListenerAttached = false;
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

function ensureVoicesReady() {
  if (typeof window === "undefined" || !window.speechSynthesis) return;
  window.speechSynthesis.getVoices();
  if (!voicesListenerAttached) {
    voicesListenerAttached = true;
    window.speechSynthesis.addEventListener?.("voiceschanged", () => {
      window.speechSynthesis.getVoices();
    });
  }
}

export function stopFarmerSpeech() {
  speakSerial += 1;
  activeSpeakId = null;
  if (activeAudio) {
    try {
      activeAudio.pause();
      activeAudio.removeAttribute("src");
      activeAudio.load();
    } catch {
      // Ignore cleanup errors
    }
    activeAudio = null;
  }
  if (typeof window !== "undefined") {
    window.speechSynthesis?.cancel();
  }
  notifySpeakListeners();
}

function splitSpeechChunks(text: string, maxLen = 160): string[] {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (!normalized) return [];
  const sentences = normalized.split(/(?<=[।.!?])\s+/);
  const chunks: string[] = [];
  let buffer = "";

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
        slice.lastIndexOf(", "),
        slice.lastIndexOf("; "),
        slice.lastIndexOf(" "),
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
        buffer = "";
      }
    }
  }
  if (buffer) pushChunk(buffer);
  return chunks;
}

function pickBrowserVoice(preferredLocale: UiLocale): SpeechSynthesisVoice | null {
  if (typeof window === "undefined" || !window.speechSynthesis) return null;
  const allVoices = window.speechSynthesis.getVoices();
  if (!allVoices.length) return null;

  if (preferredLocale === "bn") {
    const bnVoices = allVoices.filter(
      (v) => /^bn\b/i.test(v.lang) || /bengali|bangla/i.test(v.name),
    );
    if (!bnVoices.length) return null;
    return (
      bnVoices.find((v) => /^bn-BD$/i.test(v.lang) && /natural|online|google/i.test(v.name)) ??
      bnVoices.find((v) => /^bn-BD$/i.test(v.lang)) ??
      bnVoices.find((v) => /natural|online|google/i.test(v.name)) ??
      bnVoices[0] ??
      null
    );
  }

  const enVoices = allVoices.filter((v) => /^en\b/i.test(v.lang));
  return (
    enVoices.find((v) => v.localService) ??
    enVoices[0] ??
    null
  );
}

function speakWithBrowserSynthesis(
  chunks: string[],
  voice: SpeechSynthesisVoice | null,
  lang: "bn" | "en",
  runId: number,
) {
  if (typeof window === "undefined" || !window.speechSynthesis) {
    if (speakSerial === runId) {
      activeSpeakId = null;
      notifySpeakListeners();
    }
    return;
  }
  const speech = window.speechSynthesis;
  const queue = [...chunks];

  function next() {
    if (speakSerial !== runId) return;
    const chunk = queue.shift();
    if (!chunk) {
      activeSpeakId = null;
      notifySpeakListeners();
      return;
    }
    const utterance = new SpeechSynthesisUtterance(chunk);
    if (voice) {
      utterance.voice = voice;
      utterance.lang = voice.lang;
    } else {
      utterance.lang = lang === "bn" ? "bn-BD" : "en-US";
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

function speakWithTtsAudio(
  chunks: string[],
  lang: "bn" | "en",
  runId: number,
) {
  const queue = [...chunks];

  function playNext() {
    if (speakSerial !== runId) return;
    const chunk = queue.shift();
    if (!chunk) {
      activeAudio = null;
      activeSpeakId = null;
      notifySpeakListeners();
      return;
    }
    const url = `/api/tts?lang=${lang}&text=${encodeURIComponent(chunk)}`;
    const audio = new Audio(url);
    activeAudio = audio;
    audio.onended = () => {
      if (activeAudio === audio) activeAudio = null;
      playNext();
    };
    audio.onerror = () => {
      if (activeAudio === audio) activeAudio = null;
      if (speakSerial !== runId) return;
      // Offline / network fallback: attempt browser speech in the exact requested language (never switch bn -> en)
      speakWithBrowserSynthesis([chunk, ...queue], pickBrowserVoice(lang), lang, runId);
    };
    void audio.play().catch(() => {
      if (activeAudio === audio) activeAudio = null;
      if (speakSerial !== runId) return;
      speakWithBrowserSynthesis([chunk, ...queue], pickBrowserVoice(lang), lang, runId);
    });
  }

  playNext();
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
  if (typeof window === "undefined") return;

  ensureVoicesReady();

  // Strictly match the active UI language: Bangla mode ALWAYS speaks Bangla; English mode ALWAYS speaks English.
  const copy = locale === "en" ? textEn || textBn : textBn || textEn;
  const chunks = splitSpeechChunks(copy, 160);
  if (!chunks.length) return;

  const runId = speakSerial;
  activeSpeakId = id;
  notifySpeakListeners();

  const chosenVoice = pickBrowserVoice(locale);
  if (locale === "bn") {
    // Use real Bangla voice if browser provides one; otherwise stream genuine Bangla TTS audio via /api/tts
    if (chosenVoice) {
      speakWithBrowserSynthesis(chunks, chosenVoice, "bn", runId);
    } else {
      speakWithTtsAudio(chunks, "bn", runId);
    }
    return;
  }

  if (chosenVoice && window.speechSynthesis) {
    speakWithBrowserSynthesis(chunks, chosenVoice, "en", runId);
  } else {
    speakWithTtsAudio(chunks, "en", runId);
  }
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

  // Prime browser voice list (including async voiceschanged) once on mount
  useEffect(() => {
    ensureVoicesReady();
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
