"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, csrf, firebaseAuth } from "@/lib/firebase";
import {
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  reload,
  multiFactor,
  getMultiFactorResolver,
  PhoneAuthProvider,
  PhoneMultiFactorGenerator,
  signOut,
  RecaptchaVerifier,
} from "firebase/auth";
import {
  StaffJourney,
  initialStaffView,
  staffFields,
  staffLayout,
  staffSteps,
  type StaffProvider,
} from "@palito/shared/staff-access";
import { resolveDefaultWorkspaceHref } from "@palito/shared/workspace-navigation";
import type { Profile } from "@palito/shared/profile";
import { WebIcon } from "@/components/ui";
import { IdentityShell } from "@/components/identity-shell";
import { useWorkspaceSession } from "@/features/workspace-session";

function createCaptcha() {
  let active: RecaptchaVerifier | undefined;
  function clear() {
    active?.clear();
    active = undefined;
  }
  return {
    clear,
    start() {
      clear();
      active = new RecaptchaVerifier(firebaseAuth(), "staff-recaptcha", {
        size: "normal",
      });
      return active;
    },
  };
}

function staffProvider(
  opened: (profile: Profile) => void,
  verifier: () => RecaptchaVerifier,
): StaffProvider {
  const auth = firebaseAuth;
  function current() {
    const user = auth().currentUser;
    if (!user) throw new Error("Sign in");
    return user;
  }
  const post = async (path: string, payload: object, protect = false) => {
    return api(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(protect ? { "X-CSRF-Token": await csrf() } : {}),
      },
      body: JSON.stringify(payload),
    });
  };
  return {
    async login(email, password) {
      const client = auth();
      try {
        await signInWithEmailAndPassword(client, email, password);
        return null;
      } catch (error) {
        if (
          (error as { code?: string }).code !== "auth/multi-factor-auth-required"
        )
          throw error;
        const resolver = getMultiFactorResolver(
          client,
          error as Parameters<typeof getMultiFactorResolver>[1],
        );
        const hint = resolver.hints.find((factor) => factor.factorId === "phone");
        if (!hint) throw new Error("No SMS factor");
        const id = await new PhoneAuthProvider(client).verifyPhoneNumber(
          {
            multiFactorHint: hint,
            session: resolver.session,
          },
          verifier(),
        );
        return async (code) => {
          const credential = PhoneAuthProvider.credential(id, code);
          await resolver.resolveSignIn(
            PhoneMultiFactorGenerator.assertion(credential),
          );
        };
      }
    },
    async create(email, password) {
      const result = await createUserWithEmailAndPassword(
        auth(),
        email,
        password,
      );
      await sendEmailVerification(result.user);
    },
    reset: (email) => sendPasswordResetEmail(auth(), email),
    async lost(email) {
      await post("/recovery-requests", { email });
    },
    async enroll(phoneNumber) {
      const user = current();
      await reload(user);
      if (!user.emailVerified) return null;
      const factor = multiFactor(user);
      const id = await new PhoneAuthProvider(auth()).verifyPhoneNumber(
        {
          phoneNumber,
          session: await factor.getSession(),
        },
        verifier(),
      );
      return async (code) => {
        if (current().uid !== user.uid) throw new Error("Session changed");
        await factor.enroll(
          PhoneMultiFactorGenerator.assertion(
            PhoneAuthProvider.credential(id, code),
          ),
          "Palito staff",
        );
      };
    },
    async accept(invitation) {
      await post("/staff/invitations/accept", {
        ...invitation,
        idToken: await current().getIdToken(true),
      });
    },
    async open() {
      const profile = (await post(
        "/sessions",
        { idToken: await current().getIdToken(true) },
        true,
      )) as Profile;
      if (!profile.memberships?.length) return false;
      const fullProfile = (await api("/me").catch(() => profile)) as Profile;
      await signOut(auth());
      opened(fullProfile);
      return true;
    },
    async revoke() {
      await post(
        "/sessions/revoke-all",
        { idToken: await current().getIdToken(true) },
        true,
      );
    },
    clear: () => signOut(auth()),
  };
}

export default function StaffIdentity() {
  const router = useRouter();
  const session = useWorkspaceSession();
  const [captcha] = useState(createCaptcha);
  const heading = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState(initialStaffView);
  const [journey] = useState(
    () =>
      new StaffJourney(
        staffProvider((me) => {
          session.setProfile(me);
          router.replace(resolveDefaultWorkspaceHref(me));
        }, captcha.start),
        setView,
      ),
  );
  const { step, busy, form, message } = view;
  const { fields, primary, choices, help } = staffLayout[step];
  useEffect(() => {
    heading.current?.focus();
    return captcha.clear;
  }, [captcha, step]);
  const credential = step === "login" || step === "create";
  const stageIndex =
    step === "login" || step === "create" || step === "recover"
      ? 0
      : step === "enroll"
        ? 1
        : step === "code"
          ? 2
          : 3;

  return (
    <IdentityShell
      badge="Staff MFA · Verified Organization Access"
      topNav={
        <nav aria-label="Account" className="flex flex-wrap gap-2">
          <Link
            href="/identity"
            prefetch={false}
            className="rounded-[10px] border border-[#E2E8F0] bg-white shadow-2xs"
          >
            <WebIcon name="user" className="h-4 w-4 shrink-0" />
            পালিতো · Back to account
          </Link>
        </nav>
      }
    >
      <div
        aria-label="Staff verification progress"
        className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-1.5"
      >
        {[
          "1. Credentials",
          "2. Email",
          "3. SMS MFA",
          "4. Workspace",
        ].map((label, index) => (
          <span
            key={label}
            className={`rounded-[8px] px-2.5 py-1.5 text-center text-xs font-semibold ${
              index === stageIndex
                ? "bg-[#15803D] text-white"
                : index < stageIndex
                  ? "bg-[#EBF4EE] text-[#0F602D]"
                  : "text-[#64748B]"
            }`}
          >
            {label}
          </span>
        ))}
      </div>

      <div className="space-y-1.5">
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-2xl font-bold text-[#0A401E]"
        >
          {staffSteps[step]}
        </h1>
        {!credential && step !== "recover" && (
          <p className="break-words text-sm font-semibold text-[#0F602D]">
            {form.email}
          </p>
        )}
        <p className="text-sm text-[#475569]">{help}</p>
      </div>

      {(busy || message) && (
        <p
          role="status"
          aria-live="polite"
          className="rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/50 px-4 py-3 text-sm font-medium text-[#1F2937]"
        >
          {busy ? "অপেক্ষা করুন · Please wait…" : message}
        </p>
      )}

      <form
        method="POST"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void journey.run(primary.action);
        }}
      >
        {fields.map((key) => (
          <label key={key} className="block">
            {staffFields[key]}
            <input
              name={key}
              type={
                key === "email"
                  ? "email"
                  : key === "phone"
                    ? "tel"
                    : key === "password" || key === "invitationToken"
                      ? "password"
                      : "text"
              }
              inputMode={key === "code" ? "numeric" : undefined}
              className={
                key === "code" ? "font-mono text-base tracking-[0.25em]" : undefined
              }
              autoComplete={
                key === "email"
                  ? "username"
                  : key === "code"
                    ? "one-time-code"
                    : key === "password"
                      ? step === "create"
                        ? "new-password"
                        : "current-password"
                      : "off"
              }
              maxLength={
                key === "displayName"
                  ? 120
                  : key === "registrationNumber"
                    ? 80
                    : key === "code"
                      ? 6
                      : undefined
              }
              required={key !== "registrationNumber"}
              value={form[key]}
              disabled={busy}
              onChange={(event) => journey.input(key, event.target.value)}
            />
          </label>
        ))}
        <div id="staff-recaptcha" className="max-w-full overflow-auto" />
        <button type="submit" className="identity-primary" disabled={busy}>
          {primary.label}
        </button>
      </form>

      {choices.length > 0 && (
        <div className="flex flex-wrap gap-2.5 border-t border-[#E2E8F0] pt-4">
          {choices.map((choice) => (
            <button
              key={choice.label}
              type="button"
              disabled={busy}
              onClick={() =>
                "next" in choice
                  ? journey.navigate(choice.next)
                  : void journey.run(choice.action)
              }
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}
    </IdentityShell>
  );
}
