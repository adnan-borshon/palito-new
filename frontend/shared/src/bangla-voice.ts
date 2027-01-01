import type { CareCard, CareView } from "./care.ts";
import { localizeText } from "./i18n.ts";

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

export const VOICE_FIELD_KINDS = [
  "text",
  "farm_name",
  "district",
  "address",
  "breed",
  "animal_name",
  "numeric",
  "currency_bdt",
  "symptoms",
  "ai_chat",
] as const;

export type VoiceFieldKind = (typeof VOICE_FIELD_KINDS)[number];

export function inferVoiceFieldKind(
  fieldKey: string,
  opts?: { label?: string; numeric?: boolean; isCurrency?: boolean },
): VoiceFieldKind {
  const key = fieldKey.trim().toLowerCase();
  const label = (opts?.label ?? "").toLowerCase();

  if (
    opts?.isCurrency ||
    key === "amount" ||
    key === "contribution" ||
    key === "requested" ||
    key.endsWith("minor")
  ) {
    return "currency_bdt";
  }
  if (
    opts?.numeric ||
    key === "areaacres" ||
    key === "weightkg" ||
    key === "months" ||
    key === "quantity" ||
    key === "gracedays"
  ) {
    return "numeric";
  }
  if (key === "district") return "district";
  if (key === "address" || key === "shippingaddress") return "address";
  if (key === "breed") return "breed";
  if (key === "name") {
    if (/(খামার|farm)/i.test(label)) return "farm_name";
    if (/(পশু|গরু|বাছুর|animal|calf)/i.test(label)) return "animal_name";
    return "text";
  }
  if (
    key === "observations" ||
    key === "prompttext" ||
    key === "reason" ||
    key === "description" ||
    key === "diagnosis" ||
    key === "advice" ||
    key === "message" ||
    key === "note" ||
    key === "notes" ||
    key === "purpose" ||
    key === "clinicalopinion"
  ) {
    return "symptoms";
  }
  return "text";
}

const spokenNumberWords: Record<string, number> = {
  "শূন্য": 0,
  "শুন্য": 0,
  zero: 0,
  "এক": 1,
  one: 1,
  "দুই": 2,
  "দু": 2,
  two: 2,
  "তিন": 3,
  three: 3,
  "চার": 4,
  four: 4,
  "পাঁচ": 5,
  five: 5,
  "ছয়": 6,
  "ছয়": 6,
  six: 6,
  "সাত": 7,
  seven: 7,
  "আট": 8,
  eight: 8,
  "নয়": 9,
  "নয়": 9,
  nine: 9,
  "দশ": 10,
  ten: 10,
  "এগারো": 11,
  "এগার": 11,
  eleven: 11,
  "বারো": 12,
  "বার": 12,
  twelve: 12,
  "তেরো": 13,
  "তের": 13,
  thirteen: 13,
  "চৌদ্দ": 14,
  fourteen: 14,
  "পনেরো": 15,
  "পনের": 15,
  fifteen: 15,
  "ষোলো": 16,
  "ষোল": 16,
  sixteen: 16,
  "সতেরো": 17,
  "সতের": 17,
  seventeen: 17,
  "আঠারো": 18,
  "আঠার": 18,
  eighteen: 18,
  "উনিশ": 19,
  nineteen: 19,
  "বিশ": 20,
  "কুড়ি": 20,
  twenty: 20,
  "পঁচিশ": 25,
  "ত্রিশ": 30,
  thirty: 30,
  "পঁয়ত্রিশ": 35,
  "চল্লিশ": 40,
  forty: 40,
  "পঁয়তাল্লিশ": 45,
  "পঞ্চাশ": 50,
  fifty: 50,
  "ষাট": 60,
  sixty: 60,
  "সত্তর": 70,
  seventy: 70,
  "পঁচাত্তর": 75,
  "আশি": 80,
  eighty: 80,
  "নব্বই": 90,
  ninety: 90,
  "আধা": 0.5,
  "অর্ধেক": 0.5,
  "হাফ": 0.5,
  half: 0.5,
  "দেড়": 1.5,
  "দেড়": 1.5,
  "আড়াই": 2.5,
  "আড়াই": 2.5,
  "একশ": 100,
  "একশো": 100,
  "দুইশ": 200,
  "দুইশো": 200,
  "দুশ": 200,
  "দুশো": 200,
  "তিনশ": 300,
  "তিনশো": 300,
  "চারশ": 400,
  "চারশো": 400,
  "পাঁচশ": 500,
  "পাঁচশো": 500,
  "ছয়শ": 600,
  "ছয়শো": 600,
  "সাতশ": 700,
  "সাতশো": 700,
  "আটশ": 800,
  "আটশো": 800,
  "নয়শ": 900,
  "নয়শো": 900,
};

const spokenMultipliers: Record<string, number> = {
  "শ": 100,
  "শো": 100,
  "শত": 100,
  hundred: 100,
  "হাজার": 1000,
  thousand: 1000,
  "লাখ": 100_000,
  "লক্ষ": 100_000,
  lakh: 100_000,
  lakhs: 100_000,
  lac: 100_000,
  "কোটি": 10_000_000,
  crore: 10_000_000,
};

function formatCleanNumeric(value: number): string {
  if (!Number.isFinite(value) || value < 0) return "";
  const rounded = Math.round(value * 1000) / 1000;
  return String(rounded);
}

export function dictatedNumber(text: string): string | undefined {
  const normalized = text.normalize("NFC").trim();
  if (!normalized) return undefined;
  // Reject ambiguous choices or ranges like "৩ বা ৪" or "3 or 4"
  if (/(^|\s)(বা|অথবা|থেকে|or|to)(\s|$)/i.test(normalized)) {
    return undefined;
  }

  const cleaned = normalized
    .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)))
    .replace(/,/g, "")
    .replace(/[৳।?!]/g, " ")
    .replace(
      /\b(kg|kgs|bdt|taka|days?|months?|acres?|liters?|litres?|only|approx|about)\b/gi,
      " ",
    )
    .replace(/(কেজি|কিলো|টাকা|দিন|মাস|একর|শতাংশ|লিটার|মাত্র|প্রায়|আনুমানিক)/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!cleaned) return undefined;
  if (/^\d+(\.\d+)?$/.test(cleaned)) return cleaned;

  const tokens = cleaned.toLowerCase().split(" ").filter(Boolean);
  let total = 0;
  let current = 0;
  let sawValue = false;

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i]!;
    if (token === "সাড়ে" || token === "সাড়ে") {
      const next = tokens[i + 1];
      if (!next) return undefined;
      const base = /^\d+(\.\d+)?$/.test(next)
        ? Number(next)
        : spokenNumberWords[next];
      if (base === undefined) return undefined;
      current += base + 0.5;
      sawValue = true;
      i++;
      continue;
    }

    if (/^\d+(\.\d+)?$/.test(token)) {
      current += Number(token);
      sawValue = true;
      continue;
    }

    const mult = spokenMultipliers[token];
    if (mult !== undefined) {
      const factor = current === 0 ? 1 : current;
      if (mult === 100) {
        current = factor * mult;
      } else {
        total += factor * mult;
        current = 0;
      }
      sawValue = true;
      continue;
    }

    const word = spokenNumberWords[token];
    if (word !== undefined) {
      current += word;
      sawValue = true;
      continue;
    }

    // Unknown token inside number phrase — bail out safely rather than guessing
    return undefined;
  }

  if (!sawValue) return undefined;
  const formatted = formatCleanNumeric(total + current);
  return formatted || undefined;
}

export type FarmerVoicePageKey =
  | "care:home"
  | "care:animals"
  | "care:visits"
  | "care:prescriptions"
  | "care:passport"
  | "care:subview"
  | "finance:lending"
  | "finance:wallet"
  | "finance:loans"
  | "finance:valuations"
  | "finance:insurance"
  | "inbox"
  | "profile";

const FARMER_PAGE_VOICE_GUIDES: Record<FarmerVoicePageKey, { bn: string; en: string }> = {
  "care:home": {
    bn: "এটি আপনার খামার ড্যাশবোর্ড। জরুরি পশুচিকিৎসার জন্য উপরের লাল 'জরুরি ভিজিট' বোতামে চাপ দিন। যেকোনো কার্ড, সতর্কতা বা ডাক্তারের বার্তা শুনতে কার্ডের ডান পাশের স্পিকার আইকনে চাপ দিন।",
    en: "This is your Farm Dashboard. Tap the red Urgent Visit button for emergency veterinary care, or tap the speaker icon beside any card to hear that notification or vet update aloud.",
  },
  "care:animals": {
    bn: "এখানে আপনার সব খামার ও পশুর তালিকা রয়েছে। নতুন খামার, গরু বা বাছুর যোগ করতে উপরের সবুজ বোতাম ব্যবহার করুন, আর টিকা ও স্বাস্থ্য ইতিহাস দেখতে পশুর পাসপোর্ট খুলুন।",
    en: "Here are all your registered farms and animals. Use the green buttons above to add a farm, animal, or calf, and open any Animal Passport to view vaccinations and health history.",
  },
  "care:visits": {
    bn: "এখানে পশুচিকিৎসকের সাথে আপনার চলমান ও আগের ভিজিটগুলো দেখা যাচ্ছে। ডাক্তারের সময়, অবস্থা বা পরামর্শ শুনতে যেকোনো ভিজিট কার্ডের পাশের স্পিকার আইকনে চাপ দিন।",
    en: "Here are your upcoming and past veterinary visits. Tap the speaker icon beside any visit card to hear the appointment time, status, and veterinarian's notes.",
  },
  "care:prescriptions": {
    bn: "এখানে পশুচিকিৎসকের স্বাক্ষরিত প্রেসক্রিপশন ও ওষুধের তালিকা আছে। কোন ওষুধ কীভাবে খাওয়াবেন তা শুনতে প্রেসক্রিপশন খুলে স্পিকার আইকনে চাপ দিন।",
    en: "Here are your veterinarian-signed prescriptions. Open any prescription and tap the speaker icon to hear the medicine names, dosage, and care instructions.",
  },
  "care:passport": {
    bn: "এটি আপনার পশুর ডিজিটাল স্বাস্থ্য পাসপোর্ট। এখানে পশুর বয়স, ওজন, টিকার তারিখ ও চিকিৎসার ইতিহাস রয়েছে। প্রতিটি তথ্য শুনতে কার্ডের পাশের স্পিকার আইকনে চাপ দিন।",
    en: "This is your animal's Digital Health Passport showing age, weight, verified vaccinations, and clinical records. Tap the speaker icon on any card to listen to its details.",
  },
  "care:subview": {
    bn: "এখানে আপনি এলাকার রোগের সতর্কতা, পশুচিকিৎসক তালিকা, তথ্যভাণ্ডার বা ফার্মেসি দেখতে পারবেন। যেকোনো বার্তা বা গাইড শুনতে কার্ডের পাশের স্পিকার আইকনে চাপ দিন।",
    en: "Here you can explore area disease alerts, verified veterinarians, knowledge guides, or pharmacy items. Tap the speaker icon beside any card to hear it read aloud.",
  },
  "finance:lending": {
    bn: "এখানে আপনার পালিতো ওয়ালেট ব্যালেন্স ও কৃষি ঋণের হিসাব রয়েছে। ঋণের আবেদন করতে প্রথমে পশুর ব্যাংক মূল্যায়ন করান, তারপর জামানত ও ঋণ কোট বোতামে চাপ দিন।",
    en: "Here you can check your Palito Wallet balance and agricultural loans. To request a loan, first request a bank valuation for your animal, then tap Collateral and Quote.",
  },
  "finance:wallet": {
    bn: "এখানে আপনার পালিতো ওয়ালেট ব্যালেন্স এবং সব জমা ও খরচের লেনদেন আলাদাভাবে সাজানো আছে। নিচে সার্চ ও ফিল্টার দিয়ে যেকোনো লেনদেন খুঁজতে পারবেন।",
    en: "Here you can review your Palito Wallet balance and your transaction ledger separately, and search or filter transactions by type.",
  },
  "finance:loans": {
    bn: "এখানে আপনার সব কৃষি ঋণের আবেদন ও চলমান ঋণের তালিকা রয়েছে। নতুন ঋণ নিতে প্রথমে পশুর ব্যাংক মূল্যায়ন করান, তারপর জামানত ও ঋণ কোট বোতামে চাপ দিন।",
    en: "Here are all your agricultural loan applications and active loans. To apply for a loan, first request a bank valuation, then tap Collateral and Quote.",
  },
  "finance:valuations": {
    bn: "ব্যাংক থেকে ঋণ পেতে হলে আগে আপনার সুস্থ পশুর মূল্যায়নের অনুরোধ পাঠাতে হয়। ব্যাংক কর্মকর্তা মূল্যায়ন অনুমোদন করলে আপনি মূল্যের ৭০ শতাংশ পর্যন্ত ঋণ কোট পাবেন।",
    en: "To unlock livestock loans, submit a bank valuation request for an active animal here. Once approved by the bank, you can request a loan quote up to 70 percent of the value.",
  },
  "finance:insurance": {
    bn: "এখান থেকে আপনার সক্রিয় পশুর জন্য নতুন বীমা পলিসির আবেদন করতে পারবেন এবং কোনো দুর্ঘটনা ঘটলে প্রমাণ ছবিসহ বীমা দাবি জমা দিতে পারবেন।",
    en: "Apply for a new livestock insurance policy for your active animals here, or submit an insurance claim with photo evidence if a covered incident occurs.",
  },
  inbox: {
    bn: "এখানে ডাক্তারের বার্তা, টিকার রিমাইন্ডার এবং ব্যাংকের বিজ্ঞপ্তি আসে। যেকোনো বিজ্ঞপ্তি বা বার্তা শুনতে তার ডান পাশের স্পিকার আইকনে চাপ দিন।",
    en: "Your inbox shows veterinarian updates, vaccination reminders, and financial notifications. Tap the speaker icon on the right side of any notification to hear it read aloud.",
  },
  profile: {
    bn: "এখান থেকে আপনার নাম, বাংলা বা ইংরেজি ভাষা এবং মোবাইল নম্বর নিরাপত্তা সেটিংস পরিবর্তন করতে পারবেন।",
    en: "Here you can update your display name, switch between Bangla and English, and manage your account security settings.",
  },
};

export function getFarmerPageVoiceGuide(key: FarmerVoicePageKey): {
  bn: string;
  en: string;
} {
  return FARMER_PAGE_VOICE_GUIDES[key];
}

const HAS_BANGLA = /[\u0980-\u09FF]/;
const HAS_LATIN = /[A-Za-z]/;

/**
 * Strips bilingual duplicate segments ("ডা. রাইসা রহমান · Dr. Raisa Rahman") so speech
 * only reads the active language for that part — never reading both languages back-to-back.
 */
function pickSingleLanguageForSpeech(text: string, locale: "bn" | "en"): string {
  const segments = text.split(" · ").map((s) => s.trim()).filter(Boolean);
  if (segments.length <= 1) return text;

  const out: string[] = [];
  for (let i = 0; i < segments.length; i++) {
    const cur = segments[i]!;
    const next = segments[i + 1];
    if (next) {
      const curBn = HAS_BANGLA.test(cur) && !HAS_LATIN.test(cur);
      const nextEn = HAS_LATIN.test(next) && !HAS_BANGLA.test(next);
      const curEn = HAS_LATIN.test(cur) && !HAS_BANGLA.test(cur);
      const nextBn = HAS_BANGLA.test(next) && !HAS_LATIN.test(next);

      if (curBn && nextEn) {
        // Preserve amounts when English side carries a BDT figure (e.g., "স্যান্ডবক্স ওয়ালেট · Sandbox ledger balance: BDT 15000.00")
        if (locale === "bn") {
          const bdtMatch = /BDT\s+[0-9][0-9,]*(?:\.[0-9]{1,2})?/i.exec(next);
          out.push(bdtMatch ? `${cur}, ব্যালেন্স ${bdtMatch[0]}` : cur);
        } else {
          out.push(next);
        }
        i++;
        continue;
      }
      if (curEn && nextBn) {
        out.push(locale === "bn" ? next : cur);
        i++;
        continue;
      }
    }
    out.push(cur);
  }
  return out.join(" · ");
}

function cleanSpeechText(text: string, locale: "bn" | "en"): string {
  const singleLang = pickSingleLanguageForSpeech(text, locale);
  const localized = localizeText(singleLang, locale);
  if (locale === "bn") {
    return banglaDigits(
      localized
        .replaceAll(" · ", ", ")
        .replace(/৳\s*([০-৯0-9,]+(?:\.[০-৯0-9]{1,2})?)/g, "$1 টাকা")
        .replaceAll("৳", " টাকা ")
        .replace(/\bBDT\s+([০-৯0-9,]+(?:\.[০-৯0-9]{1,2})?)/gi, "$1 টাকা")
        .replace(/\bBDT\b/gi, "টাকা")
        .replace(/\s+/g, " ")
        .trim(),
    );
  }
  return localized
    .replaceAll(" · ", ", ")
    .replaceAll("৳", "BDT ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Formats ONLY a single Care/Finance/Inbox card for focused on-demand farmer speech playback.
 * Never reads other cards/sections, strips bilingual duplicates, and skips `privateLines` cards.
 */
export function narrateCardForFarmer(
  card: Pick<CareCard, "title" | "lines" | "privateLines">,
): { bn: string; en: string } | null {
  if (card.privateLines) return null;
  const safeLines = card.lines.filter(
    (line): line is string => typeof line === "string" && line.trim().length > 0,
  );
  const bn = [card.title, ...safeLines]
    .map((part) => cleanSpeechText(part, "bn"))
    .filter(Boolean)
    .join("। ");
  const en = [card.title, ...safeLines]
    .map((part) => cleanSpeechText(part, "en"))
    .filter(Boolean)
    .join(". ");
  if (!bn && !en) return null;
  return { bn, en };
}
