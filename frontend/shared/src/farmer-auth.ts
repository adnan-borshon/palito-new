import { isBangladeshPhone, normalizePhone } from "./validation.ts";

export const CODE_RESEND_WAIT_MS = 60_000;

export function asciiDigits(value: string) {
  return value.replace(/[০-৯]/g, digit => String("০১২৩৪৫৬৭৮৯".indexOf(digit)));
}

export function farmerPhone(value: string) {
  const phone = asciiDigits(value);
  return isBangladeshPhone(phone) ? normalizePhone(phone) : null;
}

export const invalidFarmerPhone = "সঠিক মোবাইল নম্বর দিন · Enter a Bangladesh mobile number starting with 01 or +8801.";
export const invalidFarmerCode = "ছয় সংখ্যার কোড দিন · Enter the six-digit verification code.";

export function phoneVerificationMessage(error: unknown): string | undefined {
  if (!error || typeof error !== "object" || !("code" in error)) return;
  switch (error.code) {
    case "auth/invalid-verification-code":
      return "কোডটি মেলেনি · Check the SMS and enter the code again.";
    case "auth/code-expired":
    case "auth/session-expired":
      return "কোডের মেয়াদ শেষ · Request a new verification code.";
    case "auth/too-many-requests":
    case "auth/quota-exceeded":
      return "এখন কোড পাঠানো যাচ্ছে না · Please wait before requesting another code.";
    case "auth/network-request-failed":
      return "ইন্টারনেট সংযোগ পরীক্ষা করুন · Check your internet connection and try again.";
  }
}
