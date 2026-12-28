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
  ["home", "প্রধান পাতায় যাও", "হোম"],
  ["stop", "থামো", "বন্ধ করো"],
  ["read", "পড়ে শোনাও", "আবার বলো"],
] as const;

const normalize = (text: string) =>
  text
    .normalize("NFC")
    .replace(/[।?!.,]/g, " ")
    .trim()
    .replace(/\s+/g, " ");
export function parseVoiceCommand(transcript: string) {
  const phrase = normalize(transcript);
  return voiceCommands.find(([, ...matches]) =>
    matches.some((match) => normalize(match) === phrase),
  )?.[0];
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
          ...(card.privateLines ? [] : card.lines).filter((line) => typeof line === "string").map((line) =>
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

export function dictatedNumber(text: string) {
  const digits = text
    .trim()
    .replace(/[০-৯]/g, (d) => String("০১২৩৪৫৬৭৮৯".indexOf(d)));
  return /^\d+(\.\d+)?$/.test(digits) ? digits : undefined;
}
