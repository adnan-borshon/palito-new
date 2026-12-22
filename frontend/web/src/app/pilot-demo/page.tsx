"use client";
import Link from "next/link";
import { useState } from "react";
import { pilotStories, sampleView } from "@palito/shared/pilot-sample";
import { BanglaVoice } from "@/features/bangla-voice";
export default function Preview() {
  const [index, select] = useState(0);
  const [after, change] = useState(false);
  const story = pilotStories[index];
  const view = sampleView(index, after);
  return (
    <main className="min-h-screen bg-emerald-50 p-5 text-emerald-950">
      <div className="max-w-3xl mx-auto space-y-6 py-8">
        <Link href="/identity">← পালিতো · Sign in</Link>
        <h1 className="text-3xl font-bold">নমুনা খামার · Sample farm</h1>
        <p>কাল্পনিক তথ্য। কোনো লেনদেন বা সতর্কতা পাঠানো হয় না।</p>
        <nav className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {pilotStories.map((s, i) => (
            <button
              key={s.en}
              onClick={() => {
                select(i);
                change(false);
              }}
              aria-pressed={index === i}
              className="p-4 border border-emerald-700 rounded-xl aria-pressed:bg-emerald-800 aria-pressed:text-white"
            >
              {s.title}
              <br />
              {s.en}
            </button>
          ))}
        </nav>
        <article className="bg-white rounded-2xl border border-emerald-200 p-6 space-y-4">
          <h2 className="font-semibold text-2xl">{story.name}</h2>
          {view.cards[0].lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
          <button
            className="rounded-lg text-white bg-emerald-800 py-3 px-5"
            onClick={() => change(!after)}
          >
            {after ? "আগের অবস্থায় ফিরুন" : story.next}
          </button>
        </article>
        <BanglaVoice view={view} operations />
      </div>
    </main>
  );
}
