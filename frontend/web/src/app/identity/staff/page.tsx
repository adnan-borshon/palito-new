"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api, csrf, firebaseAuth } from "@/lib/firebase";

import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, reload, multiFactor, getMultiFactorResolver, PhoneAuthProvider,
  PhoneMultiFactorGenerator, signOut, RecaptchaVerifier,
} from "firebase/auth";
import {
  StaffJourney, initialStaffView, staffFields, staffLayout, staffSteps, type StaffProvider,
} from "@palito/shared/staff-access";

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
      active = new RecaptchaVerifier(firebaseAuth(), "staff-recaptcha", { size: "normal" });
      return active;
    },
  };
}

function staffProvider(opened: () => void, verifier: () => RecaptchaVerifier): StaffProvider {
  const auth = firebaseAuth;
  function current() {
    const user = auth().currentUser;
    if (!user) throw new Error("Sign in");
    return user;
  }
  const post = async (path: string, payload: object, protect = false) => {
    return api(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(protect ? { "X-CSRF-Token": await csrf() } : {}) },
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
        if ((error as { code?: string }).code !== "auth/multi-factor-auth-required") throw error;
        const resolver = getMultiFactorResolver(client, error as Parameters<typeof getMultiFactorResolver>[1]);
        const hint = resolver.hints.find(factor => factor.factorId === "phone");
        if (!hint) throw new Error("No SMS factor");
        const id = await new PhoneAuthProvider(client).verifyPhoneNumber({
          multiFactorHint: hint, session: resolver.session,
        }, verifier());
        return async code => {
          const credential = PhoneAuthProvider.credential(id, code);
          await resolver.resolveSignIn(PhoneMultiFactorGenerator.assertion(credential));
        };
      }
    },
    async create(email, password) {
      const result = await createUserWithEmailAndPassword(auth(), email, password);
      await sendEmailVerification(result.user);
    },
    reset: email => sendPasswordResetEmail(auth(), email),
    async lost(email) {
      await post("/recovery-requests", { email });
    },
    async enroll(phoneNumber) {
      const user = current();
      await reload(user);
      if (!user.emailVerified) return null;
      const factor = multiFactor(user);
      const id = await new PhoneAuthProvider(auth()).verifyPhoneNumber({
        phoneNumber, session: await factor.getSession(),
      }, verifier());
      return async code => {
        if (current().uid !== user.uid) throw new Error("Session changed");
        await factor.enroll(PhoneMultiFactorGenerator.assertion(PhoneAuthProvider.credential(id, code)), "Palito staff");
      };
    },
    async accept(invitation) {
      await post("/staff/invitations/accept", { ...invitation, idToken: await current().getIdToken(true) });
    },
    async open() {
      const profile = await post("/sessions", { idToken: await current().getIdToken(true) }, true);
      if (!profile.memberships?.length) return false;
      await signOut(auth());
      opened();
      return true;
    },
    async revoke() {
      await post("/sessions/revoke-all", { idToken: await current().getIdToken(true) }, true);
    },
    clear: () => signOut(auth()),
  };
}

export default function StaffIdentity() {
  const router = useRouter();
  const [captcha] = useState(createCaptcha);
  const heading = useRef<HTMLHeadingElement>(null);
  const [view, setView] = useState(initialStaffView);
  const [journey] = useState(() => new StaffJourney(
    staffProvider(() => router.replace("/identity"), captcha.start), setView,
  ));
  const { step, busy, form, message } = view;
  const { fields, primary, choices, help } = staffLayout[step];
  useEffect(() => {
    heading.current?.focus();
    return captcha.clear;
  }, [captcha, step]);
  const credential = step === "login" || step === "create";
  return (
    <main className="identity-controls mx-auto max-w-lg space-y-5 p-4 sm:p-8">
      <nav aria-label="Account"><Link href="/identity">পালিতো · Back to account</Link></nav>
      <h1 ref={heading} tabIndex={-1} className="text-2xl font-bold">{staffSteps[step]}</h1>
      {!credential && step !== "recover" && <p className="break-words font-semibold">{form.email}</p>}
      <p>{help}</p>
      <p role="status" aria-live="polite">{busy ? "অপেক্ষা করুন · Please wait…" : message}</p>
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void journey.run(primary.action); }}>
        {fields.map(key => (
          <label key={key} className="block">
            {staffFields[key]}
            <input
              name={key}
              type={key === "email" ? "email" : key === "phone" ? "tel" :
                key === "password" || key === "invitationToken" ? "password" : "text"}
              inputMode={key === "code" ? "numeric" : undefined}
              autoComplete={key === "email" ? "username" : key === "code" ? "one-time-code" :
                key === "password" ? step === "create" ? "new-password" : "current-password" : "off"}
              maxLength={key === "displayName" ? 120 : key === "registrationNumber" ? 80 : key === "code" ? 6 : undefined}
              required={key !== "registrationNumber"}
              value={form[key]}
              disabled={busy}
              onChange={event => journey.input(key, event.target.value)}
            />
          </label>
        ))}
        <div id="staff-recaptcha" className="max-w-full overflow-auto" />
        <button type="submit" className="identity-primary" disabled={busy}>{primary.label}</button>
      </form>
      <div className="flex flex-wrap gap-3">
        {choices.map(choice => (
          <button key={choice.label} type="button" disabled={busy}
            onClick={() => "next" in choice ? journey.navigate(choice.next) : void journey.run(choice.action)}>
            {choice.label}
          </button>
        ))}
      </div>
    </main>
  );
}
