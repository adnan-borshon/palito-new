'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
} from 'firebase/auth';
import { api, csrf, firebaseAuth, IdentityRequestError } from '@/lib/firebase';
import {
  asciiDigits,
  CODE_RESEND_WAIT_MS,
  farmerPhone,
  invalidFarmerCode,
  invalidFarmerPhone,
  phoneVerificationMessage,
} from '@palito/shared/farmer-auth';
import { resolveDefaultWorkspaceHref } from '@palito/shared/workspace-navigation';
import { localizeText, t } from '@palito/shared/i18n';
import type { Profile } from '@palito/shared/profile';
import { WebIcon } from '@/components/ui';
import { IdentityShell } from '@/components/identity-shell';
import { useWorkspaceSession } from '@/features/workspace-session';

export default function IdentityPage() {
  const router = useRouter();
  const session = useWorkspaceSession();
  const locale = session.locale;

  const [authChannel, setAuthChannel] = useState<'phone' | 'email'>('phone');
  const [authMethods, setAuthMethods] = useState<{
    phoneOtp: boolean;
    emailOtp: boolean;
    emailOtpConsoleDev?: boolean;
  }>({ phoneOtp: true, emailOtp: false });
  const [email, setEmail] = useState('');
  const [emailChallengeId, setEmailChallengeId] = useState('');
  const [emailNeedsName, setEmailNeedsName] = useState(false);

  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [activationCode, setActivationCode] = useState('');
  const [showActivationCode, setShowActivationCode] = useState(false);
  const canActivate = /^[a-f0-9]{64}$/.test(activationCode.trim().toLowerCase());
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [restore, setRestore] = useState(0);
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const captcha = useRef<RecaptchaVerifier | null>(null);
  const inFlight = useRef(false);
  const [sentPhone, setSentPhone] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const verificationInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void fetch('/api/v1/auth/methods', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setAuthMethods({
          phoneOtp: data.phoneOtp !== false,
          emailOtp: data.emailOtp === true,
          emailOtpConsoleDev: data.emailOtpConsoleDev === true,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if ((sentPhone || emailChallengeId) && !busy) verificationInput.current?.focus();
  }, [sentPhone, emailChallengeId, busy]);

  useEffect(() => {
    if (!resendAt) return;
    const timer = setTimeout(
      () => setResendAt(0),
      Math.max(0, resendAt - Date.now()),
    );
    return () => clearTimeout(timer);
  }, [resendAt]);

  useEffect(() => {
    let active = true;
    void api('/me')
      .then((value: Profile) => {
        if (!active) return;
        session.setProfile(value);
        router.replace(resolveDefaultWorkspaceHref(value));
      })
      .catch((error) => {
        if (!active) return;
        if (!(error instanceof IdentityRequestError) || error.status !== 401) {
          if (error instanceof IdentityRequestError && error.status === 403) {
            setMessage(
              t(
                locale,
                'প্রবেশাধিকার সীমিত। প্রশাসকের সাথে যোগাযোগ করুন।',
                'Access is restricted. Contact your administrator.',
              ),
            );
          } else {
            setConnectionError(true);
            setMessage(
              t(
                locale,
                'সার্ভারে সংযোগ হচ্ছে না। আবার চেষ্টা করুন।',
                'Could not connect to Palito. Try again.',
              ),
            );
          }
        } else {
          session.setProfile(null);
        }
        setChecking(false);
      });
    return () => {
      active = false;
      captcha.current?.clear();
      captcha.current = null;
    };
  }, [restore]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    try {
      await work();
    } catch (error) {
      if (
        error instanceof IdentityRequestError &&
        error.status === 403 &&
        mode === 'activate'
      ) {
        setMessage(
          t(
            locale,
            'অ্যাক্টিভেশন যাচাই হয়নি। নিবন্ধিত ফোন ও অ্যাক্টিভেশন কোড পরীক্ষা করুন অথবা সহায়তায় যোগাযোগ করুন।',
            'Activation could not be verified. Check the registered phone and activation code, or contact support.',
          ),
        );
      } else if (error instanceof IdentityRequestError && error.status === 403) {
        setMessage(
          t(
            locale,
            'অ্যাকাউন্টে প্রবেশ করা যাচ্ছে না। নতুন হলে অ্যাকাউন্ট তৈরি করুন অথবা সহায়তায় যোগাযোগ করুন।',
            'If you are new to Palito, create an account. For help with an existing account, contact support.',
          ),
        );
      } else if (error instanceof IdentityRequestError && error.status === 409) {
        setMessage(
          t(
            locale,
            'অ্যাকাউন্ট যাচাইয়ে সহায়তার সাথে যোগাযোগ করুন।',
            'Contact support to verify your existing account.',
          ),
        );
      } else {
        const err = phoneVerificationMessage(error);
        setMessage(
          err
            ? localizeText(err, locale)
            : t(
                locale,
                'সাইন ইন সম্পন্ন হয়নি। তথ্য পরীক্ষা করে আবার চেষ্টা করুন।',
                'Sign-in failed. Check your details and try again.',
              ),
        );
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function send() {
    if (!consent || (mode === 'activate' && !canActivate) || resendAt > Date.now())
      return;
    const number = sentPhone || farmerPhone(phone);
    if (!number) {
      setMessage(localizeText(invalidFarmerPhone, locale));
      return;
    }
    const auth = firebaseAuth();
    captcha.current?.clear();
    captcha.current = new RecaptchaVerifier(auth, 'recaptcha', { size: 'normal' });
    setConfirmation(await signInWithPhoneNumber(auth, number, captcha.current));
    setSentPhone(number);
    setResendAt(Date.now() + CODE_RESEND_WAIT_MS);
    setCode('');
    setMessage(
      t(locale, 'যাচাইকরণ কোড পাঠানো হয়েছে।', 'Verification code sent.'),
    );
  }

  async function verify() {
    if (
      !confirmation ||
      (mode === 'signup' && !name.trim()) ||
      (mode === 'activate' && !canActivate)
    )
      return;
    if (!/^\d{6}$/.test(code)) {
      setMessage(localizeText(invalidFarmerCode, locale));
      return;
    }
    const auth = firebaseAuth();
    try {
      const credential = await confirmation.confirm(code);
      setConfirmation(null);
      setCode('');
      const idToken = await credential.user.getIdToken(true);
      if (mode === 'signup') {
        await api('/onboarding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken,
            displayName: name.trim(),
            locale,
          }),
        });
      }
      if (mode === 'activate') {
        await api('/onboarding/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            idToken,
            activationCode: activationCode.trim().toLowerCase(),
          }),
        });
      }
      await api('/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': await csrf(),
        },
        body: JSON.stringify({ idToken }),
      });
      const me = (await api('/me')) as Profile;
      session.setProfile(me);
      setActivationCode('');
      setSentPhone('');
      setResendAt(0);
      router.replace(resolveDefaultWorkspaceHref(me));
    } finally {
      await signOut(auth);
    }
  }

  async function sendEmailOtp() {
    if (resendAt > Date.now()) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setMessage(
        t(
          locale,
          'সঠিক ইমেইল ঠিকানা লিখুন।',
          'Enter a valid email address.',
        ),
      );
      return;
    }
    const token = await csrf();
    const res = (await api('/auth/email-otp/request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': token,
      },
      body: JSON.stringify({ email: cleanEmail, locale }),
    })) as {
      challengeId: string;
      requiresRegistration: boolean;
      cooldownSeconds: number;
    };
    setEmail(cleanEmail);
    setEmailChallengeId(res.challengeId);
    setEmailNeedsName(res.requiresRegistration || mode === 'signup');
    setResendAt(Date.now() + (res.cooldownSeconds || 60) * 1000);
    setCode('');
    setMessage(
      t(
        locale,
        `${cleanEmail} ঠিকানায় ৬-অঙ্কের যাচাইকরণ কোড পাঠানো হয়েছে।`,
        `A 6-digit verification code was sent to ${cleanEmail}.`,
      ),
    );
  }

  async function verifyEmailOtp() {
    if (!emailChallengeId) return;
    if (!/^\d{6}$/.test(code)) {
      setMessage(localizeText(invalidFarmerCode, locale));
      return;
    }
    if (emailNeedsName && !name.trim()) {
      setMessage(
        t(locale, 'আপনার পূর্ণ নাম লিখুন।', 'Please enter your display name.'),
      );
      return;
    }
    const token = await csrf();
    await api('/auth/email-otp/verify', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': token,
      },
      body: JSON.stringify({
        challengeId: emailChallengeId,
        email: email.trim().toLowerCase(),
        code,
        ...(name.trim() ? { displayName: name.trim() } : {}),
        locale,
      }),
    });
    const me = (await api('/me')) as Profile;
    session.setProfile(me);
    setEmailChallengeId('');
    setCode('');
    setResendAt(0);
    router.replace(resolveDefaultWorkspaceHref(me));
  }

  function selectChannel(next: 'phone' | 'email') {
    captcha.current?.clear();
    captcha.current = null;
    setConfirmation(null);
    setSentPhone('');
    setEmailChallengeId('');
    setEmailNeedsName(false);
    setCode('');
    setMessage('');
    setAuthChannel(next);
  }

  function selectMode(next: typeof mode) {
    captcha.current?.clear();
    captcha.current = null;
    setConfirmation(null);
    if (next !== mode) setActivationCode('');
    setMode(next);
    setSentPhone('');
    setEmailChallengeId('');
    setEmailNeedsName(next === 'signup');
    setCode('');
    setMessage('');
  }

  return (
    <IdentityShell
      locale={locale}
      badge={t(locale, 'নিরাপদ ফোন যাচাইকরণ', 'Verified Phone Sign-In')}
      topNav={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div
            role="group"
            aria-label={t(locale, 'ভাষা নির্বাচন', 'Choose language')}
            className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-white p-0.5 shadow-2xs"
          >
            <button
              type="button"
              aria-pressed={locale === 'bn'}
              onClick={() => void session.switchLocale('bn')}
              className={`min-h-11 rounded-[8px] px-3 text-xs font-bold cursor-pointer ${
                locale === 'bn'
                  ? '!bg-[#15803D] !text-white !border-[#15803D]'
                  : '!border-transparent !text-[#475569]'
              }`}
            >
              বাংলা
            </button>
            <button
              type="button"
              aria-pressed={locale === 'en'}
              onClick={() => void session.switchLocale('en')}
              className={`min-h-11 rounded-[8px] px-3 text-xs font-bold cursor-pointer ${
                locale === 'en'
                  ? '!bg-[#15803D] !text-white !border-[#15803D]'
                  : '!border-transparent !text-[#475569]'
              }`}
            >
              EN
            </button>
          </div>
          <nav className="flex flex-wrap items-center justify-end gap-2" aria-label={t(locale, 'অ্যাকাউন্ট', 'Account')}>
            <Link
              href="/identity/staff"
              className="rounded-[10px] border border-[#E2E8F0] bg-white shadow-2xs"
            >
              <WebIcon name="shield-check" className="h-4 w-4 shrink-0" />
              {t(locale, 'স্টাফ সাইন ইন / আমন্ত্রণ', 'Staff invitation / MFA sign-in')}
            </Link>
          </nav>
        </div>
      }
    >
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[#0A401E]">
          {t(locale, 'পালিতো সাইন ইন', 'Palito Sign In')}
        </h1>
        <p className="text-sm text-[#64748B]">
          {t(
            locale,
            'আপনার নিবন্ধিত বাংলাদেশি মোবাইল নম্বর যাচাই করে নিরাপদে ড্যাশবোর্ডে প্রবেশ করুন।',
            'Verify your registered Bangladesh mobile number to enter your workspace.',
          )}
        </p>
      </div>

      {checking ? (
        <p
          role="status"
          className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm font-medium text-[#475569]"
        >
          {t(locale, 'অপেক্ষা করুন, সেশন যাচাই হচ্ছে…', 'Checking sign-in…')}
        </p>
      ) : (
        <>
          {connectionError && !sentPhone && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setConnectionError(false);
                setMessage('');
                setChecking(true);
                setRestore(restore + 1);
              }}
            >
              <WebIcon name="refresh" className="h-4 w-4 shrink-0" />
              {t(locale, 'সংযোগ আবার পরীক্ষা করুন', 'Retry connection')}
            </button>
          )}

          {authMethods.emailOtp && !sentPhone && !emailChallengeId && (
            <div
              className="grid grid-cols-2 gap-1.5 rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/60 p-1.5"
              role="group"
              aria-label={t(locale, 'যাচাইকরণ মাধ্যম', 'Verification channel')}
            >
              <button
                type="button"
                disabled={busy}
                aria-pressed={authChannel === 'phone'}
                onClick={() => selectChannel('phone')}
                className={
                  authChannel === 'phone'
                    ? '!bg-[#15803D] !text-white !border-[#15803D]'
                    : '!bg-white !text-[#1F2937]'
                }
              >
                {t(locale, 'মোবাইল ওটিপি (+৮৮০)', 'Phone OTP (+880)')}
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={authChannel === 'email'}
                onClick={() => selectChannel('email')}
                className={
                  authChannel === 'email'
                    ? '!bg-[#15803D] !text-white !border-[#15803D]'
                    : '!bg-white !text-[#1F2937]'
                }
              >
                {t(locale, 'ইমেইল ওটিপি (বিনামূল্যে)', 'Email OTP (Free)')}
              </button>
            </div>
          )}

          {authChannel === 'email' ? (
            <form
              method="POST"
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void act(emailChallengeId ? verifyEmailOtp : sendEmailOtp);
              }}
            >
              {!emailChallengeId ? (
                <>
                  <label className="block">
                    {t(locale, 'ইমেইল ঠিকানা', 'Email address')}
                    <input
                      name="email"
                      type="email"
                      disabled={busy}
                      required
                      maxLength={254}
                      placeholder="farmer@example.com"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </label>
                  <p className="text-xs text-[#64748B]">
                    {authMethods.emailOtpConsoleDev
                      ? t(
                          locale,
                          'ডেভেলপমেন্ট কনসোল মোড: ৬-অঙ্কের কোড ব্যাকএন্ড টার্মিনালে দেখা যাবে।',
                          'Local console mode: your 6-digit OTP prints in the backend terminal.',
                        )
                      : t(
                          locale,
                          'আপনার ইমেইলে একটি ৬-অঙ্কের বিনামূল্যে যাচাইকরণ কোড পাঠানো হবে (৫ মিনিট মেয়াদ)।',
                          'A free 6-digit verification code will be emailed to you (valid for 5 minutes).',
                        )}
                  </p>
                  <button
                    type="submit"
                    className="identity-primary"
                    disabled={busy || !!resendAt || !email.trim()}
                  >
                    {t(locale, 'ইমেইলে কোড পাঠান', 'Send Email OTP')}
                  </button>
                </>
              ) : (
                <>
                  <div className="rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/60 px-4 py-3 text-sm font-semibold text-[#0F602D]">
                    {t(
                      locale,
                      `${email} ঠিকানায় ৬-অঙ্কের কোড পাঠানো হয়েছে`,
                      `6-digit code sent to ${email}`,
                    )}
                  </div>
                  {emailNeedsName && (
                    <label className="block">
                      {t(locale, 'আপনার নাম (নতুন অ্যাকাউন্ট)', 'Your full name (new account)')}
                      <input
                        name="displayName"
                        disabled={busy}
                        required
                        maxLength={120}
                        value={name}
                        onChange={(e) => setName(e.target.value)}
                        autoComplete="name"
                      />
                    </label>
                  )}
                  <div className="space-y-1">
                    <label htmlFor="email-otp-code" className="block">
                      {t(locale, '৬-অঙ্কের যাচাইকরণ কোড', '6-digit verification code')}
                    </label>
                    <p id="email-otp-hint" className="text-xs text-[#64748B]">
                      {t(
                        locale,
                        'ইমেইলে প্রাপ্ত ৬ সংখ্যার কোডটি নিচে লিখুন।',
                        'Enter the 6-digit numeric code from your email.',
                      )}
                    </p>
                    <input
                      id="email-otp-code"
                      ref={verificationInput}
                      name="verificationCode"
                      type="text"
                      disabled={busy}
                      inputMode="numeric"
                      pattern="\d{6}"
                      maxLength={6}
                      required
                      aria-describedby="email-otp-hint"
                      className="font-mono text-base tracking-[0.25em]"
                      value={code}
                      onChange={(e) => setCode(asciiDigits(e.target.value))}
                      autoComplete="one-time-code"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    <button
                      type="submit"
                      className="identity-primary"
                      disabled={busy || code.length !== 6}
                    >
                      {t(locale, 'যাচাই করে প্রবেশ করুন', 'Verify & Sign In')}
                    </button>
                    <button
                      type="button"
                      disabled={busy || !!resendAt}
                      onClick={() => void act(sendEmailOtp)}
                    >
                      {t(locale, 'আবার কোড পাঠান', 'Resend code')}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => {
                        setEmailChallengeId('');
                        setCode('');
                        setMessage('');
                      }}
                    >
                      {t(locale, 'ইমেইল বদলান', 'Change email')}
                    </button>
                  </div>
                </>
              )}
              {!!resendAt && (
                <p className="text-xs text-[#64748B]">
                  {t(
                    locale,
                    'নতুন কোড পাঠাতে ১ মিনিট অপেক্ষা করুন।',
                    'Wait one minute before requesting another code.',
                  )}
                </p>
              )}
            </form>
          ) : (
            <>
          {!sentPhone && (
            <div
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-[12px] bg-[#F8FAFC] p-1.5 border border-[#E2E8F0]"
              role="group"
              aria-label={t(locale, 'প্রবেশের ধরন', 'Choose how to continue')}
            >
              <button
                type="button"
                disabled={busy}
                aria-pressed={mode === 'login'}
                onClick={() => selectMode('login')}
              >
                {t(locale, 'সাইন ইন', 'Sign in')}
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={mode === 'activate'}
                onClick={() => selectMode('activate')}
              >
                {t(locale, 'অ্যাকাউন্ট সক্রিয় করুন', 'Activate existing account')}
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={mode === 'signup'}
                onClick={() => selectMode('signup')}
              >
                {t(locale, 'অ্যাকাউন্ট তৈরি করুন', 'Create account')}
              </button>
            </div>
          )}

          <form
            method="POST"
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              void act(sentPhone ? verify : send);
            }}
          >
            {!sentPhone && mode === 'signup' && (
              <label className="block">
                {t(locale, 'আপনার নাম', 'Name')}
                <input
                  name="displayName"
                  disabled={busy}
                  required
                  maxLength={120}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  autoComplete="name"
                />
              </label>
            )}
            {!sentPhone && mode === 'activate' && (
              <div className="space-y-1.5">
                <label className="block">
                  {t(locale, 'অ্যাক্টিভেশন কোড', 'Activation code')}
                  <input
                    name="activationCode"
                    type={showActivationCode ? 'text' : 'password'}
                    disabled={busy}
                    required
                    autoComplete="off"
                    maxLength={64}
                    className="font-mono text-sm"
                    value={activationCode}
                    onChange={(e) => setActivationCode(e.target.value)}
                  />
                </label>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs text-[#64748B]">
                    {t(
                      locale,
                      'সহায়তা টিম থেকে প্রাপ্ত ৬৪ অক্ষরের কোড।',
                      '64-character code provided by Palito support.',
                    )}
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowActivationCode((open) => !open)}
                  >
                    {showActivationCode
                      ? t(locale, 'লুকান', 'Hide')
                      : t(locale, 'দেখান', 'Show')}
                  </button>
                </div>
              </div>
            )}
            {sentPhone ? (
              <div className="rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/60 px-4 py-3 text-sm font-semibold text-[#0F602D]">
                {t(
                  locale,
                  `${sentPhone} নম্বরে যাচাইকরণ কোড পাঠানো হয়েছে`,
                  `Verification code sent to ${sentPhone}`,
                )}
              </div>
            ) : (
              <>
                <label className="block">
                  {t(locale, 'মোবাইল নম্বর (+৮৮০)', 'Phone (+880)')}
                  <input
                    name="phone"
                    disabled={busy}
                    required
                    maxLength={24}
                    type="tel"
                    placeholder="+8801700000101"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    autoComplete="tel"
                  />
                </label>
                <label className="flex min-h-11 items-center gap-3 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-medium text-[#1F2937] cursor-pointer">
                  <input
                    type="checkbox"
                    className="size-5 shrink-0 accent-[#15803D]"
                    disabled={busy}
                    checked={consent}
                    onChange={(e) => setConsent(e.target.checked)}
                  />
                  <span>
                    {t(
                      locale,
                      'যাচাইয়ের এসএমএস পেতে আমি সম্মত।',
                      'I agree to receive a verification SMS.',
                    )}
                  </span>
                </label>
              </>
            )}

            <div id="recaptcha" className="max-w-full overflow-auto" />

            {sentPhone ? (
              <>
                <label className="block">
                  {t(locale, 'যাচাইকরণ কোড', 'Verification code')}
                  <input
                    ref={verificationInput}
                    name="verificationCode"
                    type="text"
                    disabled={busy}
                    inputMode="numeric"
                    maxLength={6}
                    className="font-mono text-base tracking-[0.25em]"
                    value={code}
                    onChange={(e) => setCode(asciiDigits(e.target.value))}
                    autoComplete="one-time-code"
                  />
                </label>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="submit"
                    className="identity-primary"
                    disabled={busy || !confirmation}
                  >
                    {t(locale, 'যাচাই করুন', 'Verify')}
                  </button>
                  <button
                    type="button"
                    disabled={busy || !!resendAt}
                    onClick={() => void act(send)}
                  >
                    {t(locale, 'আবার কোড পাঠান', 'Resend code')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => selectMode(mode)}
                  >
                    {t(locale, 'নম্বর বদলান', 'Change phone number')}
                  </button>
                </div>
              </>
            ) : (
              <button
                type="submit"
                className="identity-primary"
                disabled={
                  busy ||
                  !consent ||
                  !!resendAt ||
                  (mode === 'signup' && !name.trim()) ||
                  (mode === 'activate' && !canActivate)
                }
              >
                {t(locale, 'কোড পাঠান', 'Send code')}
              </button>
            )}
            {!!resendAt && (
              <p className="text-xs text-[#64748B]">
                {t(
                  locale,
                  'নতুন কোড পাঠাতে ১ মিনিট অপেক্ষা করুন।',
                  'Wait one minute before requesting another code.',
                )}
              </p>
            )}
          </form>
            </>
          )}

          {(busy || message) && (
            <p
              role="status"
              className="rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/50 px-4 py-3 text-sm font-medium text-[#1F2937]"
            >
              {busy ? t(locale, 'অপেক্ষা করুন…', 'Please wait…') : message}
            </p>
          )}
        </>
      )}
    </IdentityShell>
  );
}
