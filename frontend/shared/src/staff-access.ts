import { asciiDigits, farmerPhone, invalidFarmerCode, invalidFarmerPhone, phoneVerificationMessage } from "./farmer-auth.ts";

export type StaffStep = "login" | "create" | "recover" | "enroll" | "code" | "verified" | "invitation" | "revoke";
export type StaffForm = {
  email: string; password: string; phone: string; code: string;
  displayName: string; invitationToken: string; registrationNumber: string;
};

export const staffFields: Record<keyof StaffForm, string> = {
  email: "Email", password: "Password", phone: "MFA phone (+880)", code: "SMS code",
  displayName: "Name", invitationToken: "Invitation token", registrationNumber: "Vet registration (vets only)",
};
export const staffSteps: Record<StaffStep, string> = {
  login: "Staff sign-in · কর্মীদের সাইন ইন",
  create: "Create an invited staff account",
  recover: "Recover staff access",
  enroll: "Verify your email and add a phone",
  code: "Verify your phone · কোড যাচাই",
  verified: "Staff access · কর্মীদের প্রবেশ",
  invitation: "Accept your staff invitation",
  revoke: "Sign out on all devices?",
};
export type StaffAction = "login" | "create" | "reset" | "lost" | "enroll" | "verify" | "accept" | "open" | "revoke" | "clear";
type Choice = { label: string; action: StaffAction } | { label: string; next: StaffStep };
export const staffLayout: Record<StaffStep, {
  fields: (keyof StaffForm)[]; help: string; primary: { label: string; action: StaffAction }; choices: Choice[];
}> = {
  login: {
    fields: ["email", "password"], help: "Use your invited email. You’ll need your phone for verification.",
    primary: { label: "Sign in", action: "login" },
    choices: [{ label: "I have a new invitation", next: "create" }, { label: "Get help signing in", next: "recover" }],
  },
  create: {
    fields: ["email", "password"], help: "Use the email on the invitation. Keep the invitation token for the final step after phone verification.",
    primary: { label: "Create invited staff identity", action: "create" },
    choices: [{ label: "Already registered? Sign in", next: "login" }],
  },
  recover: {
    fields: ["email"], help: "Reset your password by email. If you lost your phone, request an administrator review.",
    primary: { label: "Reset password", action: "reset" },
    choices: [{ label: "Lost MFA factor", action: "lost" }, { label: "Back to sign-in", next: "login" }],
  },
  enroll: {
    fields: ["phone"], help: "Use a Bangladesh number you control. Continuing gives consent to receive a verification SMS.",
    primary: { label: "Enroll SMS MFA", action: "enroll" },
    choices: [{ label: "Restart sign-in", action: "clear" }],
  },
  code: {
    fields: ["code"], help: "Enter the six digits from your SMS. Bangla digits are accepted.",
    primary: { label: "Verify MFA code", action: "verify" },
    choices: [{ label: "Restart sign-in", action: "clear" }],
  },
  verified: {
    fields: [], help: "MFA verified. Returning staff can open their workspace directly; first-time invitees should enter their invitation details first.",
    primary: { label: "Open staff session", action: "open" },
    choices: [{ label: "Enter invitation details", next: "invitation" },
      { label: "Sign out all devices after MFA", next: "revoke" }, { label: "Clear sign-in", action: "clear" }],
  },
  invitation: {
    fields: ["displayName", "invitationToken", "registrationNumber"],
    help: "Use the token your administrator sent you. Veterinarians also need their registration number.",
    primary: { label: "Accept invitation", action: "accept" },
    choices: [{ label: "Back to staff access", next: "verified" }],
  },
  revoke: {
    fields: [], help: "This ends your sessions on every phone and browser. You will need to sign in again.",
    primary: { label: "Confirm sign out on all devices", action: "revoke" },
    choices: [{ label: "Cancel", next: "verified" }],
  },
};
export type StaffChallenge = (code: string) => Promise<void>;
export type StaffProvider = {
  login(email: string, password: string): Promise<StaffChallenge | null>;
  create(email: string, password: string): Promise<void>;
  reset(email: string): Promise<void>;
  lost(email: string): Promise<void>;
  enroll(phone: string): Promise<StaffChallenge | null>;
  accept(input: { invitationToken: string; displayName: string; registrationNumber?: string }): Promise<void>;
  open(): Promise<boolean>;
  revoke(): Promise<void>;
  clear(): Promise<void>;
};

const empty = (): StaffForm => ({
  email: "", password: "", phone: "", code: "", displayName: "", invitationToken: "", registrationNumber: "",
});
export function initialStaffView() {
  return { step: "login" as StaffStep, form: empty(), busy: false, message: "" };
}
type StaffView = ReturnType<typeof initialStaffView>;
const allowed: Record<StaffAction, StaffStep[]> = {
  login: ["login"], create: ["create"], reset: ["recover"], lost: ["recover"],
  enroll: ["enroll"], verify: ["code"], accept: ["invitation"], open: ["verified"], revoke: ["revoke"],
  clear: ["login", "recover", "create", "enroll", "code", "verified", "invitation", "revoke"],
};

/** Only Firebase can issue or complete a challenge. The callback stays in memory. */
export class StaffJourney {
  private view = initialStaffView();
  private challenge?: StaffChallenge;
  private enrolling = false;
  private readonly provider: StaffProvider;
  private readonly changed: (view: StaffView) => void;

  constructor(provider: StaffProvider, changed: (view: StaffView) => void) {
    this.provider = provider;
    this.changed = changed;
  }

  private emit(patch: Partial<StaffView>) {
    this.view = { ...this.view, ...patch };
    this.changed(this.view);
  }

  input(key: keyof StaffForm, value: string) {
    if (this.view.busy) return;
    this.emit({ form: { ...this.view.form, [key]: value }, message: "" });
  }

  navigate(step: StaffStep) {
    if (this.view.busy) return;
    const current = this.view.step;
    const publicSteps = ["login", "create", "recover"];
    if ((publicSteps.includes(step) && publicSteps.includes(current)) ||
        (current === "verified" && (step === "invitation" || step === "revoke")) ||
        (step === "verified" && (current === "invitation" || current === "revoke"))) {
      this.emit({ step, form: { ...empty(), email: this.view.form.email }, message: "" });
    }
  }

  async run(action: StaffAction) {
    if (this.view.busy || !allowed[action].includes(this.view.step)) return;
    const form = this.view.form;
    const email = form.email.trim();
    const provider = this.provider;
    this.emit({ busy: true, message: "" });
    try {
      if (["create", "login", "lost", "reset"].includes(action) && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
        return this.emit({ message: "Enter your staff email address." });
      if ((action === "login" || action === "create") && !form.password)
        return this.emit({ message: "Enter your password." });
      switch (action) {
        case "login": {
          this.challenge = undefined;
          this.enrolling = false;
          this.challenge = await provider.login(email, form.password) ?? undefined;
          this.emit({ step: this.challenge ? "code" : "enroll", form: { ...empty(), email },
            message: this.challenge ? "Enter your MFA SMS code." : "Verify your email before enrolling in SMS verification." });
          break;
        }
        case "create":
          await provider.create(email, form.password);
          this.emit({ step: "enroll", form: { ...empty(), email }, message: "Check your email and open the verification link. Then return here to add your phone." });
          break;
        case "enroll": {
          const phone = farmerPhone(form.phone);
          if (!phone) return this.emit({ message: invalidFarmerPhone });
          this.challenge = await provider.enroll(phone) ?? undefined;
          if (!this.challenge) return this.emit({ message: "Open the verification link in your email before requesting an SMS." });
          this.enrolling = true;
          this.emit({ step: "code", message: `Enter the enrollment code sent to ${phone}.` });
          break;
        }
        case "verify": {
          const code = asciiDigits(form.code.trim());
          if (!this.challenge || !/^\d{6}$/.test(code)) return this.emit({ message: invalidFarmerCode });
          await this.challenge(code);
          this.challenge = undefined;
          if (this.enrolling) {
            await provider.clear();
            this.emit({ step: "login", form: { ...empty(), email }, message: "MFA enrolled. Sign in again with password and SMS." });
          } else {
            this.emit({ step: "verified", form: { ...empty(), email }, message: "MFA verified. Accept your invitation or open your staff session." });
          }
          break;
        }
        case "accept": {
          const invitationToken = form.invitationToken.trim();
          const displayName = form.displayName.trim();
          const registrationNumber = form.registrationNumber.trim();
          if (!displayName || !/^[a-f0-9]{64}$/.test(invitationToken))
            return this.emit({ message: "Enter your name and the complete invitation token from your administrator." });
          await provider.accept({ invitationToken, displayName, ...(registrationNumber ? { registrationNumber } : {}) });
          this.emit({ step: "verified", form: { ...empty(), email }, message: "Invitation accepted. Open your staff session." });
          break;
        }
        case "open":
          if (!await provider.open()) this.emit({ message: "Accept your invitation or check staff approval before continuing." });
          break;
        case "reset":
          await provider.reset(email);
          this.emit({ message: "If eligible, a password reset email will arrive." });
          break;
        case "lost":
          await provider.lost(email);
          this.emit({ message: "Recovery request received. An administrator must verify your identity. MFA stays enabled." });
          break;
        case "revoke":
        case "clear":
          if (action === "revoke") await provider.revoke();
          this.challenge = undefined;
          this.enrolling = false;
          await provider.clear();
          this.emit({ step: "login", form: empty(), message: action === "revoke" ? "All sessions revoked." : "Sign-in cleared." });
          break;
      }
    } catch (error) {
      const fallback = action === "login" ? "Check your email and password and try signing in again."
        : action === "create" ? "Check your password requirements. If you already have an account, sign in."
        : action === "accept" ? "Check your invitation, invited email and registration number. Ask your administrator if it has expired."
        : "This step could not be completed. Try again or restart sign-in.";
      this.emit({ message: phoneVerificationMessage(error) ?? fallback });
    } finally {
      this.emit({ busy: false, form: { ...this.view.form, password: "", code: "" } });
    }
  }
}
