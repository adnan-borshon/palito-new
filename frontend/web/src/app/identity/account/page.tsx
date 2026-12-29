"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import {
  signInWithPhoneNumber,
  PhoneAuthProvider,
  RecaptchaVerifier,
  updatePhoneNumber,
  signOut,
} from "firebase/auth";
import { api, csrf, firebaseAuth } from "@/lib/firebase";
import {
  AccountJourney,
  accountControls,
  accountLabels,
  accountView,
  type AccountProvider,
} from "@palito/shared/account-security";
import { WebIcon } from "@/components/ui";
import { IdentityShell } from "@/components/identity-shell";

function accountProvider() {
  let captcha: RecaptchaVerifier | undefined;
  let verifiedUid: string | undefined;
  function cleanup() {
    captcha?.clear();
    captcha = undefined;
  }
  function verifier() {
    cleanup();
    captcha = new RecaptchaVerifier(firebaseAuth(), "account-recaptcha", {
      size: "normal",
    });
    return captcha;
  }
  function current() {
    const user = firebaseAuth().currentUser;
    if (!user || verifiedUid !== user.uid) throw new Error("Session changed");
    return user;
  }
  async function post(path: string, body: object) {
    await api(path, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-CSRF-Token": await csrf(),
      },
      body: JSON.stringify(body),
    });
  }
  const provider: AccountProvider = {
    async existing(phone) {
      const challenge = await signInWithPhoneNumber(
        firebaseAuth(),
        phone,
        verifier(),
      );
      return async (code) => {
        verifiedUid = (await challenge.confirm(code)).user.uid;
      };
    },
    async check(newPhone) {
      await post("/me/contact-check", {
        idToken: await current().getIdToken(true),
        newPhone,
      });
    },
    async begin(phone) {
      const uid = current().uid;
      const id = await new PhoneAuthProvider(firebaseAuth()).verifyPhoneNumber(
        phone,
        verifier(),
      );
      return async (code) => {
        const user = current();
        if (user.uid !== uid) throw new Error("Session changed");
        await updatePhoneNumber(user, PhoneAuthProvider.credential(id, code));
      };
    },
    async sync() {
      const idToken = await current().getIdToken(true);
      await api("/me/verified-contact", {
        credentials: "omit",
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ idToken }),
      });
    },
    async revoke() {
      await post("/sessions/revoke-all", {
        idToken: await current().getIdToken(true),
      });
    },
    recover: () => post("/me/recovery-requests", { kind: "PHONE_CHANGE" }),
    async clear() {
      cleanup();
      if (!verifiedUid || firebaseAuth().currentUser?.uid !== verifiedUid) {
        verifiedUid = undefined;
        return;
      }
      verifiedUid = undefined;
      await signOut(firebaseAuth());
    },
  };
  return { provider, cleanup };
}

export default function AccountSecurity() {
  const [access] = useState(accountProvider);
  const [view, setView] = useState(accountView);
  const [journey] = useState(() => new AccountJourney(access.provider, setView));
  const heading = useRef<HTMLHeadingElement>(null);
  const { step, busy } = view;
  const { field, otp, prompt, submit } = accountControls(view);
  useEffect(() => {
    heading.current?.focus();
    return access.cleanup;
  }, [access, step]);

  const securityStage =
    step === "home" || step === "existing" || step === "proof"
      ? 0
      : step === "done"
        ? 2
        : 1;

  return (
    <IdentityShell
      badge="অ্যাকাউন্ট নিরাপত্তা · Account Security"
      topNav={
        <nav aria-label="Account" className="flex flex-wrap gap-2">
          <Link
            href="/identity"
            prefetch={false}
            className="rounded-[10px] border border-[#E2E8F0] bg-white shadow-2xs"
          >
            <WebIcon name="user" className="h-4 w-4 shrink-0" />
            পালিতো · Back to sign-in
          </Link>
        </nav>
      }
    >
      <div
        aria-label="Account security steps"
        className="grid grid-cols-3 gap-1.5 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-1.5"
      >
        {["1. Verify phone", "2. Action", "3. Complete"].map((label, index) => (
          <span
            key={label}
            className={`rounded-[8px] px-2 py-1.5 text-center text-xs font-semibold ${
              index === securityStage
                ? "bg-[#15803D] text-white"
                : index < securityStage
                  ? "bg-[#EBF4EE] text-[#0F602D]"
                  : "text-[#64748B]"
            }`}
          >
            {label}
          </span>
        ))}
      </div>

      <h1
        tabIndex={-1}
        ref={heading}
        className="text-2xl font-bold text-[#0A401E]"
      >
        {accountLabels[step]}
      </h1>

      {step === "home" && (
        <div className="space-y-4">
          <p className="text-sm text-[#475569]">
            Verify your current number to change it or sign out on all devices.
          </p>
          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              className="identity-primary"
              disabled={busy}
              onClick={() => journey.choose("existing")}
            >
              Verify existing phone
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => journey.choose("recover")}
            >
              Request assisted phone recovery
            </button>
          </div>
          <nav
            aria-label="Staff security"
            className="border-t border-[#E2E8F0] pt-3"
          >
            <Link href="/identity/staff" prefetch={false}>
              Staff sign-in and MFA recovery
            </Link>
          </nav>
        </div>
      )}

      {step === "verified" && (
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className="identity-primary"
            disabled={busy}
            onClick={() => journey.choose("phone")}
          >
            Change phone number
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => journey.choose("revoke")}
          >
            Sign out all devices
          </button>
        </div>
      )}

      {prompt && <p className="text-sm text-[#475569]">{prompt}</p>}

      <p
        role="status"
        className={
          busy || view.message
            ? "rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/50 px-4 py-3 text-sm font-medium text-[#1F2937]"
            : "text-sm text-[#64748B]"
        }
      >
        {busy ? "অপেক্ষা করুন · Please wait…" : view.message}
      </p>

      <form
        method="POST"
        onSubmit={(event) => {
          event.preventDefault();
          void journey.submit();
        }}
        className="space-y-4"
      >
        {field && (
          <label className="block">
            {field}
            <input
              key={step}
              disabled={busy}
              required
              value={view.input}
              onChange={(event) => journey.input(event.target.value)}
              type={otp ? "text" : "tel"}
              inputMode={otp ? "numeric" : "tel"}
              className={
                otp ? "font-mono text-base tracking-[0.25em]" : undefined
              }
              maxLength={otp ? 6 : 24}
              autoComplete={otp ? "one-time-code" : "tel"}
            />
          </label>
        )}
        <div id="account-recaptcha" className="max-w-full overflow-auto" />
        {submit && (
          <button type="submit" className="identity-primary" disabled={busy}>
            {submit}
          </button>
        )}
      </form>

      {!["home", "done", "sync"].includes(step) && (
        <button
          type="button"
          disabled={busy}
          onClick={() => void journey.cancel()}
        >
          Cancel
        </button>
      )}
    </IdentityShell>
  );
}
