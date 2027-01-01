import type { SpokenView } from "./bangla-voice.ts";

// This walkthrough is entirely local. No authenticated transports or mutable demo accounts.
export const pilotStories = [
  {
    title: "বাছুরের পাসপোর্ট",
    en: "Calf passport",
    name: "মেঘা",
    lines: ["মা · রূপা", "জন্মের ওজন ২৪ কেজি", "বর্তমান ওজন ৪১ কেজি"],
    next: "প্রাপ্তবয়স্ক হিসেবে দেখুন",
    result: "মেঘার একই পরিচয়, ছবি ও স্বাস্থ্য ইতিহাস বজায় আছে।",
  },
  {
    title: "টিকা কার্ড",
    en: "Vaccine card",
    name: "মেঘার পরবর্তী টিকা",
    lines: [
      "চিকিৎসক তারিখ নির্ধারণ করেছেন।",
      "নির্ধারিত দিনে খামারি বিজ্ঞপ্তি পাবেন।",
    ],
    next: "টিকা দেওয়ার পর",
    result: "চিকিৎসক টিকা দিয়েছেন। টিকা কার্ডে যাচাইকৃত তথ্য যোগ হয়েছে।",
  },
  {
    title: "এলাকার সতর্কতা",
    en: "Disease alerts",
    name: "সাভার, ঢাকা",
    lines: [
      "নমুনা সতর্কতা। এটি বাস্তব রোগের খবর নয়।",
      "চিকিৎসক সন্দেহভাজন রোগের সতর্কতা জারি করেছেন।",
    ],
    next: "সতর্কতা প্রত্যাহার দেখুন",
    result:
      "চিকিৎসক সতর্কতা প্রত্যাহার করেছেন। এলাকার সবাই হালনাগাদ তথ্য পেয়েছেন।",
  },
] as const;

export function sampleView(index: number, after: boolean): SpokenView {
  const story = pilotStories[index]!;
  return {
    title: story.title,
    notice: "নমুনা তথ্য",
    form: null,
    busy: false,
    actions: [],
    cards: [
      {
        id: "sample",
        title: story.name,
        lines: after ? [story.result] : [...story.lines],
        actions: [],
      },
    ],
  };
}
