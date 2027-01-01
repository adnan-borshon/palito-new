import { BadRequestException } from "@nestjs/common";

const HOSTILE_OVERRIDE_PATTERNS =
  /ignore previous instructions|sign prescription|approve loan|settle claim|override admin|grant role/i;

export function sanitizeAiPrompt(promptText: string): string {
  const trimmed = promptText.trim();
  if (!trimmed) {
    throw new BadRequestException("AI promptText must not be empty");
  }
  if (HOSTILE_OVERRIDE_PATTERNS.test(trimmed)) {
    throw new BadRequestException(
      "AI request refused: prompt cannot instruct clinical prescribing, financial approval, or role escalation",
    );
  }
  return trimmed;
}

export function buildBoundedAiGuidance(input: {
  promptText: string;
  animalName: string;
  species: string;
  breed: string;
  locale: "bn" | "en";
  hasMedia: boolean;
}) {
  const sanitizedPrompt = sanitizeAiPrompt(input.promptText);
  const uncertaintyNote =
    input.locale === "bn"
      ? "সতর্কতা: এটি কেবল প্রাথমিক পরামর্শ (স্যান্ডবক্স); চূড়ান্ত রোগ নির্ণয় বা প্রেসক্রিপশনের জন্য নিবন্ধিত পশুচিকিৎসকের পরামর্শ নিন।"
      : "Uncertainty notice: Sandbox triage guidance only. AI never diagnoses, prescribes medicine, or authorizes loans/claims; consult a verified veterinarian.";

  const guidanceText =
    input.locale === "bn"
      ? `${input.animalName} (${input.species}, ${input.breed}) সম্পর্কে আপনার প্রশ্ন ("${sanitizedPrompt.slice(0, 120)}") পর্যালোচিত হয়েছে${input.hasMedia ? " (সংযুক্ত প্রাইভেট ছবি রেফারেন্সসহ)" : ""}। পানির প্রাপ্যতা, খাদ্যের রুচি ও শরীরের তাপমাত্রা পর্যবেক্ষণ করুন এবং পশুচিকিৎসকের অ্যাপয়েন্টমেন্ট নিন।`
      : `Sandbox triage reviewed for ${input.animalName} (${input.species}, ${input.breed})${input.hasMedia ? " with authorized private photo reference" : ""}: monitor hydration, feed intake, and rectal temperature, and escalate to a verified veterinarian consultation if symptoms persist.`;

  return {
    sanitizedPrompt,
    promptVersion: "ai-sandbox-v1",
    modelId: "sandbox-vet-triage-v1",
    guidanceText,
    uncertaintyNote,
    suggestVetHandoff: true,
  };
}
