import type { CareView } from "./care.ts";

/** Commands only open screens or drafts. Saving always uses the normal form. */
export const voiceCommands = [
  ["animals", "আমার গরুগুলো দেখাও", "পশুর তালিকা", "আমার পশু দেখাও"],
  ["calf", "নতুন বাছুর যোগ করো", "বাছুর যোগ করুন", "বাছুর যোগ কর"],
  ["vaccines", "কোন গরুর টিকা বাকি আছে", "টিকার তালিকা", "টিকা দেখাও"],
  ["alerts", "আমার এলাকায় কোনো রোগ হয়েছে", "রোগের সতর্কতা", "এলাকার খবর"],
  [
    "inbox",
    "আমার নতুন বিজ্ঞপ্তিগুলো পড়ে শোনাও",
    "বিজ্ঞপ্তি দেখাও",
    "নোটিফিকেশন",
  ],
  ["visits", "আমার ভিজিট দেখাও", "সাক্ষাৎ দেখাও", "ভিজিট তালিকা"],
  ["prescriptions", "প্রেসক্রিপশন দেখাও", "ব্যবস্থাপত্র দেখাও"],
  ["findVet", "পশু চিকিৎসক খুঁজুন", "ডাক্তার দেখাও", "ভেট খুঁজুন"],
  ["urgent", "জরুরি ভিজিট", "জরুরি ডাক্তার"],
  ["advisory", "এআই পরামর্শ", "পশু পরিচর্যা পরামর্শ"],
  ["pharmacy", "ফার্মেসি দেখাও", "ওষুধের দোকান", "অর্ডার দেখাও"],
  ["content", "তথ্যভাণ্ডার দেখাও", "শিক্ষামূলক গাইড"],
  ["support", "সহায়তা চাই", "সাপোর্ট দেখাও"],
  ["home", "প্রধান পাতায় যাও", "হোম"],
  ["stop", "থামো", "বন্ধ করো"],
  ["read", "পড়ে শোনাও", "আবার বলো"],
] as const;

export type VoiceCommand = (typeof voiceCommands)[number][0];

export interface VoiceCommandExample {
  command: VoiceCommand;
  phraseBn: string;
  phraseEn: string;
}

export const voiceCommandExamples: readonly VoiceCommandExample[] = [
  { command: "animals", phraseBn: "আমার গরুগুলো দেখাও", phraseEn: "Show my animals" },
  { command: "visits", phraseBn: "আমার ভিজিট দেখাও", phraseEn: "Show visits" },
  { command: "urgent", phraseBn: "জরুরি ভিজিট", phraseEn: "Urgent visit" },
  { command: "findVet", phraseBn: "পশু চিকিৎসক খুঁজুন", phraseEn: "Find a vet" },
  { command: "prescriptions", phraseBn: "প্রেসক্রিপশন দেখাও", phraseEn: "Show prescriptions" },
  { command: "vaccines", phraseBn: "টিকার তালিকা", phraseEn: "Vaccine schedule" },
  { command: "calf", phraseBn: "নতুন বাছুর যোগ করো", phraseEn: "Add calf" },
  { command: "alerts", phraseBn: "রোগের সতর্কতা", phraseEn: "Disease alerts" },
  { command: "pharmacy", phraseBn: "ফার্মেসি দেখাও", phraseEn: "Open pharmacy" },
  { command: "content", phraseBn: "তথ্যভাণ্ডার দেখাও", phraseEn: "Knowledge hub" },
  { command: "inbox", phraseBn: "বিজ্ঞপ্তি দেখাও", phraseEn: "Read notifications" },
  { command: "home", phraseBn: "প্রধান পাতায় যাও", phraseEn: "Go home" },
];

const VET_VOICE_COMMANDS = new Set<VoiceCommand>([
  "visits",
  "prescriptions",
  "alerts",
  "content",
  "inbox",
  "home",
]);

export function voiceCommandExamplesForRole(
  isVet: boolean,
): readonly VoiceCommandExample[] {
  return isVet
    ? voiceCommandExamples.filter((example) =>
        VET_VOICE_COMMANDS.has(example.command),
      )
    : voiceCommandExamples;
}

const normalize = (text: string) =>
  text
    .normalize("NFC")
    .toLowerCase()
    .replace(/[।?!.,;:'"()[\]{}]/g, " ")
    .trim()
    .replace(/\s+/g, " ");

/**
 * Safety guard: voice commands must NEVER execute mutations, saves, transfers,
 * approvals, or deletions. Reject transcripts containing any action/save verb.
 */
const unsafeMutationPattern =
  /(সংরক্ষণ|সেভ|জমা দিন|পাঠাও|পাঠান|টাকা|পেমেন্ট|মুছে|বাতিল|অনুমোদন|নিশ্চিত|\b(save|submit|transfer|send money|pay|payment|delete|remove|cancel|approve|reject|disburse|confirm)\b)/i;

const fuzzyMatchers: readonly [VoiceCommand, RegExp][] = [
  ["stop", /(থামো|থামুন|বন্ধ কর|চুপ|\b(stop|quiet|mute|silence)\b)/i],
  ["read", /(পড়ে শোনা|পড়ুন|আবার বল|শোনাও|\b(read|speak|repeat|listen)\b)/i],
  ["urgent", /(জরুরি|ইমার্জেন্সি|\b(urgent|emergency)\b)/i],
  ["calf", /(বাছুর|\bcalf\b|\bcalves\b)/i],
  ["vaccines", /(টিকা|ভ্যাকসিন|\bvaccin)/i],
  ["prescriptions", /(প্রেসক্রিপশন|ব্যবস্থাপত্র|\bprescription|\brx\b)/i],
  ["findVet", /(চিকিৎসক|ডাক্তার|ভেট|\bfind\s*(a\s*)?vet\b|\bvet(s|erinarian)?\b|\bdoctor\b)/i],
  ["visits", /(ভিজিট|সাক্ষাৎ|অ্যাপয়েন্টমেন্ট|\bvisit|\bappointment|\bconsultation)/i],
  ["alerts", /(সতর্কতা|রোগ|এলাকার খবর|\balert|\boutbreak|\bdisease)/i],
  ["pharmacy", /(ফার্মেসি|দোকান|অর্ডার|\bpharmacy|\bmedicine|\border|\bshop\b)/i],
  ["content", /(তথ্যভাণ্ডার|গাইড|নিবন্ধ|শিক্ষা|\bknowledge|\barticle|\bguide|\bcontent\b)/i],
  ["advisory", /(এআই|পরামর্শ|লক্ষণ|\badvisory|\btriage|\bsymptom|\bai\b)/i],
  ["support", /(সাপোর্ট|সহায়তা|হেল্প|\bsupport\b|\bhelp\b)/i],
  ["inbox", /(বিজ্ঞপ্তি|নোটিফিকেশন|ইনবক্স|বার্তা|\binbox\b|\bnotification|\bmessage)/i],
  ["animals", /(গরু|ছাগল|মহিষ|পশু|খামার|\banimal|\bcattle|\bcow|\bfarm|\bherd)/i],
  ["home", /(প্রধান পাতা|হোম|ড্যাশবোর্ড|\bhome\b|\bdashboard\b)/i],
];

export function parseVoiceCommand(transcript: string): VoiceCommand | undefined {
  const phrase = normalize(transcript);
  if (!phrase) return undefined;
  const exact = voiceCommands.find(([, ...matches]) =>
    matches.some((match) => normalize(match) === phrase),
  )?.[0];
  if (exact) return exact;
  if (unsafeMutationPattern.test(phrase)) return undefined;
  return fuzzyMatchers.find(([, pattern]) => pattern.test(phrase))?.[0];
}

export function banglaDigits(text: string) {
  return text.replace(/[0-9]/g, (d) => "০১২৩৪৫৬৭৮৯"[Number(d)]!);
}

export type SpokenView = Pick<
  CareView,
  "title" | "notice" | "cards" | "actions" | "form" | "busy"
> & { disclosure?: string };

const prompts: Record<string, string> = {
  "Load / refresh care": "খামারের তথ্য আনুন",
  "Edit animal": "পশুর তথ্য পরিবর্তন করুন",
  Edit: "সম্পাদনা",
  "Mark all read": "সব বার্তা পড়া হয়েছে",
  "Mark read": "পড়া হয়েছে",
  "Back to workspace": "ফিরে যান",
  "Professional profile": "পেশাগত পরিচয়",
  "Start consultation": "পরামর্শ শুরু করুন",
  "Accept appointment": "সাক্ষাৎ গ্রহণ করুন",
  "Reject appointment": "সাক্ষাৎ বাতিল করুন",
  "Sign consultation & prescription": "পরামর্শ ও ব্যবস্থাপত্র স্বাক্ষর করুন",
  "Animal name": "পশুর নাম",
  Breed: "জাত",
  "Weight (kg)": "ওজন কেজি",
  "Clinical finding": "পর্যবেক্ষণ",
  Advice: "পরামর্শ",
  "Record type": "নথির ধরন",
  District: "জেলা",
  Reason: "কারণ",
};

export function narrate(view: SpokenView) {
  const label = (text: string) => {
    if (typeof text !== "string") return "";
    if (Object.prototype.hasOwnProperty.call(prompts, text)) return prompts[text];
    const [first] = text.split(" · ");
    return /[\u0980-\u09ff]/.test(first!) ? first : text;
  };
  const form = view.form;
  const parts = form
    ? [
        label(form.title),
        "তথ্য পূরণ করুন। সংরক্ষণের আগে যাচাই করুন।",
        ...form.fields.map((field) => label(field.label)),
      ]
    : [
        view.disclosure
          ? "এটি পরীক্ষামূলক হিসাব। এখানে আসল টাকা লেনদেন হয় না।"
          : "",
        label(view.title),
        label(view.notice),
        ...view.cards.flatMap((card) => [
          label(card.title),
          ...(card.privateLines ? [] : card.lines)
            .filter((line) => typeof line === "string")
            .map((line) =>
              line.includes(" · ") &&
              /[\u0980-\u09ff]/.test(line.split(" · ")[0]!) &&
              /^[A-Z][a-z]+ /.test(line.split(" · ")[1] ?? "")
                ? label(line)
                : line,
            ),
        ]),
        "আপনি যা করতে পারেন",
        ...view.actions.map((a) => label(a.label)),
      ];
  return banglaDigits(
    parts
      .filter(Boolean)
      .join("। ")
      .replaceAll(" · ", ", ")
      .replaceAll("৳", " টাকা "),
  );
}

/**
 * Clean English fallback narration used automatically when the host OS/browser
 * has no Bangla (`bn-*`) speech synthesis voice installed. Preserves the same
 * privacy rules as `narrate` (never reads form values or `card.privateLines`).
 */
export function narrateEnglish(view: SpokenView) {
  const englishLabel = (text: string) => {
    if (typeof text !== "string") return "";
    const segments = text.split(" · ").map((part) => part.trim()).filter(Boolean);
    if (segments.length > 1) {
      const latin = segments.filter((part) => !/[\u0980-\u09ff]/.test(part));
      if (latin.length) return latin.join(", ");
    }
    return text.replace(/[\u0980-\u09ff]+/g, "").replace(/\s+/g, " ").trim() || text;
  };
  const form = view.form;
  const parts = form
    ? [
        englishLabel(form.title),
        "Fill in the fields and review before saving.",
        ...form.fields.map((field) => englishLabel(field.label)),
      ]
    : [
        view.disclosure
          ? "Sandbox mode only. No real money moves here."
          : "",
        englishLabel(view.title),
        englishLabel(view.notice),
        ...view.cards.flatMap((card) => [
          englishLabel(card.title),
          ...(card.privateLines ? [] : card.lines)
            .filter((line) => typeof line === "string")
            .map((line) => englishLabel(line)),
        ]),
        ...(view.actions.length
          ? ["Available actions", ...view.actions.map((a) => englishLabel(a.label))]
          : []),
      ];
  return parts
    .filter(Boolean)
    .join(". ")
    .replaceAll(" · ", ", ")
    .replaceAll("৳", "BDT ");
}

const spokenNumberWords: Record<string, string> = {
  "শূন্য": "0",
  zero: "0",
  "এক": "1",
  one: "1",
  "দুই": "2",
  two: "2",
  "তিন": "3",
  three: "3",
  "চার": "4",
  four: "4",
  "পাঁচ": "5",
  five: "5",
  "ছয়": "6",
  "ছয়": "6",
  six: "6",
  "সাত": "7",
  seven: "7",
  "আট": "8",
  eight: "8",
  "নয়": "9",
  "নয়": "9",
  nine: "9",
  "দশ": "10",
  ten: "10",
  "বিশ": "20",
  twenty: "20",
  "পঞ্চাশ": "50",
  fifty: "50",
  "একশ": "100",
  "শত": "100",
  hundred: "100",
  "এক হাজার": "1000",
  "হাজার": "1000",
  thousand: "1000",
};

export function dictatedNumber(text: string) {
  const cleaned = text
    .normalize("NFC")
    .trim()
    .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
    .replace(/,/g, "")
    .replace(/৳/g, "")
    .replace(/\b(kg|kgs|bdt|taka|days?|months?|acres?|liters?|litres?)\b/gi, "")
    .replace(/(কেজি|টাকা|দিন|মাস|একর|লিটার)/g, "")
    .trim();
  if (/^\d+(\.\d+)?$/.test(cleaned)) return cleaned;
  const word = spokenNumberWords[cleaned.toLowerCase()];
  return word;
}
