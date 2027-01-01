"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import {
  banglaDigits,
  dictatedNumber,
  type VoiceFieldKind,
} from "@palito/shared/bangla-voice";
import { t, type UiLocale } from "@palito/shared/i18n";
import { WebIcon } from "@/components/ui";
import { csrf } from "@/lib/csrf";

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
  nextPhrase?: unknown;
};

const MAX_WEB_RECORD_SECONDS = 25;
const MAX_WEB_UPLOAD_BYTES = 2_097_152;
let activeWebSession: { id: symbol; cancel: () => void } | null = null;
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

function hasSyntheticSpeechRecognition(win: SpeechWindow): boolean {
  const Engine = win.SpeechRecognition ?? win.webkitSpeechRecognition;
  if (!Engine) return false;
  if (typeof win.nextPhrase === "string") return true;
  try {
    return !/\[native code\]/.test(Function.prototype.toString.call(Engine));
  } catch {
    return false;
  }
}

function pickWebRecorderMime(): string {
  if (typeof MediaRecorder === "undefined" || !MediaRecorder.isTypeSupported) {
    return "";
  }
  const candidates = [
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/mp4",
    "audio/ogg;codecs=opus",
    "audio/ogg",
  ];
  return candidates.find((mime) => MediaRecorder.isTypeSupported(mime)) ?? "";
}

function formatWebTimer(seconds: number, locale: UiLocale): string {
  const clamped = Math.max(0, Math.min(99, seconds));
  const raw = `0:${String(clamped).padStart(2, "0")}`;
  return locale === "bn" ? banglaDigits(raw) : raw;
}

function useMic(options: {
  onText: (text: string) => void;
  locale: UiLocale;
  fieldKind: VoiceFieldKind;
  fieldLabel: string;
}) {
  const { onText, locale, fieldKind, fieldLabel } = options;
  const ownerId = useRef(Symbol("web-voice-recorder"));
  const onTextRef = useRef(onText);
  useEffect(() => {
    onTextRef.current = onText;
  }, [onText]);

  const activeSpeechRef = useRef<Recognition | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const discardOnStopRef = useRef(false);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const clearStatusRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mountedRef = useRef(true);

  const [phase, setPhase] = useState<"idle" | "recording" | "transcribing">(
    "idle",
  );
  const phaseRef = useRef<"idle" | "recording" | "transcribing">("idle");
  const setPhaseSafe = useCallback(
    (next: "idle" | "recording" | "transcribing") => {
      phaseRef.current = next;
      if (mountedRef.current) setPhase(next);
    },
    [],
  );

  const [elapsed, setElapsed] = useState(0);
  const [status, setStatus] = useState("");

  const clearTimers = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (clearStatusRef.current) {
      clearTimeout(clearStatusRef.current);
      clearStatusRef.current = null;
    }
  }, []);

  const showTransientStatus = useCallback((message: string, autoClearMs = 0) => {
    if (clearStatusRef.current) {
      clearTimeout(clearStatusRef.current);
      clearStatusRef.current = null;
    }
    if (!mountedRef.current) return;
    setStatus(message);
    if (autoClearMs > 0) {
      clearStatusRef.current = setTimeout(() => {
        if (mountedRef.current) setStatus("");
      }, autoClearMs);
    }
  }, []);

  const stopStream = useCallback(() => {
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors
        }
      }
      streamRef.current = null;
    }
  }, []);

  const cancelActive = useCallback(() => {
    clearTimers();
    if (activeSpeechRef.current) {
      const old = activeSpeechRef.current;
      activeSpeechRef.current = null;
      try {
        old.abort();
      } catch {
        // Ignore abort errors
      }
    }
    if (recorderRef.current) {
      discardOnStopRef.current = true;
      const oldRec = recorderRef.current;
      recorderRef.current = null;
      if (oldRec.state !== "inactive") {
        try {
          oldRec.stop();
        } catch {
          // Ignore stop errors
        }
      }
    }
    chunksRef.current = [];
    stopStream();
    if (activeWebSession?.id === ownerId.current) {
      activeWebSession = null;
    }
    setPhaseSafe("idle");
    if (mountedRef.current) setElapsed(0);
  }, [clearTimers, setPhaseSafe, stopStream]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelActive();
    };
  }, [cancelActive]);

  const startBrowserSpeechFallback = useCallback(() => {
    const win = window as SpeechWindow;
    const Engine = win.SpeechRecognition ?? win.webkitSpeechRecognition;
    if (!Engine) {
      showTransientStatus(
        t(
          locale,
          "এই ব্রাউজারে মাইক্রোফোন সাপোর্ট নেই।",
          "Microphone is not supported in this browser.",
        ),
        5000,
      );
      return;
    }
    stopFarmerSpeech();
    try {
      const mic = new Engine();
      activeSpeechRef.current = mic;
      activeWebSession = { id: ownerId.current, cancel: cancelActive };
      mic.lang = locale === "en" ? "en-US" : "bn-BD";
      mic.interimResults = false;
      setPhaseSafe("recording");
      setStatus(t(locale, "শুনছি…", "Listening…"));
      mic.onresult = (e) => {
        if (activeSpeechRef.current !== mic) return;
        const text = e.results[0]?.[0]?.transcript?.trim();
        if (text) {
          setStatus("");
          onTextRef.current(text);
        }
      };
      mic.onerror = (event) => {
        if (activeSpeechRef.current !== mic) return;
        activeSpeechRef.current = null;
        if (activeWebSession?.id === ownerId.current) {
          activeWebSession = null;
        }
        setPhaseSafe("idle");
        if (event?.error === "not-allowed") {
          showTransientStatus(
            t(locale, "মাইক্রোফোনের অনুমতি দিন", "Allow microphone permission"),
            5000,
          );
        } else {
          showTransientStatus(
            t(locale, "শোনা যায়নি — আবার বলুন", "Didn't catch that — try again"),
            5000,
          );
        }
      };
      mic.onend = () => {
        if (activeSpeechRef.current === mic) {
          activeSpeechRef.current = null;
          if (activeWebSession?.id === ownerId.current) {
            activeWebSession = null;
          }
          setPhaseSafe("idle");
          setStatus((old) =>
            old === "শুনছি…" || old === "Listening…" ? "" : old,
          );
        }
      };
      mic.start();
    } catch {
      activeSpeechRef.current = null;
      setPhaseSafe("idle");
      showTransientStatus(
        t(
          locale,
          "মাইক্রোফোন চালু করা যায়নি",
          "Could not start microphone",
        ),
        5000,
      );
    }
  }, [cancelActive, locale, setPhaseSafe, showTransientStatus]);

  const transcribeBlob = useCallback(
    async (blob: Blob, preferredMime: string) => {
      if (blob.size < 100) {
        setPhaseSafe("idle");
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
      if (blob.size > MAX_WEB_UPLOAD_BYTES) {
        setPhaseSafe("idle");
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

      setPhaseSafe("transcribing");
      showTransientStatus(t(locale, "লেখা হচ্ছে…", "Writing…"));

      try {
        const token = await csrf();
        const params = new URLSearchParams({
          locale,
          fieldKind,
          ...(fieldLabel ? { fieldLabel: fieldLabel.slice(0, 80) } : {}),
        });
        const rawType = (blob.type || preferredMime || "audio/webm")
          .split(";")[0]!
          .trim();
        const res = await fetch(`/api/v1/ai/transcribe?${params.toString()}`, {
          method: "POST",
          credentials: "same-origin",
          headers: {
            "Content-Type": rawType || "audio/webm",
            "X-CSRF-Token": token,
          },
          body: await blob.arrayBuffer(),
        });

        if (res.status === 429) {
          showTransientStatus(
            t(
              locale,
              "দৈনিক কণ্ঠ সীমা পূর্ণ হয়েছে। হাতে লিখুন।",
              "Daily voice limit reached. Please type instead.",
            ),
            6000,
          );
          return;
        }
        if (res.status === 503) {
          showTransientStatus(
            t(
              locale,
              "কণ্ঠ সেবা সাময়িকভাবে ব্যস্ত। একটু পর চেষ্টা করুন বা হাতে লিখুন।",
              "Voice service is temporarily busy. Try again or type.",
            ),
            6000,
          );
          return;
        }
        if (!res.ok) {
          throw new Error(`status-${res.status}`);
        }

        const data = (await res.json()) as { text?: string };
        const transcript = data.text?.trim() ?? "";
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
        onTextRef.current(transcript);
        showTransientStatus(
          t(locale, "বসানো হয়েছে — যাচাই করুন", "Added — please review"),
          4000,
        );
      } catch {
        showTransientStatus(
          t(
            locale,
            "কথা রূপান্তর করা যায়নি। আবার চেষ্টা করুন।",
            "Could not transcribe speech. Please try again.",
          ),
          5000,
        );
      } finally {
        setPhaseSafe("idle");
        if (mountedRef.current) setElapsed(0);
      }
    },
    [fieldKind, fieldLabel, locale, setPhaseSafe, showTransientStatus],
  );

  const stopRecording = useCallback(() => {
    clearTimers();
    if (activeSpeechRef.current) {
      const old = activeSpeechRef.current;
      activeSpeechRef.current = null;
      try {
        old.abort();
      } catch {
        // Ignore abort errors
      }
      if (activeWebSession?.id === ownerId.current) {
        activeWebSession = null;
      }
      setPhaseSafe("idle");
      return;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== "inactive") {
      discardOnStopRef.current = false;
      try {
        rec.stop();
      } catch {
        cancelActive();
      }
    }
  }, [cancelActive, clearTimers, setPhaseSafe]);

  const startMediaRecording = useCallback(async () => {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      startBrowserSpeechFallback();
      return;
    }

    stopFarmerSpeech();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!mountedRef.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      streamRef.current = stream;
      const preferredMime = pickWebRecorderMime();
      const recorder = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);

      chunksRef.current = [];
      discardOnStopRef.current = false;
      recorderRef.current = recorder;
      activeWebSession = { id: ownerId.current, cancel: cancelActive };

      recorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          chunksRef.current.push(event.data);
        }
      };

      recorder.onerror = () => {
        cancelActive();
        showTransientStatus(
          t(
            locale,
            "মাইক্রোফোন রেকর্ডিং ব্যর্থ হয়েছে। আবার চেষ্টা করুন।",
            "Microphone recording failed. Please try again.",
          ),
          5000,
        );
      };

      recorder.onstop = () => {
        const shouldDiscard = discardOnStopRef.current;
        const mime = recorder.mimeType || preferredMime || "audio/webm";
        const recordedChunks = chunksRef.current;
        chunksRef.current = [];
        recorderRef.current = null;
        stopStream();
        if (activeWebSession?.id === ownerId.current) {
          activeWebSession = null;
        }
        if (shouldDiscard || !mountedRef.current) {
          setPhaseSafe("idle");
          return;
        }
        const blob = new Blob(recordedChunks, { type: mime });
        void transcribeBlob(blob, mime);
      };

      recorder.start();
      setElapsed(0);
      setPhaseSafe("recording");
      setStatus("");

      const startedAt = Date.now();
      timerRef.current = setInterval(() => {
        const secs = Math.floor((Date.now() - startedAt) / 1000);
        if (mountedRef.current) setElapsed(secs);
        if (secs >= MAX_WEB_RECORD_SECONDS) {
          stopRecording();
        }
      }, 400);
    } catch (err) {
      cancelActive();
      const name = err instanceof Error ? err.name : "";
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        showTransientStatus(
          t(locale, "মাইক্রোফোনের অনুমতি দিন", "Allow microphone permission"),
          5000,
        );
      } else if (name === "NotFoundError") {
        showTransientStatus(
          t(locale, "কোনো মাইক্রোফোন পাওয়া যায়নি", "No microphone found"),
          5000,
        );
      } else {
        showTransientStatus(
          t(locale, "মাইক্রোফোন চালু করা যায়নি", "Could not start microphone"),
          5000,
        );
      }
    }
  }, [
    cancelActive,
    locale,
    setPhaseSafe,
    showTransientStatus,
    startBrowserSpeechFallback,
    stopRecording,
    stopStream,
    transcribeBlob,
  ]);

  const listen = useCallback(() => {
    if (phaseRef.current === "transcribing") return;
    if (phaseRef.current === "recording") {
      stopRecording();
      return;
    }
    if (activeWebSession && activeWebSession.id !== ownerId.current) {
      activeWebSession.cancel();
    }
    const win = window as SpeechWindow;
    if (hasSyntheticSpeechRecognition(win)) {
      startBrowserSpeechFallback();
      return;
    }
    void startMediaRecording();
  }, [startBrowserSpeechFallback, startMediaRecording, stopRecording]);

  return {
    listen,
    status,
    elapsed,
    listening: phase === "recording",
    transcribing: phase === "transcribing",
  };
}

export function Dictate({
  label,
  numeric,
  onValue,
  onStatus,
  locale = "bn",
  fieldKind,
  compact = false,
}: {
  label: string;
  numeric: boolean;
  onValue: (value: string) => void;
  onStatus?: (message: string) => void;
  locale?: UiLocale;
  fieldKind?: VoiceFieldKind;
  compact?: boolean;
}) {
  const [error, setError] = useState("");
  const resolvedKind: VoiceFieldKind =
    fieldKind ?? (numeric ? "numeric" : "text");

  const { listen, status, listening, transcribing, elapsed } = useMic({
    locale,
    fieldKind: resolvedKind,
    fieldLabel: label,
    onText: (text) => {
      const value = numeric ? dictatedNumber(text) : text;
      setError(
        value
          ? ""
          : t(locale, "সংখ্যা বোঝা যায়নি", "Could not recognize number"),
      );
      if (value) onValue(value);
    },
  });

  const feedback = error || status;
  useEffect(() => {
    if (onStatus) onStatus(feedback);
  }, [feedback, onStatus]);

  if (compact) {
    return (
      <button
        type="button"
        disabled={transcribing}
        aria-label={
          listening
            ? t(locale, "শোনা বন্ধ করুন", "Stop listening")
            : transcribing
              ? t(locale, "লেখা হচ্ছে…", "Writing…")
              : label
        }
        aria-pressed={listening}
        title={
          listening
            ? `${t(locale, "থামুন", "Stop")} · ${formatWebTimer(elapsed, locale)}`
            : transcribing
              ? t(locale, "লেখা হচ্ছে…", "Writing…")
              : feedback || label
        }
        onClick={listen}
        className={`inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-[12px] border transition-colors cursor-pointer disabled:opacity-60 ${
          listening
            ? "border-[#BE123C] bg-[#FFF1F2] px-2.5 text-xs font-semibold text-[#BE123C]"
            : "w-11 border-[#CBD5E1] bg-white text-[#0F602D] hover:border-[#15803D] hover:bg-[#EBF4EE]"
        }`}
      >
        <WebIcon
          name={transcribing ? "clock" : listening ? "stop" : "mic"}
          className={`h-4 w-4 shrink-0 ${transcribing ? "animate-spin" : ""}`}
        />
        {listening && (
          <span className="tabular-nums">{formatWebTimer(elapsed, locale)}</span>
        )}
      </button>
    );
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        aria-label={`${t(locale, "বলুন", "Speak")} — ${label}`}
        aria-pressed={listening}
        disabled={transcribing}
        className={
          listening
            ? "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#BE123C] bg-[#FFF1F2] px-3 py-1.5 text-xs font-semibold text-[#BE123C] cursor-pointer"
            : "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#D8E9DE] bg-[#EBF4EE]/60 px-3 py-1.5 text-xs font-semibold text-[#0F602D] transition-colors hover:bg-[#D8E9DE] cursor-pointer disabled:opacity-60"
        }
        type="button"
        onClick={listen}
      >
        <WebIcon
          name={transcribing ? "clock" : listening ? "stop" : "mic"}
          className={`h-3.5 w-3.5 shrink-0 ${transcribing ? "animate-spin" : ""}`}
        />
        <span>
          {transcribing
            ? t(locale, "লেখা হচ্ছে…", "Writing…")
            : listening
              ? `${t(locale, "থামুন", "Stop")} · ${formatWebTimer(elapsed, locale)}`
              : t(locale, "বলুন", "Speak")}
        </span>
      </button>
      {!listening && !!feedback && (
        <span role="status" className="text-xs text-[#475569]">
          {feedback}
        </span>
      )}
    </span>
  );
}
