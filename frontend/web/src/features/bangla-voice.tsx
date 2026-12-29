"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import type { SpokenView } from "@palito/shared/bangla-voice";
import type { CareWorkspace } from "@palito/shared/care";
import {
  dictatedNumber,
  narrate,
  parseVoiceCommand,
} from "@palito/shared/bangla-voice";
import { WebIcon } from "@/components/ui";

interface Recognition {
  lang: string;
  start(): void;
  abort(): void;
  onresult: (event: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void;
  onerror: () => void;
  onend: () => void;
}
type SpeechWindow = Window & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};
const missing = "বাংলা কণ্ঠ পাওয়া যায়নি। ডিভাইসের ভাষা সেটিংস দেখুন।";
const pillButton =
  "inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#D8E9DE] bg-[#EBF4EE]/60 px-3 py-2 text-xs sm:text-sm font-semibold text-[#0F602D] transition-colors hover:bg-[#D8E9DE] cursor-pointer disabled:opacity-50";

function useMic(onText: (text: string) => void) {
  const active = useRef<Recognition | null>(null);
  const [status, setStatus] = useState("");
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
      setStatus("এই ব্রাউজারে মাইক্রোফোন দিয়ে লেখা যায় না।");
      return;
    }
    if (active.current) {
      active.current.abort();
      return;
    }
    if (
      !window.confirm(
        "বাংলা শনাক্ত করতে ব্রাউজার আপনার কণ্ঠ অনলাইনে পাঠাতে পারে। রাজি আছেন?",
      )
    )
      return;
    window.speechSynthesis?.cancel();
    try {
      const mic = new Engine();
      active.current = mic;
      mic.lang = "bn-BD";
      setStatus("বলুন…");
      mic.onresult = (e) => {
        if (active.current !== mic) return;
        const text = e.results[0]?.[0]?.transcript?.trim();
        if (text) {
          setStatus(text);
          onText(text);
        }
      };
      mic.onerror = () => {
        if (active.current === mic)
          setStatus("শোনা যায়নি। অনুমতি যাচাই করুন।");
      };
      mic.onend = () => {
        if (active.current === mic) {
          active.current = null;
          setStatus((old) => (old === "বলুন…" ? "আবার চেষ্টা করুন।" : old));
        }
      };
      mic.start();
    } catch {
      active.current = null;
      setStatus("মাইক্রোফোন চালু করা যায়নি।");
    }
  }
  return { listen, status };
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
  const { listen, status } = useMic((text) => {
    const value = numeric ? dictatedNumber(text) : text;
    setError(value ? "যাচাই করুন" : "সংখ্যা বোঝা যায়নি");
    if (value) onValue(value);
  });
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <button
        aria-label={`বলুন — ${label}`}
        className={pillButton}
        type="button"
        onClick={listen}
      >
        <WebIcon name="radio" className="h-3.5 w-3.5 shrink-0" />
        <span>বলুন</span>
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
}: {
  view: SpokenView;
  workspace?: CareWorkspace;
  operations: boolean;
}) {
  const [rate, setRate] = useState(1);
  const [message, setMessage] = useState("");
  const [auto, setAuto] = useState(false);
  const text = narrate(view);
  const [requested, requestRead] = useState<SpokenView["cards"]>();
  const serial = useRef(0);
  const stop = useCallback(() => {
    serial.current++;
    window.speechSynthesis?.cancel();
  }, []);
  const speak = useCallback(
    (copy: string, speed: number) => {
      stop();
      const speech = window.speechSynthesis;
      const voices = speech?.getVoices().filter((v) => /^bn\b/i.test(v.lang));
      const voice =
        voices?.find((v) => v.localService && v.lang === "bn-BD") ??
        voices?.find((v) => v.localService) ??
        voices?.[0];
      if (!voice) {
        setMessage(missing);
        void new Audio("/voice/no-voice.wav").play().catch(() => {});
        return;
      }
      if (
        !voice.localService &&
        !window.confirm("কণ্ঠ তৈরি করতে এই তথ্য অনলাইনে পাঠানো হবে। রাজি আছেন?")
      )
        return;
      setMessage("");
      const id = serial.current;
      const parts = copy.match(/[\s\S]{1,190}(?:\s|$)|[\s\S]{1,190}/g) ?? [];
      function next() {
        if (serial.current !== id || !parts.length) return;
        const line = new SpeechSynthesisUtterance(parts.shift()!);
        line.voice = voice!;
        line.lang = voice!.lang;
        line.rate = speed;
        line.onend = next;
        line.onerror = () => {
          if (serial.current === id) setMessage(missing);
        };
        speech.speak(line);
      }
      next();
    },
    [stop],
  );
  useEffect(() => {
    if (
      auto &&
      window.speechSynthesis
        ?.getVoices()
        .some((v) => v.localService && /^bn\b/i.test(v.lang))
    ) {
      const timer = setTimeout(() => speak(text, rate), 250);
      return () => {
        clearTimeout(timer);
        stop();
      };
    }
    return stop;
  }, [auto, text, rate, speak, stop]);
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
        if (!auto) speak(text, rate);
      }, 100);
      return () => clearTimeout(timer);
    }
  }, [requested, view.cards, view.form, view.busy, auto, text, rate, speak]);
  const { listen, status } = useMic((transcript) => {
    const command = parseVoiceCommand(transcript);
    if (command === "stop") stop();
    else if (command === "read") speak(text, rate);
    else if (command && !operations && !view.form)
      void workspace?.spokenNavigation(command).then(() => {
        if (
          command === "inbox" &&
          workspace.view.cards !== view.cards &&
          !workspace.view.notice
        )
          requestRead(workspace.view.cards);
      });
    else setMessage("নির্দেশ বোঝা যায়নি। বলুন, আমার গরুগুলো দেখাও।");
  });
  return (
    <section
      aria-label="বাংলা সহায়তা"
      className="rounded-[16px] border border-[#D8E9DE] bg-white p-3.5 sm:p-4 shadow-2xs space-y-2.5"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 rounded-full bg-[#EBF4EE] px-2.5 py-1 text-xs font-bold text-[#0F602D]">
          <WebIcon name="radio" className="h-3.5 w-3.5 shrink-0" />
          বাংলা কণ্ঠ
        </span>
        <button
          type="button"
          className={pillButton}
          onClick={() =>
            void new Audio("/voice/help.wav")
              .play()
              .catch(() => setMessage(missing))
          }
        >
          সহায়তা
        </button>
        <button
          type="button"
          className={pillButton}
          onClick={() => speak(text, rate)}
        >
          শুনুন / আবার শুনুন
        </button>
        <button
          type="button"
          className={pillButton}
          onClick={() => {
            setAuto(false);
            stop();
          }}
        >
          থামুন
        </button>
        {!operations && !view.form && (
          <button
            type="button"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#15803D] bg-[#15803D] px-3 py-2 text-xs sm:text-sm font-semibold text-white transition-colors hover:bg-[#0F602D] cursor-pointer disabled:opacity-50"
            onClick={listen}
            disabled={view.busy}
          >
            <WebIcon name="radio" className="h-3.5 w-3.5 shrink-0" />
            <span>নির্দেশ বলুন</span>
          </button>
        )}
        <label className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-2.5 text-xs sm:text-sm font-semibold text-[#475569]">
          গতি{" "}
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
        <label className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] px-3 text-xs sm:text-sm font-semibold text-[#1F2937] cursor-pointer">
          <input
            type="checkbox"
            className="size-5 shrink-0 accent-[#15803D]"
            checked={auto}
            onChange={(e) => setAuto(e.target.checked)}
          />{" "}
          নিজে পড়ুন (স্থানীয় কণ্ঠ)
        </label>
      </div>
      {(status || message) && (
        <p role="status" className="text-xs sm:text-sm text-[#475569]">
          {status} {message}
        </p>
      )}
    </section>
  );
}
