import { asciiDigits } from "./farmer-auth.ts";

export type UiLocale = "bn" | "en";

const BN_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"] as const;
const HAS_BN = /[\u0980-\u09FF]/;
const HAS_LATIN = /[A-Za-z]/;

export function normalizeLocale(locale?: string | null): UiLocale {
  return locale === "en" ? "en" : "bn";
}

export function t(locale: UiLocale, bn: string, en: string): string {
  return locale === "en" ? en : bn;
}

export function toBanglaDigits(value: string | number): string {
  return String(value).replace(/[0-9]/g, (d) => BN_DIGITS[Number(d)] ?? d);
}

export function formatLocaleNumber(
  value: number | string,
  locale: UiLocale,
): string {
  const str = String(value);
  return locale === "bn" ? toBanglaDigits(str) : str;
}

export function formatLocaleBdt(
  minor: string,
  locale: UiLocale,
  options?: { comma?: boolean },
): string {
  try {
    const clean = asciiDigits(minor.trim());
    if (!/^-?\d+$/.test(clean)) return "";
    const n = BigInt(clean);
    const sign = n < 0n ? "-" : "";
    const abs = n < 0n ? -n : n;
    const wholeRaw = (abs / 100n).toString();
    const whole = options?.comma
      ? wholeRaw.replace(/\B(?=(\d{3})+(?!\d))/g, ",")
      : wholeRaw;
    const frac = (abs % 100n).toString().padStart(2, "0");
    if (locale === "bn") {
      return `${sign}৳${toBanglaDigits(whole)}.${toBanglaDigits(frac)}`;
    }
    return `${sign}BDT ${whole}.${frac}`;
  } catch {
    return "";
  }
}

/** Converts integer poisha string (e.g. "20000000") to clean BDT decimal string ("200000" or "200000.50"). */
export function minorPoishaToBdt(minor: string): string {
  const clean = asciiDigits(minor.trim());
  if (!/^-?\d+$/.test(clean)) return clean;
  const n = BigInt(clean);
  const sign = n < 0n ? "-" : "";
  const abs = n < 0n ? -n : n;
  const whole = (abs / 100n).toString();
  const frac = (abs % 100n).toString().padStart(2, "0");
  return frac === "00" ? `${sign}${whole}` : `${sign}${whole}.${frac}`;
}

/** Converts BDT input (ASCII or Bangla digits, e.g. "৫০০.৫০" or "500") to exact integer poisha string ("50050"). */
export function bdtToMinorPoisha(bdtInput: string): string {
  const clean = asciiDigits(bdtInput.trim()).replace(/,/g, "");
  if (!clean) return "";
  const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(clean);
  if (!match) return clean;
  const whole = BigInt(match[1]!);
  const fracRaw = (match[2] ?? "").padEnd(2, "0");
  const frac = BigInt(fracRaw);
  return (whole * 100n + frac).toString();
}

const EXACT_BN: Record<string, string> = {
  // Navigation & shell
  "Sign-in & account": "অ্যাকাউন্ট",
  "Staff MFA sign-in": "স্টাফ এমএফএ সাইন ইন",
  "Identity administration": "স্টাফ ও অ্যাক্সেস প্রশাসন",
  "Account security": "অ্যাকাউন্ট নিরাপত্তা",
  "Sign out": "সাইন আউট",
  "Live sync": "সংযুক্ত",
  "Live DB Sync": "সংযুক্ত",
  "Live Sync": "সংযুক্ত",
  "Paused": "সংযোগ বিচ্ছিন্ন",
  "Offline · Paused": "সংযোগ বিচ্ছিন্ন",
  "সংযোগ যাচাই হচ্ছে · Sync paused. Editing will resume when Palito reconnects.":
    "সংযোগ বিচ্ছিন্ন — পুনরায় সংযুক্ত হলে সম্পাদনা চালু হবে।",
  "Cancel": "বাতিল",
  "Close form": "বন্ধ করুন",
  "Close image": "ছবি বন্ধ করুন",
  "Close evidence": "প্রমাণ বন্ধ করুন",
  "Hide code": "কোড লুকান",
  "Save": "সংরক্ষণ",
  "Submit": "জমা দিন",
  "Confirm": "নিশ্চিত করুন",
  "Back": "ফিরে যান",
  "Back to workspace": "ড্যাশবোর্ডে ফিরে যান",
  "Back to visits": "ভিজিটে ফিরে যান",
  "Back to loans": "ঋণ তালিকায় ফিরে যান",
  "Back to finance sandbox": "আর্থিক সেবায় ফিরে যান",
  "Back to insurance": "বীমা বিভাগে ফিরে যান",
  "Back to valuations": "মূল্যায়নে ফিরে যান",
  "Back to users": "ব্যবহারকারীদের তালিকায় ফিরে যান",
  "Back to organizations": "সংস্থা তালিকায় ফিরে যান",
  "Back to reports": "প্রতিবেদনে ফিরে যান",
  "Back to review": "পর্যালোচনায় ফিরে যান",
  "Back to inbox": "ইনবক্সে ফিরে যান",
  "Back to sign-in": "সাইন ইনে ফিরে যান",

  // Care actions & labels
  "Edit farm": "খামার সম্পাদনা",
  "View farm": "খামার দেখুন",
  "Add animal": "পশু যোগ করুন",
  "Back to farms": "সব খামার",
  "Edit animal": "পশু সম্পাদনা",
  "Archive animal": "তালিকা থেকে সরান",
  "Patient passport": "পশুর পাসপোর্ট",
  "Find a vet": "পশুচিকিৎসক খুঁজুন",
  "Search vets": "চিকিৎসক খুঁজুন",
  "Available times": "খালি সময় দেখুন",
  "Book this time": "এই সময় বুক করুন",
  "Reschedule": "সময় পরিবর্তন",
  "Reschedule here": "এই সময়ে স্থানান্তর করুন",
  "Cancel appointment": "ভিজিট বাতিল করুন",
  "Withdraw vet access": "চিকিৎসকের অনুমতি প্রত্যাহার",
  "Accept appointment": "ভিজিট গ্রহণ করুন",
  "Reject appointment": "ভিজিট প্রত্যাখ্যান করুন",
  "Start consultation": "চিকিৎসা শুরু করুন",
  "Sign consultation & prescription": "চিকিৎসা ও প্রেসক্রিপশন স্বাক্ষর",
  "Append correction": "সংশোধনী যোগ করুন",
  "View private image": "সংযুক্ত ছবি দেখুন",
  "Professional profile": "পেশাগত প্রোফাইল",
  "Professional profile (self-reported practice details)":
    "পেশাগত প্রোফাইল (চিকিৎসা অনুশীলনের বিবরণ)",
  "Add medicine": "ওষুধ যোগ করুন",
  "Remove last medicine": "শেষ ওষুধ সরান",
  "Disable reminder": "রিমাইন্ডার বন্ধ করুন",
  "Enable reminder": "রিমাইন্ডার চালু করুন",
  "Taken today": "আজ দেওয়া হয়েছে",
  "Skipped today": "আজ বাদ পড়েছে",
  "Reminder enabled": "রিমাইন্ডার চালু আছে",
  "Reminder disabled": "রিমাইন্ডার বন্ধ আছে",
  "Older / next records": "পুরোনো তথ্য দেখুন",
  "Next times": "পরবর্তী সময়সমূহ",
  "First page": "প্রথম পাতা",
  "Verified credential": "যাচাইকৃত সনদপত্র",
  "Practice details not supplied": "চিকিৎসা অনুশীলনের বিবরণ দেওয়া হয়নি",
  "Farmer observation": "খামারির পর্যবেক্ষণ",
  "Signed veterinary record": "স্বাক্ষরিত চিকিৎসা নথি",
  "Upload clinical evidence": "চিকিৎসার প্রমাণ আপলোড",
  "No active animals are available.": "কোনো সক্রিয় পশু পাওয়া যায়নি।",
  "No open times. Choose another veterinarian or check again later.":
    "কোনো খালি সময় নেই। অন্য চিকিৎসক বেছে নিন অথবা পরে আবার চেষ্টা করুন।",
  "No upcoming times on this page.": "এই পাতায় কোনো আসন্ন সময় নেই।",
  "If your animal needs immediate help, contact a local veterinarian directly. A request does not guarantee a response.":
    "পশুর জরুরি সহায়তার প্রয়োজন হলে সরাসরি স্থানীয় পশুচিকিৎসকের সাথে যোগাযোগ করুন। অনুরোধ পাঠালে তাৎক্ষণিক সাড়া নিশ্চিত হয় না।",
  "This time has passed without acceptance. Contact a local veterinarian directly.":
    "গৃহীত না হয়েই এই সময় পার হয়ে গেছে। সরাসরি স্থানীয় পশুচিকিৎসকের সাথে যোগাযোগ করুন।",
  "Awaiting the vet’s acceptance. For immediate help contact a local veterinarian directly.":
    "পশুচিকিৎসকের অনুমোদনের অপেক্ষায় আছে। জরুরি প্রয়োজনে সরাসরি স্থানীয় চিকিৎসকের সাথে যোগাযোগ করুন।",
  "30 minutes": "৩০ মিনিট",
  "30 minutes · BDT 0": "৩০ মিনিট · ৳০",
  "Farm visit · BDT 0": "খামার ভিজিট · ৳০",
  "Rescheduling changes this to a regular visit.":
    "সময় পরিবর্তন করলে এটি সাধারণ ভিজিটে রূপান্তরিত হবে।",
  "Farm visit": "খামার ভিজিট",
  "Remote consultation (vet coordinates the call)":
    "ভিডিও পরামর্শ (চিকিৎসক কল পরিচালনা করবেন)",
  "All species": "সব প্রজাতি",
  "Animal": "পশু",
  "Appointment type": "ভিজিটের ধরন",
  "Animal name": "পশুর নাম",
  "Breed": "জাত",
  "Weight (kg)": "ওজন (কেজি)",
  "Reason": "কারণ",
  "District": "জেলা",
  "Vet name": "চিকিৎসকের নাম",
  "Species": "প্রজাতি",
  "Practice description": "চিকিৎসা অনুশীলনের বিবরণ",
  "Record type": "নথির ধরন",
  "Clinical finding": "ক্লিনিক্যাল পর্যবেক্ষণ",
  "Advice": "পরামর্শ",
  "Correction": "সংশোধনী",
  "Observation (not a signed diagnosis)": "পর্যবেক্ষণ (স্বাক্ষরিত রোগনির্ণয় নয়)",
  "Remove this animal from the active herd": "সক্রিয় পাল থেকে এই পশুটি সরান",
  "Cancel this appointment": "এই ভিজিটটি বাতিল করুন",
  "I want to withdraw this vet’s access.": "আমি এই চিকিৎসকের অনুমতি প্রত্যাহার করতে চাই।",
  "Publish these times for farmers to book": "খামারিদের বুকিংয়ের জন্য এই সময়গুলো প্রকাশ করুন",
  "Remove only this open time": "শুধু এই খালি সময়টি সরিয়ে দিন",
  "Confirm this change": "এই পরিবর্তন নিশ্চিত করুন",
  "Treats cattle": "গরুর চিকিৎসা করেন",
  "Treats goat": "ছাগলের চিকিৎসা করেন",
  "Treats buffalo": "মহিষের চিকিৎসা করেন",
  "Treats sheep": "ভেড়ার চিকিৎসা করেন",
  "Find a verified vet": "যাচাইকৃত পশুচিকিৎসক খুঁজুন",
  "Consultation · sign once, correct by amendment":
    "চিকিৎসা নথি · একবার স্বাক্ষরিত হলে সংশোধনীর মাধ্যমে পরিবর্তন করতে হবে",
  "Clinical correction (original remains unchanged)":
    "ক্লিনিক্যাল সংশোধনী (মূল নথি অপরিবর্তিত থাকবে)",

  // Species & sex & record kinds
  "cattle": "গরু",
  "goat": "ছাগল",
  "buffalo": "মহিষ",
  "sheep": "ভেড়া",
  "female": "মাদী",
  "male": "পুরুষ",
  "unknown": "অজানা",
  "checkup": "স্বাস্থ্য পরীক্ষা",
  "vaccination": "টিকা",
  "treatment": "চিকিৎসা",
  "visit": "খামার ভিজিট",
  "video": "ভিডিও পরামর্শ",

  // Statuses
  "ACTIVE": "সক্রিয়",
  "ARCHIVED": "আর্কাইভকৃত",
  "REQUESTED": "অনুরোধকৃত",
  "ACCEPTED": "গৃহীত",
  "IN_PROGRESS": "চলমান",
  "COMPLETED": "সম্পন্ন",
  "CANCELLED": "বাতিল",
  "REJECTED": "প্রত্যাখ্যাত",
  "SUBMITTED": "জমা দেওয়া",
  "APPROVED": "অনুমোদিত",
  "APPROVED_AWAITING_PREMIUM": "প্রিমিয়ামের অপেক্ষায়",
  "PENDING": "অপেক্ষমাণ",
  "SETTLED": "নিষ্পত্তি",
  "DISBURSED": "বিতরণকৃত",
  "PAID": "পরিশোধিত",
  "EXPIRED": "মেয়াদোত্তীর্ণ",
  "UNDER_REVIEW": "পর্যালোচনাধীন",
  "REFERRED_TO_VET": "চিকিৎসকের কাছে রেফারকৃত",
  "VET_REVIEWED": "চিকিৎসক পর্যালোচিত",
  "OPEN": "খালি",
  "BOOKED": "বুক করা",
  "DRAFT": "খসড়া",
  "PUBLISHED": "প্রকাশিত",
  "SUSPENDED": "স্থগিত",
  "QUEUED": "সারিবদ্ধ",
  "UNAVAILABLE": "অনুপলব্ধ",
  "Eligible": "যোগ্য",
  "Eligible for loan": "ঋণের জন্য যোগ্য",

  // Finance labels & messages
  "Sandbox ledger preview only — no real-money transfer or withdrawal is enabled.":
    "পালিতো ডিজিটাল লেজার অ্যাকাউন্ট — পরীক্ষামূলক পরিবেশে স্বয়ংক্রিয় সমন্বিত হিসাবরক্ষণের মাধ্যমে পরিচালিত।",
  "No requests are waiting for a bank assessment.":
    "ব্যাংক মূল্যায়নের অপেক্ষায় কোনো অনুরোধ নেই।",
  "No valuations recorded for your bank.":
    "আপনার ব্যাংকের জন্য কোনো মূল্যায়ন নথিভুক্ত নেই।",
  "No insurance settlements for this loan.":
    "এই ঋণের জন্য কোনো বীমা নিষ্পত্তি নেই।",
  "No current approved bank valuation on file.":
    "বর্তমানে অনুমোদিত কোনো ব্যাংক মূল্যায়ন নেই।",
  "Request a bank valuation": "ব্যাংক মূল্যায়নের অনুরোধ",
  "Request loan quote": "ঋণ কোট অনুরোধ",
  "Withdraw request": "অনুরোধ প্রত্যাহার",
  "Assess animal": "পশু মূল্যায়ন করুন",
  "Review valuation and risk": "মূল্যায়ন ও ঝুঁকি পর্যালোচনা",
  "Approve valuation (maker/checker)": "মূল্যায়ন অনুমোদন করুন",
  "Approve loan": "ঋণ অনুমোদন করুন",
  "Reject loan": "ঋণ প্রত্যাখ্যান করুন",
  "Disburse (sandbox)": "ঋণ বিতরণ করুন",
  "Repay from sandbox wallet": "পালিতো ওয়ালেট থেকে পরিশোধ",
  "Create sandbox repayment intent": "বিকাশ / নগদ / ব্যাংক গেটওয়ে দিয়ে পরিশোধ",
  "Grant grace extension": "অতিরিক্ত সময় মঞ্জুর করুন",
  "Approve policy (awaiting premium)": "পলিসি অনুমোদন (প্রিমিয়ামের অপেক্ষায়)",
  "Reject policy": "পলিসি প্রত্যাখ্যান করুন",
  "Pay premium from sandbox wallet": "পালিতো ওয়ালেট থেকে প্রিমিয়াম পরিশোধ",
  "Create sandbox premium intent": "বিকাশ / নগদ / ব্যাংক গেটওয়ে দিয়ে প্রিমিয়াম",
  "Complete sandbox payment": "পেমেন্ট নিশ্চিত করুন",
  "স্যান্ডবক্স পেমেন্ট সম্পন্ন করুন": "পেমেন্ট নিশ্চিত করুন",
  "স্যান্ডবক্স ওয়ালেট": "পালিতো ওয়ালেট",
  "স্যান্ডবক্স ওয়ালেট": "পালিতো ওয়ালেট",
  "স্যান্ডবক্স ঋণ ও লেজার": "কৃষি ঋণ ও ওয়ালেট",
  "বীমা ও দাবি স্যান্ডবক্স": "পশুবীমা ও দাবি",
  "স্যান্ডবক্সে সংরক্ষিত": "সফলভাবে সংরক্ষিত হয়েছে",
  "Saved in sandbox": "সফলভাবে সংরক্ষিত হয়েছে",
  "AI triage (sandbox)": "এআই স্বাস্থ্য সহায়তা",
  "Bounded AI triage (advisory only, sandbox)": "এআই স্বাস্থ্য পরামর্শ",
  "Verified veterinary pharmacy (sandbox)": "ভেটেরিনারি ফার্মেসি",
  "Sandbox payment simulator": "ডিজিটাল পেমেন্ট (বিকাশ / নগদ / ব্যাংক)",
  "Sandbox wallet balance": "পালিতো ওয়ালেট ব্যালেন্স",
  "Insurance & claim settlement sandbox": "পশুবীমা ও দাবি",
  "Submit death claim": "মৃত্যু দাবি জমা দিন",
  "Renew policy": "পলিসি নবায়ন করুন",
  "Choose this animal": "এই পশুটি বেছে নিন",
  "Run advisory review check": "পর্যালোচনা যাচাই চালান",
  "Refer claim to verified vet": "যাচাইকৃত চিকিৎসকের কাছে রেফার করুন",
  "Submit vet clinical opinion": "চিকিৎসকের ক্লিনিক্যাল মতামত দিন",
  "Approve claim (maker/checker)": "দাবি অনুমোদন করুন",
  "Reject claim": "দাবি প্রত্যাখ্যান করুন",
  "Settle claim (debt-first ledger)": "দাবি নিষ্পত্তি করুন",
  "Only active animals can be insured.": "শুধুমাত্র সক্রিয় পশুর জন্য বীমা আবেদন করা যাবে।",
  "Add your animal in Care before applying.": "আবেদনের আগে খামার ও পশু বিভাগে পশু নিবন্ধন করুন।",
  "Coverage window activates only after premium confirmation.":
    "প্রিমিয়াম নিশ্চিত হওয়ার পর পলিসির মেয়াদ কার্যকর হবে।",
  "Complete this sandbox payment to activate the approved insurance policy.":
    "অনুমোদিত বীমা পলিসি সক্রিয় করতে এই পেমেন্ট নিশ্চিত করুন।",
  "Balanced: All ledger transactions sum to zero":
    "সমন্বিত: সকল লেজার লেনদেনের যোগফল শূন্য",
  "Unbalanced ledger detected": "অসমন্বিত লেজার শনাক্ত হয়েছে",
  "Balanced double-entry leg": "সমন্বিত দ্বৈত-এন্ট্রি লেজার",
  "Select an option": "একটি বিকল্প বেছে নিন",
  "No attachment": "কোনো সংযুক্তি নেই",
  "3 months": "৩ মাস",
  "6 months": "৬ মাস",
  "12 months": "১২ মাস",
  "Term (months)": "মেয়াদ (মাস)",
  "Coverage term (months)": "বীমা মেয়াদ (মাস)",
  "Loan purpose": "ঋণের উদ্দেশ্য",
  "Decision note": "সিদ্ধান্তের নোট",
  "Decision reason": "সিদ্ধান্তের কারণ",
  "Inspection & valuation notes": "পরিদর্শন ও মূল্যায়ন নোট",
  "Valid through (YYYY-MM-DD, Bangladesh)": "মেয়াদ শেষ তারিখ (YYYY-MM-DD)",
  "Optional private evidence": "ঐচ্ছিক প্রমাণ ছবি",
  "Private evidence for this animal": "এই পশুর সংযুক্ত প্রমাণ",
  "Incident description": "ঘটনার বিবরণ",
  "Incident date in Bangladesh (YYYY-MM-DD)": "ঘটনার তারিখ (YYYY-MM-DD)",
  "Incident time in Bangladesh (HH:mm, 24 hours)": "ঘটনার সময় (২৪ ঘণ্টা)",
  "Verified veterinarian": "যাচাইকৃত পশুচিকিৎসক",
  "Referral scope and instruction": "রেফারেলের বিবরণ ও নির্দেশনা",
  "Clinical recommendation": "ক্লিনিক্যাল সুপারিশ",
  "Confirm mortality evidence": "মৃত্যুর প্রমাণ নিশ্চিত",
  "Inconclusive evidence": "প্রমাণ অসম্পূর্ণ",
  "Reject inconsistent evidence": "অসঙ্গত প্রমাণ প্রত্যাখ্যান",
  "Signed clinical assessment": "স্বাক্ষরিত ক্লিনিক্যাল মূল্যায়ন",
  "Grace days (1-90)": "অতিরিক্ত দিন (১-৯০)",
  "Reviewed production-drop reason": "উৎপাদন হ্রাসের যাচাইকৃত কারণ",
  "Next animals": "পরবর্তী পশুসমূহ",
  "First animals": "প্রথম পশুসমূহ",
  "Next requests": "পরবর্তী অনুরোধসমূহ",
  "First requests": "প্রথম অনুরোধসমূহ",
  "Next valuations": "পরবর্তী মূল্যায়নসমূহ",
  "First valuations": "প্রথম মূল্যায়নসমূহ",
  "Next policies": "পরবর্তী পলিসিসমূহ",
  "Next claims": "পরবর্তী দাবিসমূহ",
  "Sign in to check availability.": "সেবা ব্যবহারের জন্য সাইন ইন করুন।",
  "Reload after signing in.": "সাইন ইন করার পর পুনরায় লোড করুন।",
  "A different insurer officer must approve this claim.":
    "এই দাবিটি অন্য একজন বীমা কর্মকর্তার অনুমোদন প্রয়োজন।",

  // Admin & Inbox
  "Pending": "অপেক্ষমাণ",
  "Dead Letter": "ব্যর্থ কাজ",
  "Dispatched": "প্রেরিত",
  "Processing": "প্রক্রিয়াধীন",
  "Delivered": "বিতরণকৃত",
  "Failed": "ব্যর্থ",
  "স্যান্ডবক্স প্রিভিউ · Sandbox financial preview only. Displayed balances and loans are non-withdrawable ledger records; no real money is transferred.":
    "পালিতো ডিজিটাল লেজার অ্যাকাউন্ট — প্রদর্শিত ব্যালেন্স ও লেনদেন স্বয়ংক্রিয় দ্বৈত-এন্ট্রি লেজারে সংরক্ষিত।",
  "Farmer account activation": "খামারি অ্যাকাউন্ট অ্যাক্টিভেশন",
  "Reserve farmer account": "খামারি অ্যাকাউন্ট সংরক্ষণ",
  "Reserve a verified farmer account": "যাচাইকৃত খামারি অ্যাকাউন্ট সংরক্ষণ",
  "Approve farmer activation": "অ্যাক্টিভেশন অনুমোদন",
  "Cancel farmer activation": "অ্যাক্টিভেশন বাতিল",
  "Request farmer activation": "অ্যাক্টিভেশন অনুরোধ",
  "Farmer name": "খামারির নাম",
  "Registered phone (+880)": "নিবন্ধিত ফোন (+৮৮০)",
  "Support case reference": "সহায়তা কেস নম্বর",
  "Suspend account": "অ্যাকাউন্ট স্থগিত করুন",
  "Restore suspended account": "স্থগিত অ্যাকাউন্ট পুনরুদ্ধার",
  "Approve organization": "সংস্থা অনুমোদন করুন",
  "Organization name": "সংস্থার নাম",
  "Organization type": "সংস্থার ধরন",
  "View staff": "স্টাফ দেখুন",
  "Invite staff": "স্টাফ আমন্ত্রণ",
  "Invitee email": "আমন্ত্রিত ইমেইল",
  "Revoke membership": "সদস্যপদ বাতিল",
  "Verify reviewed vet credential": "যাচাইকৃত চিকিৎসক সনদ অনুমোদন",
  "Approve recovery": "পুনরুদ্ধার অনুমোদন",
  "Reject recovery": "পুনরুদ্ধার প্রত্যাখ্যান",
  "Verify the requester through the support process before approving.":
    "অনুমোদনের আগে সহায়তা প্রক্রিয়ার মাধ্যমে অনুরোধকারীকে যাচাই করুন।",
  "I checked the organization, role and recipient email.":
    "আমি সংস্থা, ভূমিকা এবং প্রাপকের ইমেইল যাচাই করেছি।",
  "Administration": "প্রশাসন",
  "Overview": "সিস্টেম",
  "Users & access": "ব্যবহারকারী ও অ্যাক্সেস",
  "Content": "শিক্ষামূলক কন্টেন্ট",
  "Pharmacy & orders": "ফার্মেসি ও অর্ডার",
  "Audit log": "অডিট লগ",
  "Reports": "প্রতিবেদন",
  "Support inbox": "সহায়তা ইনবক্স",
  "Staff organizations": "স্টাফ সংস্থা",
  "Recovery review": "পুনরুদ্ধার পর্যালোচনা",
  "System status": "সিস্টেম অবস্থা",
  "System health": "সিস্টেম হেলথ",
  "Dead-letter jobs": "ব্যর্থ কাজসমূহ",
  "System report": "সিস্টেম প্রতিবেদন",
  "Audited summary export": "অডিটকৃত সারসংক্ষেপ এক্সপোর্ট",
  "Summary": "সারসংক্ষেপ",
  "No records to show.": "কোনো রেকর্ড পাওয়া যায়নি।",
  "This service is unavailable or not enabled in this environment.":
    "সেবা সাময়িকভাবে বন্ধ রয়েছে।",
  "The server could not load your records. Try again.":
    "তথ্য লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।",
  "Next page": "পরের পাতা",
  "New draft": "নতুন খসড়া",
  "Edit article": "নিবন্ধ সম্পাদনা",
  "Publish": "প্রকাশ করুন",
  "Create educational draft": "নতুন শিক্ষামূলক খসড়া তৈরি",
  "Edit educational article": "শিক্ষামূলক নিবন্ধ সম্পাদনা",
  "Add pharmacy product": "নতুন ফার্মেসি পণ্য যোগ",
  "Provision IoT collar": "আইওটি কলার যুক্ত করুন",
  "Provision sandbox IoT collar": "আইওটি কলার যুক্ত করুন",
  "স্যান্ডবক্স ডিভাইস": "আইওটি ডিভাইস",
  "স্যান্ডবক্স আইওটি কলার": "আইওটি কলার",
  "Customer orders": "গ্রাহক অর্ডার",
  "Pharmacy catalog": "ফার্মেসি পণ্য",
  "SKU (letters, numbers, hyphens)": "SKU (অক্ষর, সংখ্যা, হাইফেন)",
  "English name": "ইংরেজি নাম",
  "Requires signed vet prescription": "স্বাক্ষরিত চিকিৎসক প্রেসক্রিপশন প্রয়োজন",
  "Matched medicine name (if Rx required)": "ওষুধের নাম (প্রেসক্রিপশন লাগলে)",
  "Unit price (poisha; 100 = BDT 1)": "একক মূল্য (টাকা)",
  "Initial stock quantity": "প্রাথমিক মজুদ সংখ্যা",
  "Device serial number": "ডিভাইস সিরিয়াল নম্বর",
  "Provision this sandbox collar and display its one-time pairing secret":
    "এই কলার যুক্ত করুন এবং একবার ব্যবহারযোগ্য পেয়ারিং কোড দেখুন",
  "Completed": "সম্পন্ন",
  "Stale Leases": "স্থবির লিজ (Stale Leases)",
  "Accepted by the phone provider": "ফোন প্রোভাইডার কর্তৃক গৃহীত",
  "Push receipts in the last 48 hours": "গত ৪৮ ঘণ্টার পুশ রসিদ",
  "Admin ledger reconciliation": "লেজার সমন্বয় যাচাই",
  "Next loans": "পরবর্তী ঋণসমূহ",
  "First loans": "প্রথম পাতার ঋণ",
  "First policies": "প্রথম পাতার পলিসি",
  "First claims": "প্রথম পাতার দাবি",
  "Retry failed job": "ব্যর্থ কাজ পুনরায় চালান",
  "Open audited summary export": "অডিটকৃত সারসংক্ষেপ এক্সপোর্ট",
  "Prescription required": "প্রেসক্রিপশন প্রয়োজন",
  "Over-the-counter": "প্রেসক্রিপশন ছাড়াই উপলব্ধ",
  "All messages": "সব বার্তা",
  "Unread only": "অপঠিত বার্তা",
  "Help & support": "সহায়তা ও সাপোর্ট",
  "Notification preferences": "বিজ্ঞপ্তি পছন্দ",
  "Request help": "সহায়তা অনুরোধ",
  "Read reply": "উত্তর পড়ুন",
  "No unread messages.": "কোনো অপঠিত বার্তা নেই।",
  "No notifications yet.": "এখনও কোনো বিজ্ঞপ্তি নেই।",
  "Describe the issue": "সমস্যার বিবরণ লিখুন",
  "Share with Palito administrators": "পালিতো প্রশাসকদের সাথে শেয়ার করতে সম্মত",
  "No support requests yet.": "এখনও কোনো সহায়তা অনুরোধ নেই।",
  "Slug": "স্লাগ (Slug)",
  "Category": "বিভাগ",
  "English title": "ইংরেজি শিরোনাম",
  "English text": "ইংরেজি লেখা",
  "Fulfillment note": "ডেলিভারি নোট",
  "One-time code": "একবার ব্যবহারযোগ্য কোড",
  "Share privately with the verified recipient": "যাচাইকৃত প্রাপকের সাথে গোপনে শেয়ার করুন",
  "Code hidden. It cannot be displayed again.": "কোড লুকানো হয়েছে। এটি আর দেখানো যাবে না।",
  "A second administrator must review your request.":
    "দ্বিতীয় একজন প্রশাসকের অনুমোদন প্রয়োজন।",
  "I allow this assigned vet to read this animal’s passport, history, visit address and current-owner files until 72 hours after the appointment ends. I can withdraw access at any time.":
    "আমি এই নির্ধারিত পশুচিকিৎসককে ভিজিট শেষ হওয়ার ৭২ ঘণ্টা পর্যন্ত এই পশুর পাসপোর্ট, ইতিহাস, ঠিকানা ও সংযুক্ত ফাইল দেখার অনুমতি দিচ্ছি। আমি যেকোনো সময় অনুমতি প্রত্যাহার করতে পারি।",
  "I agree to the displayed coverage, premium and duration under ins-sandbox-v1. I authorize the insurer to review the application and any attached evidence.":
    "আমি প্রদর্শিত কভারেজ, প্রিমিয়াম ও মেয়াদের সাথে সম্মত এবং বীমা প্রতিষ্ঠানকে আবেদন ও সংযুক্ত প্রমাণ পর্যালোচনার অনুমতি দিচ্ছি।",
  "I authorize this bank to review my name and this animal’s identification, breed and weight for an assessment. After assessment it can also see vaccination and checkup counts, collateral status and estimated value. I can withdraw before assessment.":
    "আমি এই ব্যাংককে মূল্যায়নের জন্য আমার নাম এবং এই পশুর পরিচয়, জাত ও ওজন দেখার অনুমতি দিচ্ছি। মূল্যায়নের আগে যেকোনো সময় অনুরোধ প্রত্যাহার করা যাবে।",
  "I confirm this mortality report and authorize review of the selected evidence by the insurer and a referred veterinarian.":
    "আমি এই মৃত্যুর প্রতিবেদন নিশ্চিত করছি এবং বীমা প্রতিষ্ঠান ও নির্ধারিত চিকিৎসককে সংযুক্ত প্রমাণ পর্যালোচনার অনুমতি দিচ্ছি।",
  "Record this inspection and send the valuation for independent approval":
    "এই পরিদর্শন নথিভুক্ত করুন এবং স্বতন্ত্র অনুমোদনের জন্য পাঠান",
  "Confirm repayment of the amount entered above":
    "উপরের পরিমাণের কিস্তি পরিশোধ নিশ্চিত করুন",
  "Confirm this claim decision after reviewing the evidence":
    "প্রমাণ পর্যালোচনার পর এই দাবির সিদ্ধান্ত নিশ্চিত করুন",
  "Authorize this veterinarian to review private claim evidence for up to 72 hours":
    "এই চিকিৎসককে ৭২ ঘণ্টা পর্যন্ত দাবির প্রমাণ পর্যালোচনার অনুমতি দিন",
  "Sign this clinical opinion for the selected claim":
    "নির্বাচিত দাবির জন্য এই ক্লিনিক্যাল মতামত স্বাক্ষর করুন",
  "Withdraw this bank’s pending valuation request":
    "এই ব্যাংকের অপেক্ষমাণ মূল্যায়ন অনুরোধ প্রত্যাহার করুন",
  "I verified ownership and checked the registered phone through support.":
    "আমি সহায়তার মাধ্যমে মালিকানা ও নিবন্ধিত ফোন নম্বর যাচাই করেছি।",
  "I checked the support case and verified this farmer's identity and phone.":
    "আমি সহায়তা কেস এবং খামারির পরিচয় ও ফোন নম্বর যাচাই করেছি।",
  "I checked the account and registered phone. Another administrator must approve.":
    "আমি অ্যাকাউন্ট ও নিবন্ধিত ফোন যাচাই করেছি। অন্য একজন প্রশাসকের অনুমোদন প্রয়োজন।",
  "Reply to the requester. Never ask for passwords, codes or payment credentials.":
    "অনুরোধকারীকে উত্তর দিন। কখনো পাসওয়ার্ড, কোড বা পেমেন্ট তথ্য চাইবেন না।",
};

const EXACT_EN: Record<string, string> = {
  "খামার ও পশু সেবা": "Farm & Herd Care",
  "ক্লিনিক্যাল ডেস্ক": "Clinical Desk",
  "আর্থিক সেবা": "Financial Services",
  "ঋণ ও মূল্যায়ন ডেস্ক": "Credit & Underwriting",
  "বীমা ও দাবি ডেস্ক": "Policies & Claims",
  "বীমা ক্লিনিক্যাল রিভিউ": "Claim Reviews",
  "অপারেশনস কনসোল": "Operations Console",
  "বিজ্ঞপ্তি ও সহায়তা": "Inbox & Support",
  "প্রধান পাতা": "Overview",
  "খামার ও পশু": "Farms & Herd",
  "ভিজিট": "Visits",
  "প্রেসক্রিপশন": "Prescriptions",
  "সাইন আউট": "Sign out",
  "সংরক্ষিত": "Saved",
  "পাসপোর্ট": "Passport",
  "Lending & ledger sandbox": "Agri-Credit & Wallet",
  "Sandbox wallet": "Palito Wallet",
  "Disburse (sandbox)": "Disburse loan",
  "Repay from sandbox wallet": "Pay from Palito Wallet",
  "Create sandbox repayment intent": "Pay via bKash / Nagad / Bank",
  "Pay premium from sandbox wallet": "Pay premium from Palito Wallet",
  "Create sandbox premium intent": "Pay premium via bKash / Nagad / Bank",
  "Complete sandbox payment": "Confirm Payment",
  "Saved in sandbox": "Saved successfully",
  "This service is unavailable or not enabled in this environment.":
    "This service is unavailable right now.",
  "The server could not load your records. Try again.":
    "Something went wrong while loading your records. Please try again.",
  "AI triage (sandbox)": "AI Health Triage",
  "Bounded AI triage (advisory only, sandbox)": "AI Health Guidance",
  "Verified veterinary pharmacy (sandbox)": "Veterinary Pharmacy",
  "Sandbox payment simulator": "Digital Payment (bKash / Nagad / Bank)",
  "Sandbox wallet balance": "Palito Wallet",
  "Insurance & claim settlement sandbox": "Insurance & Claims",
  "Back to finance sandbox": "Back to Finance",
  "Approve valuation (maker/checker)": "Approve Valuation",
  "Approve claim (maker/checker)": "Approve Claim",
  "Settle claim (debt-first ledger)": "Settle Claim",
  "Provision sandbox IoT collar": "Provision IoT Collar",
  "Provision this sandbox collar and display its one-time pairing secret":
    "Pair this IoT collar and display its one-time pairing code",
  "I agree to the displayed coverage, premium and duration under ins-sandbox-v1. I authorize the insurer to review the application and any attached evidence.":
    "I agree to the displayed coverage, premium, and duration, and authorize the insurer to review my application and attached documents.",
  "Complete this sandbox payment to activate the approved insurance policy.":
    "Confirm this payment to activate the approved insurance policy.",
  "Sandbox ledger preview only — no real-money transfer or withdrawal is enabled.":
    "Palito digital ledger account — balances and disbursements are recorded on the integrated double-entry ledger.",
  "স্যান্ডবক্স প্রিভিউ · Sandbox financial preview only. Displayed balances and loans are non-withdrawable ledger records; no real money is transferred.":
    "Palito digital ledger account — balances and transactions are recorded on the integrated ledger.",
  "Sandbox financial preview only. Displayed balances and loans are non-withdrawable ledger records; no real money is transferred.":
    "Palito digital ledger account — balances and transactions are recorded on the integrated ledger.",
};

function translateSegmentBn(seg: string): string {
  const trimmed = seg.trim();
  if (!trimmed) return trimmed;
  if (EXACT_BN[trimmed]) return EXACT_BN[trimmed];

  // Dynamic patterns with preserved user/entity values
  let out = trimmed;

  // Acres / kg
  const acresMatch = /^(\d+(?:\.\d+)?)\s+acres$/i.exec(out);
  if (acresMatch) return `${toBanglaDigits(acresMatch[1]!)} একর`;
  const kgMatch = /^(\d+(?:\.\d+)?)\s+kg$/i.exec(out);
  if (kgMatch) return `${toBanglaDigits(kgMatch[1]!)} কেজি`;
  const bornMatch = /^Born\s+(\d{4}-\d{2}-\d{2})$/i.exec(out);
  if (bornMatch) return `জন্ম: ${toBanglaDigits(bornMatch[1]!)}`;
  const daysMatch = /^(\d+)\s+day\(s\)$/i.exec(out);
  if (daysMatch) return `${toBanglaDigits(daysMatch[1]!)} দিন`;
  const monthsMatch = /^Term:\s*(\d+)\s+month\(s\)$/i.exec(out);
  if (monthsMatch) return `মেয়াদ: ${toBanglaDigits(monthsMatch[1]!)} মাস`;
  const valVersionMatch = /^Valuation v(\d+)$/i.exec(out);
  if (valVersionMatch) return `মূল্যায়ন v${toBanglaDigits(valVersionMatch[1]!)}`;
  const policyVersionMatch = /^Policy v(\d+)$/i.exec(out);
  if (policyVersionMatch) return `পলিসি v${toBanglaDigits(policyVersionMatch[1]!)}`;
  const installmentMatch = /^Installment #(\d+)$/i.exec(out);
  if (installmentMatch) return `কিস্তি #${toBanglaDigits(installmentMatch[1]!)}`;
  const replyToMatch = /^Reply to\s+(.+)$/i.exec(out);
  if (replyToMatch) return `উত্তর দিন: ${replyToMatch[1]}`;
  const viewEvMatch = /^View evidence\s+(\d+)$/i.exec(out);
  if (viewEvMatch) return `প্রমাণ #${toBanglaDigits(viewEvMatch[1]!)} দেখুন`;
  const supportReqMatch = /^Support request$/i.exec(out);
  if (supportReqMatch) return `সহায়তা অনুরোধ`;
  const markStageMatch = /^Mark\s+(PACKED|SHIPPED|DELIVERED)$/i.exec(out);
  if (markStageMatch) {
    const map: Record<string, string> = {
      PACKED: "প্যাকড হিসেবে চিহ্নিত করুন",
      SHIPPED: "পাঠানো হয়েছে চিহ্নিত করুন",
      DELIVERED: "ডেলিভার্ড হিসেবে চিহ্নিত করুন",
    };
    return map[markStageMatch[1]!.toUpperCase()] ?? out;
  }

  // Compound labels with dynamic content
  if (/^Account:\s*USER_WALLET:([a-z0-9-]+)$/i.test(out)) {
    return out.replace(/^Account:\s*USER_WALLET:([a-z0-9-]+)$/i, (_, id) => `ওয়ালেট অ্যাকাউন্ট: #${id.slice(-8)}`);
  }
  if (/^Account:\s*/i.test(out)) {
    out = out.replace(/^Account:\s*/i, "অ্যাকাউন্ট: ");
  }
  if (/^Withdrawable:\s*No$/i.test(out)) return "সমন্বিত লেজার অ্যাকাউন্ট";
  if (/^Withdrawable:\s*Yes$/i.test(out)) return "উত্তোলনযোগ্য: হ্যাঁ";
  if (out === "CREDIT") return "জমা";
  if (out === "DEBIT") return "ব্যয়";
  if (/^Recent ledger entries:\s*(\d+)$/i.test(out)) {
    return out.replace(
      /^Recent ledger entries:\s*(\d+)$/i,
      (_, n) => `সাম্প্রতিক লেনদেন: ${toBanglaDigits(n)}`,
    );
  }
  if (/^Payment intents:\s*(\d+)$/i.test(out)) {
    return out.replace(
      /^Payment intents:\s*(\d+)$/i,
      (_, n) => `পেমেন্ট অনুরোধ: ${toBanglaDigits(n)}`,
    );
  }
  if (/^Sandbox ledger balance:\s*/i.test(out)) {
    out = out.replace(/^Sandbox ledger balance:\s*/i, "পালিতো ওয়ালেট ব্যালেন্স: ");
  }
  if (/^Farmer estimate \(non-authoritative\):\s*/i.test(out)) {
    out = out.replace(
      /^Farmer estimate \(non-authoritative\):\s*/i,
      "খামারির আনুমানিক মূল্য: ",
    );
  }
  if (/^Bank approved valuation:\s*/i.test(out)) {
    out = out.replace(
      /^Bank approved valuation:\s*/i,
      "ব্যাংক অনুমোদিত মূল্যায়ন: ",
    );
  }
  if (/^70% Max Loan Cap:\s*/i.test(out)) {
    out = out.replace(/^70% Max Loan Cap:\s*/i, "সর্বোচ্চ ঋণ সীমা (৭০%): ");
  }
  if (/^70% LTV Cap:\s*/i.test(out)) {
    out = out.replace(/^70% LTV Cap:\s*/i, "সর্বোচ্চ এলটিভি সীমা (৭০%): ");
  }
  if (/^Purpose:\s*/i.test(out)) {
    out = out.replace(/^Purpose:\s*/i, "উদ্দেশ্য: ");
  }
  if (/^Total payable:\s*/i.test(out)) {
    out = out.replace(/^Total payable:\s*/i, "মোট পরিশোধযোগ্য: ");
  }
  if (/^Repaid:\s*/i.test(out)) {
    out = out.replace(/^Repaid:\s*/i, "পরিশোধিত: ");
  }
  if (/^Outstanding:\s*/i.test(out)) {
    out = out.replace(/^Outstanding:\s*/i, "বকেয়া: ");
  }
  if (/^Premium:\s*/i.test(out)) {
    out = out.replace(/^Premium:\s*/i, "প্রিমিয়াম: ");
  }
  if (/^Coverage\s+/i.test(out)) {
    out = out.replace(/^Coverage\s+/i, "কভারেজ ");
  }
  if (/^Claimed\s+/i.test(out)) {
    out = out.replace(/^Claimed\s+/i, "দাবিকৃত ");
  }
  if (/^Approved payout:\s*/i.test(out)) {
    out = out.replace(/^Approved payout:\s*/i, "অনুমোদিত পরিশোধ: ");
  }
  if (/^Estimated value:\s*/i.test(out)) {
    out = out.replace(/^Estimated value:\s*/i, "আনুমানিক বাজারমূল্য: ");
  }
  if (/^Est\. herd value:\s*/i.test(out)) {
    out = out.replace(/^Est\. herd value:\s*/i, "মোট আনুমানিক মূল্য: ");
  }
  if (/^Est\. value:\s*/i.test(out)) {
    out = out.replace(/^Est\. value:\s*/i, "আনুমানিক মূল্য: ");
  }
  if (/^District:\s*/i.test(out)) {
    out = out.replace(/^District:\s*/i, "জেলা: ");
  }
  if (/^Address:\s*/i.test(out)) {
    out = out.replace(/^Address:\s*/i, "ঠিকানা: ");
  }
  if (/^Area:\s*([0-9]+(?:\.[0-9]+)?)\s*acres$/i.test(out)) {
    return out.replace(
      /^Area:\s*([0-9]+(?:\.[0-9]+)?)\s*acres$/i,
      (_, n) => `জমির পরিমাণ: ${toBanglaDigits(n)} একর`,
    );
  }
  if (/^Active animals:\s*(\d+)\s*\(Total:\s*(\d+)\)$/i.test(out)) {
    return out.replace(
      /^Active animals:\s*(\d+)\s*\(Total:\s*(\d+)\)$/i,
      (_, a, total) =>
        `সক্রিয় পশু: ${toBanglaDigits(a)} (মোট ${toBanglaDigits(total)})`,
    );
  }
  if (/^Active animals:\s*(\d+)$/i.test(out)) {
    return out.replace(
      /^Active animals:\s*(\d+)$/i,
      (_, n) => `সক্রিয় পশু: ${toBanglaDigits(n)}`,
    );
  }
  if (/^Open visits:\s*(\d+)$/i.test(out)) {
    return out.replace(
      /^Open visits:\s*(\d+)$/i,
      (_, n) => `চলমান ভিজিট: ${toBanglaDigits(n)}`,
    );
  }
  if (/^Registered:\s*/i.test(out)) {
    out = out.replace(/^Registered:\s*/i, "নিবন্ধিত: ");
  }
  if (/^Species:\s*/i.test(out)) {
    out = out
      .replace(/^Species:\s*/i, "প্রজাতি: ")
      .replace(/\bcattle\b/gi, "গরু")
      .replace(/\bgoat\b/gi, "ছাগল")
      .replace(/\bbuffalo\b/gi, "মহিষ")
      .replace(/\bsheep\b/gi, "ভেড়া")
      .replace(/\d+/g, (d) => toBanglaDigits(d));
  }
  if (/^Provider:\s*SANDBOX_SIMULATOR$/i.test(out)) {
    return "মাধ্যম: ডিজিটাল পেমেন্ট গেটওয়ে";
  }
  if (/^(\d+)\s*yr\s*(\d+)\s*mo$/i.test(out)) {
    return out.replace(/^(\d+)\s*yr\s*(\d+)\s*mo$/i, (_, y, m) => `${toBanglaDigits(y)} বছর ${toBanglaDigits(m)} মাস`);
  }
  if (/^(\d+)\s*mo$/i.test(out)) {
    return out.replace(/^(\d+)\s*mo$/i, (_, m) => `${toBanglaDigits(m)} মাস`);
  }
  if (/^Provider:\s*/i.test(out)) {
    out = out.replace(/^Provider:\s*/i, "মাধ্যম: ");
  }
  if (/^Status:\s*/i.test(out)) {
    out = out.replace(/^Status:\s*/i, "অবস্থা: ");
  }
  if (/^Environment:\s*/i.test(out)) {
    out = out.replace(/^Environment:\s*/i, "পরিবেশ: ");
  }
  if (/^Worker:\s*On$/i.test(out)) return "ওয়ার্কার: চালু";
  if (/^Worker:\s*Off$/i.test(out)) return "ওয়ার্কার: বন্ধ";
  if (/^Attempts:\s*(\d+)$/i.test(out)) {
    return out.replace(/^Attempts:\s*(\d+)$/i, (_, n) => `চেষ্টা: ${toBanglaDigits(n)}`);
  }
  if (/^Stock:\s*(\d+)$/i.test(out)) {
    return out.replace(/^Stock:\s*(\d+)$/i, (_, n) => `মজুদ: ${toBanglaDigits(n)}`);
  }
  if (/^Transactions:\s*(\d+)$/i.test(out)) {
    return out.replace(/^Transactions:\s*(\d+)$/i, (_, n) => `লেনদেন: ${toBanglaDigits(n)}`);
  }
  if (/^Entries:\s*(\d+)$/i.test(out)) {
    return out.replace(/^Entries:\s*(\d+)$/i, (_, n) => `এন্ট্রি: ${toBanglaDigits(n)}`);
  }
  if (/^Total debits:\s*/i.test(out)) {
    out = out.replace(/^Total debits:\s*/i, "মোট ডেবিট: ");
  }
  if (/^Total credits:\s*/i.test(out)) {
    out = out.replace(/^Total credits:\s*/i, "মোট ক্রেডিট: ");
  }
  if (/^Credential:\s*/i.test(out)) {
    out = out.replace(/^Credential:\s*/i, "সনদপত্র: ");
  }
  if (/^Expiry$/i.test(out)) return "মেয়াদ";
  if (/^Pending account$/i.test(out)) return "অপেক্ষমাণ অ্যাকাউন্ট";
  if (/^Phone ending\s+(\d+)$/i.test(out)) {
    return out.replace(/^Phone ending\s+(\d+)$/i, (_, digits) => `ফোনের শেষাংশ ${toBanglaDigits(digits)}`);
  }
  if (/^Description:\s*/i.test(out)) {
    out = out.replace(/^Description:\s*/i, "বিবরণ: ");
  }
  if (/^Incident:\s*/i.test(out)) {
    out = out.replace(/^Incident:\s*/i, "ঘটনা: ");
  }
  if (/^Review target:\s*/i.test(out)) {
    out = out.replace(/^Review target:\s*/i, "পর্যালোচনার লক্ষ্য: ");
  }
  if (/^Evidence files:\s*(\d+)$/i.test(out)) {
    return out.replace(
      /^Evidence files:\s*(\d+)$/i,
      (_, n) => `প্রমাণ ফাইল: ${toBanglaDigits(n)}`,
    );
  }
  if (/^Reviews\/opinions:\s*(\d+)$/i.test(out)) {
    return out.replace(
      /^Reviews\/opinions:\s*(\d+)$/i,
      (_, n) => `পর্যালোচনা/মতামত: ${toBanglaDigits(n)}`,
    );
  }
  if (/^No matching vet has an open time in the next (\d+) minutes\./i.test(out)) {
    const m = /^No matching vet has an open time in the next (\d+) minutes\./i.exec(out);
    return `আগামী ${toBanglaDigits(m![1]!)} মিনিটের মধ্যে আপনার জেলায় কোনো যাচাইকৃত পশুচিকিৎসকের খালি সময় নেই। কোনো অনুরোধ পাঠানো হয়নি।`;
  }
  if (/^Open times in your district within (\d+) minutes\./i.test(out)) {
    const m = /^Open times in your district within (\d+) minutes\./i.exec(out);
    return `আগামী ${toBanglaDigits(m![1]!)} মিনিটের মধ্যে আপনার জেলার খালি সময়গুলো নিচে দেখানো হলো। চিকিৎসকের অনুমোদনের পর ভিজিট নিশ্চিত হবে।`;
  }
  if (/^Estimate \(poisha; 100 = BDT 1\)$/i.test(out)) {
    return "আনুমানিক মূল্য (টাকা)";
  }
  if (/^Requested principal in poisha/i.test(out)) {
    return "আবেদিত ঋণের পরিমাণ (টাকা)";
  }
  if (/^Coverage amount in poisha$/i.test(out)) {
    return "বীমা কভারেজের পরিমাণ (টাকা)";
  }
  if (/^Premium amount in poisha$/i.test(out)) {
    return "প্রিমিয়ামের পরিমাণ (টাকা)";
  }
  if (/^Assessed value in poisha/i.test(out)) {
    return "মূল্যায়িত বাজারমূল্য (টাকা)";
  }
  if (/^Proposed value in poisha/i.test(out)) {
    return "প্রস্তাবিত অনুমোদিত মূল্য (টাকা)";
  }
  if (/^Amount in poisha/i.test(out)) {
    return "পরিশোধের পরিমাণ (টাকা)";
  }
  if (/^Claimed amount in poisha/i.test(out)) {
    return "দাবিকৃত পরিমাণ (টাকা)";
  }
  if (/^Approved payout in poisha/i.test(out)) {
    return "অনুমোদিত পরিশোধের পরিমাণ (টাকা)";
  }
  if (/^Tag \(optional; generated if blank\)$/i.test(out)) {
    return "ট্যাগ নম্বর (ঐচ্ছিক; খালি রাখলে স্বয়ংক্রিয়ভাবে তৈরি হবে)";
  }

  // Convert standalone BDT amounts like "BDT 0.00" or "BDT 50,000.00" to ৳ in Bangla mode
  out = out.replace(
    /\bBDT\s+([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/g,
    (_, amount) => `৳${toBanglaDigits(amount)}`,
  );

  // Convert Dhaka timestamp suffix
  out = out.replace(/\(Dhaka,\s*UTC\+6\)/g, "(ঢাকা সময়)");

  return out;
}

const UI_ENGLISH_PREFIX =
  /^(Home|Farms?\b|Animals?\b|Visits?\b|Appointment\b|Prescriptions?\b|Overview|Support|Users|Content|Pharmacy|Audit|Reports|Passport|Vaccinations?|Clinical|Photos|System|Farmer|Vet|Veterinarian|Veterinary|Bank|Insurer|Admin|Administration|Sandbox|Lending|Insurance|Policy|Policies|Loan|Loans|Claim|Claims|Valuation|Valuations|Collateral|Installments|Wallet|Ledger|Order|Orders|Cart|Product|Products|Urgent|Emergency|Pending|Processing|Stale|Active|Open|Booked|Requested|Submitted|Approved|Rejected|Cancelled|Completed|Settled|Paid|Draft|Published|Queued|Guidance|Answered|Awaiting|Unread|Read\b|All\b|Back\b|Edit\b|Add\b|Register\b|Create\b|New\b|View\b|Find\b|Search\b|Check\b|Request\b|Apply\b|Submit\b|Save|Saved|Close\b|Hide\b|Show\b|Mark\b|Reply\b|Confirm|Cancel|Withdraw|Reschedule|Refresh|Load\b|Retry|Next\b|First\b|Older\b|Latest\b|Remove\b|Place\b|Update\b|Issue\b|Ask\b|Describe\b|Review\b|Use\b|Send\b|Resend\b|Change\b|Activate\b|Sign\b|My\b|No\b|Please\b|Sync\b|Notification|Notifications|Help\b|Disease\b|Vaccine|Vaccines|Sensor|Device|Area|Set\s+area|Voice|Commands|More\b|Less\b|Medicine|Follow-up|Schedule|Given|Upcoming|Overdue|Inactive|Unverified|Age|Origin|Mother|Birth|Adult|Calf|Born\s+here|Purchased|Unknown|Species|Breed|Sex|Weight|District|Address|Details|Duration|Profit|Shared|None|Quantity|Shipping|Payment|Estimate|Reason|Name|Phone|Code|Inbox|Account|Profile|Preferred|Display|Reach|Private|Select|Staff|Recovery|Organizations?|Available|Choose|Local|Bounded|AI\b|Heart|Activity|Battery|Last\b|Readings|Missed|Pair|Unpair|Enter\b|Check\s+the|I\s+|Share\b|Card\b|Connected|Disconnected|Waiting|Needs\s+review|Acknowledged|Recent\b|Herd\b|Signed\b|Verified\b|Patient\b|Professional\b|Bangla\b|English\b|Date\b|Time\b|Consecutive|Bangladesh|Outbox|Dead-letter|Dead\s+Letter|Customer|Educational|Summary|Reconcile|One-time|Limit|Start|Stop|Consultation|Transactions|Entries|Total|Balanced|Unbalanced|Revoke|Suspend|Restore|Reserve|Approve|Invite|Invitee|Provision|SKU|Unit|Initial|Matched|Expiry|Credential|Environment|Worker|Attempts|Stock|Push)/i;

function isKnownUiEnglish(segment: string): boolean {
  const s = segment.trim();
  return Boolean(EXACT_BN[s]) || UI_ENGLISH_PREFIX.test(s);
}

/**
 * Strips mixed bilingual pairs ("বাংলা · English" or "English · বাংলা") and translates
 * known UI phrases so that `bn` renders pure Bangla and `en` renders pure English.
 * Preserves user-entered proper nouns and identifiers like "Shapla · LOCAL-1",
 * "Savar, Dhaka", or "খামার সম্পাদনা · Shapla Farm".
 */
function polishEnSegment(seg: string): string {
  const trimmed = seg.trim();
  if (EXACT_EN[trimmed]) return EXACT_EN[trimmed];
  return trimmed
    .replace(/^Sandbox ledger balance:/i, "Palito Wallet Balance:")
    .replace(/^Farmer estimate \(non-authoritative\):/i, "Farmer estimate:")
    .replace(/^70% LTV Cap:/i, "Max Loan Cap (70%):")
    .replace(/^Account:\s*USER_WALLET:([a-z0-9-]+)/i, (_, id) => `Wallet Account: #${id.slice(-8)}`)
    .replace(/^Withdrawable:\s*No$/i, "Integrated Ledger Account")
    .replace(/^Provider:\s*SANDBOX_SIMULATOR$/i, "Channel: Digital Payment Gateway");
}

export function localizeText(text: string, locale: UiLocale): string {
  if (!text) return text;
  const trimmed = text.trim();

  if (locale === "bn" && EXACT_BN[trimmed]) return EXACT_BN[trimmed];
  if (locale === "en" && EXACT_EN[trimmed]) return EXACT_EN[trimmed];

  // Split on middle-dot separators and collapse adjacent Bangla/English UI duplicate pairs
  const rawParts = text.split(" · ");
  if (rawParts.length === 1) {
    return locale === "bn" ? translateSegmentBn(trimmed) : polishEnSegment(trimmed);
  }

  const out: string[] = [];
  for (let i = 0; i < rawParts.length; i++) {
    const current = rawParts[i]!.trim();
    const next = rawParts[i + 1]?.trim();

    if (next) {
      const curBnOnly = HAS_BN.test(current) && !HAS_LATIN.test(current);
      const nextEnOnly = HAS_LATIN.test(next) && !HAS_BN.test(next);
      const curEnOnly = HAS_LATIN.test(current) && !HAS_BN.test(current);
      const nextBnOnly = HAS_BN.test(next) && !HAS_LATIN.test(next);

      if (curBnOnly && nextEnOnly && isKnownUiEnglish(next)) {
        out.push(locale === "bn" ? translateSegmentBn(current) : polishEnSegment(next));
        i++;
        continue;
      }
      if (curEnOnly && nextBnOnly && isKnownUiEnglish(current)) {
        out.push(locale === "bn" ? translateSegmentBn(next) : polishEnSegment(current));
        i++;
        continue;
      }
    }

    // Handle slash bilingual pairs like "সেন্সর / Sensor"
    if (current.includes(" / ")) {
      const [left, right] = current.split(" / ");
      if (left && right && HAS_BN.test(left) && HAS_LATIN.test(right) && isKnownUiEnglish(right)) {
        out.push(locale === "bn" ? translateSegmentBn(left.trim()) : polishEnSegment(right.trim()));
        continue;
      }
    }

    out.push(locale === "bn" ? translateSegmentBn(current) : polishEnSegment(current));
  }

  return out.filter(Boolean).join(" · ");
}

/**
 * Localizes a status enum/label cleanly for badges.
 */
export function localizeStatusLabel(
  englishLabel: string,
  locale: UiLocale,
): string {
  if (locale === "en") return englishLabel;
  const map: Record<string, string> = {
    "Awaiting Premium": "প্রিমিয়ামের অপেক্ষায়",
    "Active": "সক্রিয়",
    "Approved": "অনুমোদিত",
    "Accepted": "গৃহীত",
    "Completed": "সম্পন্ন",
    "Settled": "নিষ্পত্তি",
    "Disbursed": "বিতরণকৃত",
    "Paid": "পরিশোধিত",
    "Published": "প্রকাশিত",
    "Verified": "যাচাইকৃত",
    "Connected": "সংযুক্ত",
    "Resolved": "সমাধানকৃত",
    "Handed Off": "প্রেরিত",
    "Delivered": "ডেলিভার্ড",
    "Open": "খালি",
    "Booked": "বুক করা",
    "Requested": "অনুরোধকৃত",
    "In Progress": "চলমান",
    "Submitted": "জমা দেওয়া",
    "Pending": "অপেক্ষমাণ",
    "Queued": "সারিবদ্ধ",
    "Draft": "খসড়া",
    "Manual Review": "ম্যানুয়াল পর্যালোচনা",
    "Vet Review": "চিকিৎসক পর্যালোচনা",
    "Acknowledged": "স্বীকৃত",
    "Waiting": "অপেক্ষায়",
    "Warning": "সতর্কতা",
    "Suspected": "সন্দেহভাজন",
    "Confirmed": "নিশ্চিত",
    "Critical": "অত্যন্ত জরুরি",
    "Urgent": "জরুরি",
    "High": "উচ্চ",
    "Rejected": "প্রত্যাখ্যাত",
    "Cancelled": "বাতিল",
    "Suspended": "স্থগিত",
    "Revoked": "প্রত্যাহৃত",
    "Expired": "মেয়াদোত্তীর্ণ",
    "Unavailable": "অনুপলব্ধ",
    "Disconnected": "বিচ্ছিন্ন",
    "Deceased": "মৃত",
    "Failed": "ব্যর্থ",
    "Unpaired": "যুক্ত নয়",
    "Ready": "প্রস্তুত",
    "Unread": "অপঠিত",
  };
  return map[englishLabel] ?? englishLabel;
}
