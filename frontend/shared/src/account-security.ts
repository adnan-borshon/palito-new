import { asciiDigits, farmerPhone, invalidFarmerCode, invalidFarmerPhone, phoneVerificationMessage } from "./farmer-auth.ts";

type Step = "home" | "existing" | "proof" | "verified" | "phone" | "confirm" | "sync" | "revoke" | "recover" | "done";
type Verify = (code: string) => Promise<void>;
export type AccountProvider = {
  existing?: (phone: string) => Promise<Verify>;
  check(newPhone?: string): Promise<void>;
  begin(phone: string): Promise<Verify>;
  sync(): Promise<void>;
  revoke(): Promise<void>;
  recover(): Promise<void>;
  clear(): Promise<void>;
};
export const accountLabels: Record<Step, string> = {
  home: "Account security · অ্যাকাউন্ট নিরাপত্তা",
  existing: "Verify the current number",
  proof: "Verify your current phone",
  verified: "Identity verified",
  phone: "Change phone number",
  confirm: "Verify your new phone",
  sync: "Finish updating your account",
  revoke: "Sign out on all devices?",
  recover: "Request assisted phone recovery",
  done: "Sign in again",
};

export function getAccountLabels(locale?: "bn" | "en"): Record<Step, string> {
  if (locale === "en") {
    return {
      ...accountLabels,
      home: "Account security",
    };
  }
  return {
    home: "অ্যাকাউন্ট নিরাপত্তা",
    existing: "বর্তমান নম্বর যাচাই করুন",
    proof: "বর্তমান ফোনে প্রাপ্ত কোড দিন",
    verified: "পরিচয় যাচাই সম্পন্ন",
    phone: "ফোন নম্বর পরিবর্তন করুন",
    confirm: "নতুন ফোন নম্বর যাচাই করুন",
    sync: "অ্যাকাউন্ট হালনাগাদ সম্পন্ন করুন",
    revoke: "সব ডিভাইস থেকে সাইন আউট করবেন?",
    recover: "ফোন পুনরুদ্ধারের সহায়তা অনুরোধ",
    done: "পুনরায় সাইন ইন করুন",
  };
}

export function accountView() {
  return { step: "home" as Step, busy: false, input: "", target: "", message: "" };
}

type AccountView = ReturnType<typeof accountView>;
export function accountControls({ step, target }: AccountView, locale?: "bn" | "en") {
  const bn = locale === "bn";
  const otp = step === "proof" || step === "confirm";
  const field = otp
    ? bn
      ? "এসএমএস কোড"
      : "SMS code"
    : step === "existing"
      ? bn
        ? "বর্তমান ফোন নম্বর"
        : "Existing phone"
      : step === "phone"
        ? bn
          ? "নতুন ফোন নম্বর"
          : "New phone"
        : undefined;
  const prompt =
    step === "confirm"
      ? bn
        ? `${target} নম্বরে পাঠানো কোডটি লিখুন। নিশ্চিত করলে আপনার ফোন নম্বর পরিবর্তিত হবে এবং সব ডিভাইস থেকে সাইন আউট হয়ে যাবে।`
        : `Enter the code sent to ${target}. Confirming replaces your phone number and signs out all devices.`
      : step === "proof"
        ? bn
          ? `${target} নম্বরে পাঠানো যাচাইকরণ কোডটি লিখুন।`
          : `Enter the verification code sent to ${target}.`
        : step === "revoke"
          ? bn
            ? "এটি এই ডিভাইসসহ আপনার সব সেশন বন্ধ করে দেবে।"
            : "This ends all your sessions, including this one."
          : step === "recover"
            ? bn
              ? "আপনার পরিচয় যাচাইয়ের জন্য সহায়তা টিমকে অনুরোধ পাঠান। এতে তাৎক্ষণিকভাবে আপনার ফোন নম্বর পরিবর্তিত হবে না।"
              : "Ask support to review your identity. This does not replace your phone number."
            : field
              ? bn
                ? "আপনার বাংলাদেশি মোবাইল নম্বর লিখুন। এগিয়ে গেলে যাচাইকরণ এসএমএস গ্রহণে সম্মতি দেওয়া হবে।"
                : "Enter your Bangladesh mobile number. Continuing gives consent to receive a verification SMS."
              : "";
  const submit =
    step === "sync"
      ? bn
        ? "পুনরায় অ্যাকাউন্ট হালনাগাদ চেষ্টা করুন"
        : "Retry account update"
      : step === "revoke"
        ? bn
          ? "সব ডিভাইস থেকে সাইন আউট নিশ্চিত করুন"
          : "Confirm sign out on all devices"
        : step === "recover"
          ? bn
            ? "পুনরুদ্ধার অনুরোধ পাঠান"
            : "Send recovery request"
          : step === "confirm"
            ? bn
              ? "ফোন পরিবর্তন ও সেশন বাতিল নিশ্চিত করুন"
              : "Confirm phone change and revoke sessions"
            : step === "proof"
              ? bn
                ? "বর্তমান পরিচয় নিশ্চিত করুন"
                : "Confirm existing identity"
              : field
                ? bn
                  ? "যাচাইকরণ কোড পাঠান"
                  : "Send verification code"
                : undefined;
  return { field, otp, prompt, submit };
}

export class AccountJourney {
  private view = accountView();
  private verify?: Verify;
  private ownerVerified = false;
  private readonly provider: AccountProvider;
  private readonly update: (view: AccountView) => void;
  constructor(provider: AccountProvider, update: (view: AccountView) => void) {
    this.provider = provider;
    this.update = update;
  }

  private emit(patch: Partial<AccountView>) {
    this.view = { ...this.view, ...patch };
    this.update(this.view);
  }

  input(value: string) {
    if (!this.view.busy) this.emit({ input: value, message: "" });
  }

  choose(step: "existing" | "phone" | "recover" | "revoke") {
    if (this.view.busy || !["home", "verified"].includes(this.view.step)) return;
    if (this.provider.existing && !this.ownerVerified && (step === "phone" || step === "revoke")) return;
    this.emit({ ...accountView(), step });
  }

  async cancel() {
    if (this.view.busy || this.view.step === "sync") return;
    this.verify = undefined;
    this.ownerVerified = false;
    this.emit({ ...accountView(), busy: true });
    try {
      if (this.provider.existing) await this.provider.clear();
    } catch {
      this.emit({ message: "Verification cancelled. Close this page to clear the local sign-in." });
    } finally {
      this.emit({ busy: false });
    }
  }

  async submit() {
    if (this.view.busy) return;
    const { step, input, target } = this.view;
    const provider = this.provider;
    this.emit({ busy: true, message: "" });
    try {
      if (step === "existing" || step === "phone") {
        const phone = farmerPhone(input);
        if (!phone) return this.emit({ message: invalidFarmerPhone });
        if (step === "existing") {
          if (!provider.existing) return;
          this.verify = await provider.existing(phone);
        } else {
          await provider.check(phone);
          this.verify = await provider.begin(phone);
        }
        this.emit({ step: step === "existing" ? "proof" : "confirm", target: phone, input: "" });
      } else if (step === "proof" || step === "confirm") {
        const code = asciiDigits(input.trim());
        if (!this.verify || !/^\d{6}$/.test(code)) return this.emit({ message: invalidFarmerCode });
        if (step === "confirm") await provider.check(target);
        await this.verify(code);
        this.verify = undefined;
        if (step === "proof") {
          this.emit({ input: "", target: "", step: "existing" });
          await provider.check();
          this.ownerVerified = true;
          this.emit({ step: "verified" });
        } else {
          this.emit({ step: "sync", input: "", target: "" });
          await this.finish();
        }
      } else if (step === "sync") {
        await this.finish();
      } else if (step === "revoke") {
        await provider.revoke();
        await this.signedOut("All sessions revoked.");
      } else if (step === "recover") {
        await provider.recover();
        this.emit({ ...accountView(), message: "Support review requested. Your number is unchanged." });
      }
    } catch (error) {
      const status = (error as { status?: number })?.status;
      this.emit({
        message: this.view.step === "sync"
          ? "The phone provider accepted the change. Palito has not confirmed it yet. Retry here or sign in with the new number and contact support."
          : phoneVerificationMessage(error) ?? (status === 409 ? "That number is unavailable. Check it or use account recovery."
            : "Check the number and sign in again with the account you want to update."),
        ...(step === "proof" || step === "confirm" ? { input: "" } : {}),
      });
    } finally {
      this.emit({ busy: false });
    }
  }

  private async finish() {
    await this.provider.sync();
    await this.signedOut("Contact updated. All devices must sign in again.");
  }

  private async signedOut(message: string) {
    this.ownerVerified = false;
    this.verify = undefined;
    try {
      await this.provider.clear();
    } catch {
      message += " Local sign-out failed. Close the app or browser and sign in again.";
    }
    this.emit({ ...accountView(), step: "done", message });
  }
}
