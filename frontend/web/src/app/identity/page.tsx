'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import {
  getMultiFactorResolver,
  PhoneAuthProvider,
  PhoneMultiFactorGenerator,
  RecaptchaVerifier,
  signInWithEmailAndPassword,
  signInWithPhoneNumber,
  signOut,
  type ConfirmationResult,
  type MultiFactorResolver,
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

type Step =
  | 'input'
  | 'phone-otp'
  | 'email-otp'
  | 'staff-free-mfa'
  | 'staff-sms-mfa';

export default function IdentityPage() {
  const router = useRouter();
  const session = useWorkspaceSession();
  const locale = session.locale;

  const [step, setStep] = useState<Step>('input');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [usePassword, setUsePassword] = useState(false);

  const [authMethods, setAuthMethods] = useState<{
    phoneOtp: boolean;
    emailOtp: boolean;
    staffFreeMfa: boolean;
    staffEmailMfa: boolean;
  }>({ phoneOtp: true, emailOtp: true, staffFreeMfa: true, staffEmailMfa: true });

  // Phone / Farmer registration state
  const [phoneMode, setPhoneMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [name, setName] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [showActivationCode, setShowActivationCode] = useState(false);
  const canActivate = /^[a-f0-9]{64}$/.test(activationCode.trim().toLowerCase());
  const [consent, setConsent] = useState(false);
  const [sentPhone, setSentPhone] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);

  // Email OTP state
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [emailChallengeId, setEmailChallengeId] = useState('');
  const [emailNeedsName, setEmailNeedsName] = useState(false);

  // Staff unified MFA state (Free Email/TOTP or Firebase SMS MFA)
  const [staffIdToken, setStaffIdToken] = useState('');
  const [staffFreeMethod, setStaffFreeMethod] = useState<'email' | 'totp'>('email');
  const [staffFreeChallengeId, setStaffFreeChallengeId] = useState('');
  const [staffEmailMfaAvailable, setStaffEmailMfaAvailable] = useState(true);
  const [staffTotpSetup, setStaffTotpSetup] = useState<{
    enrolled: boolean;
    secret?: string;
    otpauthUri?: string;
  } | null>(null);
  const [staffSmsResolver, setStaffSmsResolver] = useState<MultiFactorResolver | null>(null);
  const [staffSmsVerificationId, setStaffSmsVerificationId] = useState('');

  // Shared UI state
  const [code, setCode] = useState('');
  const [restore, setRestore] = useState(0);
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [resendAt, setResendAt] = useState(0);

  const captcha = useRef<RecaptchaVerifier | null>(null);
  const inFlight = useRef(false);
  const verificationInput = useRef<HTMLInputElement>(null);

  const trimmed = identifier.trim();
  const isEmailInput = trimmed.includes('@');
  const isPhoneInput = !isEmailInput && trimmed.length > 0;

  useEffect(() => {
    if (checking) return;
    let active = true;
    void fetch('/api/v1/auth/methods', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!active || !data) return;
        setAuthMethods({
          phoneOtp: data.phoneOtp !== false,
          emailOtp: data.emailOtp === true,
          staffFreeMfa: data.staffFreeMfa === true,
          staffEmailMfa: data.staffEmailMfa === true,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [checking]);

  useEffect(() => {
    if (step !== 'input' && !busy) verificationInput.current?.focus();
  }, [step, busy]);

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

  function resetToInput() {
    captcha.current?.clear();
    captcha.current = null;
    setStep('input');
    setConfirmation(null);
    setSentPhone('');
    setEmailChallengeId('');
    setEmailNeedsName(false);
    setStaffIdToken('');
    setStaffFreeChallengeId('');
    setStaffTotpSetup(null);
    setStaffSmsResolver(null);
    setStaffSmsVerificationId('');
    setCode('');
    setMessage('');
  }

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
        phoneMode === 'activate'
      ) {
        setMessage(
          t(
            locale,
            'অ্যাক্টিভেশন যাচাই হয়নি। নিবন্ধিত ফোন ও অ্যাক্টিভেশন কোড পরীক্ষা করুন অথবা সহায়তায় যোগাযোগ করুন।',
            'Activation could not be verified. Check the registered phone and activation code, or contact support.',
          ),
        );
      } else if (
        error instanceof IdentityRequestError &&
        error.status === 403 &&
        isEmailInput &&
        !usePassword &&
        step === 'input'
      ) {
        setUsePassword(true);
        setMessage(
          t(
            locale,
            'এটি একটি স্টাফ / অফিস অ্যাকাউন্ট। আপনার পাসওয়ার্ড লিখে এমএফএ যাচাই সম্পন্ন করুন।',
            'This is a staff / organization account. Enter your password below to continue with MFA.',
          ),
        );
      } else if (error instanceof IdentityRequestError && error.status === 403) {
        setMessage(
          t(
            locale,
            'অ্যাকাউন্টে প্রবেশ করা যাচ্ছে না। নতুন হলে অ্যাকাউন্ট তৈরি করুন অথবা সহায়তায় যোগাযোগ করুন।',
            'Account not found or access denied. Create an account if you are new, or contact support.',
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
        const fbCode = (error as { code?: string } | null)?.code;
        if (
          fbCode === 'auth/invalid-credential' ||
          fbCode === 'auth/wrong-password' ||
          fbCode === 'auth/user-not-found'
        ) {
          setMessage(
            t(
              locale,
              'ইমেইল বা পাসওয়ার্ড সঠিক নয়।',
              'Incorrect email or password.',
            ),
          );
        } else {
          const err = phoneVerificationMessage(error);
          setMessage(
            err
              ? localizeText(err, locale)
              : error instanceof Error && error.message
                ? error.message
                : t(
                    locale,
                    'সাইন ইন সম্পন্ন হয়নি। তথ্য পরীক্ষা করে আবার চেষ্টা করুন।',
                    'Sign-in failed. Check your details and try again.',
                  ),
          );
        }
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  // ---- Phone SMS OTP flow ----
  async function sendPhoneOtp() {
    if (!consent || (phoneMode === 'activate' && !canActivate) || resendAt > Date.now()) {
      return;
    }
    const number = sentPhone || farmerPhone(trimmed);
    if (!number) {
      setMessage(localizeText(invalidFarmerPhone, locale));
      return;
    }
    const auth = firebaseAuth();
    captcha.current?.clear();
    captcha.current = new RecaptchaVerifier(auth, 'recaptcha', { size: 'normal' });
    setConfirmation(await signInWithPhoneNumber(auth, number, captcha.current));
    setSentPhone(number);
    setStep('phone-otp');
    setResendAt(Date.now() + CODE_RESEND_WAIT_MS);
    setCode('');
    setMessage(
      t(locale, 'যাচাইকরণ কোড পাঠানো হয়েছে।', 'Verification code sent.'),
    );
  }

  async function verifyPhoneOtp() {
    if (
      !confirmation ||
      (phoneMode === 'signup' && !name.trim()) ||
      (phoneMode === 'activate' && !canActivate)
    ) {
      return;
    }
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
      if (phoneMode === 'signup') {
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
      if (phoneMode === 'activate') {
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

  // ---- Email OTP flow (Farmers) ----
  async function sendEmailOtp() {
    if (resendAt > Date.now()) return;
    const cleanEmail = (verifiedEmail || trimmed).toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setMessage(t(locale, 'সঠিক ইমেইল ঠিকানা লিখুন।', 'Enter a valid email address.'));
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
    setVerifiedEmail(cleanEmail);
    setEmailChallengeId(res.challengeId);
    setEmailNeedsName(res.requiresRegistration);
    setStep('email-otp');
    setResendAt(Date.now() + (res.cooldownSeconds || 60) * 1000);
    setCode('');
    setMessage(
      t(
        locale,
        `${cleanEmail} ঠিকানায় ৬-অঙ্কের কোড পাঠানো হয়েছে।`,
        `A 6-digit code was sent to ${cleanEmail}.`,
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
      setMessage(t(locale, 'আপনার পূর্ণ নাম লিখুন।', 'Please enter your full name.'));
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
        email: verifiedEmail,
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

  // ---- Unified Staff Email + Password + MFA flow (inside the same card!) ----
  async function startPasswordSignIn() {
    const cleanEmail = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setMessage(t(locale, 'সঠিক ইমেইল ঠিকানা লিখুন।', 'Enter a valid email address.'));
      return;
    }
    if (!password) {
      setMessage(t(locale, 'পাসওয়ার্ড লিখুন।', 'Enter your password.'));
      return;
    }
    const auth = firebaseAuth();
    try {
      const credential = await signInWithEmailAndPassword(auth, cleanEmail, password);
      const idToken = await credential.user.getIdToken(true);
      await signOut(auth);
      setVerifiedEmail(cleanEmail);

      if (authMethods.staffFreeMfa) {
        const status = (await api('/auth/staff-mfa/status', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': await csrf(),
          },
          body: JSON.stringify({ idToken }),
        })) as { totpEnrolled: boolean; emailOtpAvailable: boolean };
        setStaffIdToken(idToken);
        setStaffEmailMfaAvailable(status.emailOtpAvailable);
        setStep('staff-free-mfa');
        setCode('');
        if (status.totpEnrolled) {
          setStaffFreeMethod('totp');
          setStaffTotpSetup({ enrolled: true });
          setMessage(
            t(
              locale,
              'অথেনটিকেটর অ্যাপ থেকে ৬-অঙ্কের কোড লিখুন।',
              'Enter the 6-digit code from your Authenticator app.',
            ),
          );
        } else if (status.emailOtpAvailable) {
          setStaffFreeMethod('email');
          setMessage(
            t(
              locale,
              'পাসওয়ার্ড যাচাই হয়েছে। ইমেইল কোড বা অথেনটিকেটর অ্যাপ দিয়ে সম্পূর্ণ করুন।',
              'Password verified. Complete sign-in with Email OTP or Authenticator App.',
            ),
          );
        } else {
          setStaffFreeMethod('totp');
          setMessage(
            t(
              locale,
              'পাসওয়ার্ড যাচাই হয়েছে। অথেনটিকেটর অ্যাপ সেট আপ করুন।',
              'Password verified. Set up your Authenticator app below.',
            ),
          );
        }
        return;
      }

      // Fallback when Free Staff MFA is disabled: open session directly or route to SMS MFA enrollment
      const profile = (await api('/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': await csrf(),
        },
        body: JSON.stringify({ idToken }),
      })) as Profile;
      const fullProfile = (await api('/me').catch(() => profile)) as Profile;
      session.setProfile(fullProfile);
      router.replace(resolveDefaultWorkspaceHref(fullProfile));
    } catch (error) {
      if ((error as { code?: string }).code === 'auth/multi-factor-auth-required') {
        const resolver = getMultiFactorResolver(
          auth,
          error as Parameters<typeof getMultiFactorResolver>[1],
        );
        const hint = resolver.hints.find((factor) => factor.factorId === 'phone');
        if (!hint) {
          throw new Error(
            t(locale, 'এই অ্যাকাউন্টে SMS MFA পাওয়া যায়নি।', 'No SMS factor enrolled on this account.'),
          );
        }
        captcha.current?.clear();
        captcha.current = new RecaptchaVerifier(auth, 'recaptcha', { size: 'normal' });
        const verificationId = await new PhoneAuthProvider(auth).verifyPhoneNumber(
          { multiFactorHint: hint, session: resolver.session },
          captcha.current,
        );
        setVerifiedEmail(cleanEmail);
        setStaffSmsResolver(resolver);
        setStaffSmsVerificationId(verificationId);
        setStep('staff-sms-mfa');
        setCode('');
        setMessage(
          t(
            locale,
            'আপনার নিবন্ধিত নম্বরে ৬-অঙ্কের যাচাইকরণ কোড পাঠানো হয়েছে।',
            'A 6-digit verification code was sent to your enrolled phone.',
          ),
        );
        return;
      }
      throw error;
    }
  }

  async function requestStaffEmailMfa() {
    const res = (await api('/auth/staff-mfa/email/request', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': await csrf(),
      },
      body: JSON.stringify({ idToken: staffIdToken, locale }),
    })) as { challengeId: string };
    setStaffFreeChallengeId(res.challengeId);
    setCode('');
    setMessage(
      t(
        locale,
        `${verifiedEmail} ঠিকানায় ৬-অঙ্কের কোড পাঠানো হয়েছে।`,
        `A 6-digit code was sent to ${verifiedEmail}.`,
      ),
    );
  }

  async function setupStaffTotp() {
    const res = (await api('/auth/staff-mfa/totp/setup', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': await csrf(),
      },
      body: JSON.stringify({ idToken: staffIdToken }),
    })) as { enrolled: boolean; secret?: string; otpauthUri?: string };
    setStaffTotpSetup(res);
    setCode('');
    setMessage(
      res.enrolled
        ? t(locale, 'অথেনটিকেটর অ্যাপ থেকে ৬-অঙ্কের কোড লিখুন।', 'Enter the 6-digit code from your Authenticator app.')
        : t(locale, 'নিচের কী-টি Google Authenticator বা Authy-তে যোগ করে ৬-অঙ্কের কোড লিখুন।', 'Add this key to Google Authenticator or Authy, then enter the 6-digit code.'),
    );
  }

  async function verifyStaffFreeMfa() {
    if (!/^\d{6}$/.test(code)) {
      setMessage(localizeText(invalidFarmerCode, locale));
      return;
    }
    const token = await csrf();
    const endpoint =
      staffFreeMethod === 'email'
        ? '/auth/staff-mfa/email/verify'
        : '/auth/staff-mfa/totp/verify';
    const body =
      staffFreeMethod === 'email'
        ? { idToken: staffIdToken, challengeId: staffFreeChallengeId, code }
        : { idToken: staffIdToken, code };
    await api(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': token,
      },
      body: JSON.stringify(body),
    });
    const me = (await api('/me')) as Profile;
    session.setProfile(me);
    setStaffIdToken('');
    setPassword('');
    setCode('');
    router.replace(resolveDefaultWorkspaceHref(me));
  }

  async function verifyStaffSmsMfa() {
    if (!staffSmsResolver || !staffSmsVerificationId) return;
    if (!/^\d{6}$/.test(code)) {
      setMessage(localizeText(invalidFarmerCode, locale));
      return;
    }
    const auth = firebaseAuth();
    try {
      const cred = PhoneAuthProvider.credential(staffSmsVerificationId, code);
      const userCred = await staffSmsResolver.resolveSignIn(
        PhoneMultiFactorGenerator.assertion(cred),
      );
      const idToken = await userCred.user.getIdToken(true);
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
      setStaffSmsResolver(null);
      setStaffSmsVerificationId('');
      setPassword('');
      setCode('');
      router.replace(resolveDefaultWorkspaceHref(me));
    } finally {
      await signOut(auth);
    }
  }

  function handlePrimarySubmit() {
    if (isEmailInput) {
      if (usePassword || !authMethods.emailOtp) {
        void act(startPasswordSignIn);
      } else {
        void act(sendEmailOtp);
      }
      return;
    }
    void act(sendPhoneOtp);
  }

  return (
    <IdentityShell
      locale={locale}
      topNav={
        <div className="flex items-center justify-end w-full">
          <div
            role="group"
            aria-label={t(locale, 'ভাষা নির্বাচন', 'Choose language')}
            className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-white p-0.5 shadow-2xs"
          >
            <button
              type="button"
              aria-pressed={locale === 'bn'}
              onClick={() => void session.switchLocale('bn')}
              className={`min-h-10 rounded-[8px] px-3 text-xs font-bold cursor-pointer ${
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
              className={`min-h-10 rounded-[8px] px-3 text-xs font-bold cursor-pointer ${
                locale === 'en'
                  ? '!bg-[#15803D] !text-white !border-[#15803D]'
                  : '!border-transparent !text-[#475569]'
              }`}
            >
              EN
            </button>
          </div>
        </div>
      }
    >
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[#0A401E]">
          {step === 'input'
            ? phoneMode === 'signup'
              ? t(locale, 'নতুন অ্যাকাউন্ট তৈরি করুন', 'Create your account')
              : t(locale, 'পালিতোতে সাইন ইন করুন', 'Sign in to Palito')
            : t(locale, 'যাচাইকরণ সম্পন্ন করুন', 'Verify your identity')}
        </h1>
        <p className="text-sm text-[#64748B]">
          {step === 'input'
            ? t(
                locale,
                'শুরু করতে আপনার মোবাইল নম্বর অথবা ইমেইল লিখুন।',
                'Enter your mobile number or email address to continue.',
              )
            : step === 'phone-otp'
              ? t(locale, `${sentPhone} নম্বরে পাঠানো কোডটি লিখুন।`, `Enter the 6-digit code sent to ${sentPhone}.`)
              : step === 'email-otp'
                ? t(locale, `${verifiedEmail} ঠিকানায় পাঠানো কোডটি লিখুন।`, `Enter the 6-digit code sent to ${verifiedEmail}.`)
                : t(locale, `${verifiedEmail} অ্যাকাউন্টের দ্বিতীয় ধাপ যাচাই করুন।`, `Complete verification for ${verifiedEmail}.`)}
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
          {connectionError && step === 'input' && (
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
              {t(locale, 'আবার চেষ্টা করুন', 'Retry connection')}
            </button>
          )}

          {/* STEP 1: UNIFIED AUTO-DETECT INPUT */}
          {step === 'input' && (
            <form
              method="POST"
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                handlePrimarySubmit();
              }}
            >
              {!isEmailInput && phoneMode === 'signup' && (
                <label className="block">
                  {t(locale, 'আপনার পূর্ণ নাম', 'Full name')}
                  <input
                    name="displayName"
                    disabled={busy}
                    required
                    maxLength={120}
                    placeholder={t(locale, 'যেমন: করিম মিয়া', 'e.g. Rahim Mia')}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    autoComplete="name"
                  />
                </label>
              )}

              {!isEmailInput && phoneMode === 'activate' && (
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
                  <button
                    type="button"
                    disabled={busy}
                    className="!min-h-8 !px-2 !py-1 !text-xs"
                    onClick={() => setShowActivationCode((open) => !open)}
                  >
                    {showActivationCode
                      ? t(locale, 'লুকান', 'Hide')
                      : t(locale, 'দেখান', 'Show')}
                  </button>
                </div>
              )}

              <label className="block">
                {t(locale, 'মোবাইল নম্বর অথবা ইমেইল', 'Mobile number or Email')}
                <input
                  name="identifier"
                  type="text"
                  disabled={busy}
                  required
                  maxLength={254}
                  placeholder={t(
                    locale,
                    '017XXXXXXXX অথবা name@example.com',
                    '+88017XXXXXXXX or name@example.com',
                  )}
                  value={identifier}
                  onChange={(e) => {
                    const next = e.target.value;
                    setIdentifier(next);
                    if (!next.includes('@')) {
                      setUsePassword(false);
                      setPassword('');
                    }
                  }}
                  autoComplete="username"
                />
              </label>

              {/* Automatically show Password field when user enters Email + opts into password */}
              {isEmailInput && (usePassword || !authMethods.emailOtp) && (
                <label className="block">
                  {t(locale, 'পাসওয়ার্ড', 'Password')}
                  <input
                    name="password"
                    type="password"
                    disabled={busy}
                    required
                    maxLength={128}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    autoComplete="current-password"
                  />
                </label>
              )}

              {/* Automatically show SMS consent when typing a Bangladesh phone number */}
              {isPhoneInput && (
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
              )}

              <button
                type="submit"
                className="identity-primary w-full"
                disabled={
                  busy ||
                  !trimmed ||
                  (isPhoneInput &&
                    (!consent ||
                      !!resendAt ||
                      (phoneMode === 'signup' && !name.trim()) ||
                      (phoneMode === 'activate' && !canActivate))) ||
                  (isEmailInput &&
                    (usePassword || !authMethods.emailOtp) &&
                    !password) ||
                  (isEmailInput && !usePassword && authMethods.emailOtp && !!resendAt)
                }
              >
                {isEmailInput
                  ? usePassword || !authMethods.emailOtp
                    ? t(locale, 'পাসওয়ার্ড দিয়ে এগিয়ে যান', 'Sign in with password')
                    : t(locale, 'ইমেইলে কোড পাঠান', 'Continue with Email Code')
                  : t(locale, 'এগিয়ে যান', 'Continue')}
              </button>

              {/* Contextual inline switch for email: OTP <-> Password (Staff / Organization) */}
              {isEmailInput && authMethods.emailOtp && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setUsePassword((prev) => !prev);
                    setPassword('');
                    setMessage('');
                  }}
                  className="w-full !bg-transparent !border-transparent !text-[#0F602D] hover:!bg-[#EBF4EE]/60 !text-sm !font-semibold"
                >
                  {usePassword
                    ? t(locale, 'বিনামূল্যে ৬-অঙ্কের ইমেইল কোড দিয়ে সাইন ইন করুন', 'Use 6-digit Email OTP instead')
                    : t(locale, 'পাসওয়ার্ড দিয়ে সাইন ইন করুন (অফিস / স্টাফ অ্যাকাউন্ট)', 'Sign in with password (Staff / Organization)')}
                </button>
              )}

              {/* Subtle helper links (no stacked tab clutter) */}
              {!isEmailInput && (
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#F1F5F9] text-xs">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPhoneMode((prev) => (prev === 'signup' ? 'login' : 'signup'));
                      setMessage('');
                    }}
                    className="!min-h-8 !px-2 !py-1 !bg-transparent !border-transparent !text-[#0F602D] hover:underline !text-xs"
                  >
                    {phoneMode === 'signup'
                      ? t(locale, 'আগে থেকেই অ্যাকাউন্ট আছে? সাইন ইন', 'Already have an account? Sign in')
                      : t(locale, 'নতুন ব্যবহারকারী? অ্যাকাউন্ট তৈরি করুন', 'New here? Create an account')}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => {
                      setPhoneMode((prev) => (prev === 'activate' ? 'login' : 'activate'));
                      setMessage('');
                    }}
                    className="!min-h-8 !px-2 !py-1 !bg-transparent !border-transparent !text-[#64748B] hover:underline !text-xs"
                  >
                    {phoneMode === 'activate'
                      ? t(locale, 'সাধারণ সাইন ইন', 'Back to sign in')
                      : t(locale, 'অ্যাক্টিভেশন কোড আছে?', 'Have an activation code?')}
                  </button>
                </div>
              )}

              <div className="pt-1 text-center">
                <Link
                  href="/identity/staff"
                  className="!inline-flex !min-h-8 !px-2 !py-1 !bg-transparent !border-transparent !text-xs !font-medium !text-[#64748B] hover:!text-[#0F602D]"
                >
                  {t(locale, 'স্টাফ আমন্ত্রণ বা পাসওয়ার্ড রিসেট?', 'Staff invitation or password reset?')}
                </Link>
              </div>
            </form>
          )}

          {/* STEP 2A: PHONE OTP VERIFICATION */}
          {step === 'phone-otp' && (
            <form
              method="POST"
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void act(verifyPhoneOtp);
              }}
            >
              <label className="block">
                {t(locale, '৬-অঙ্কের যাচাইকরণ কোড', '6-digit verification code')}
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
                  disabled={busy || !confirmation || code.length !== 6}
                >
                  {t(locale, 'যাচাই করুন', 'Verify')}
                </button>
                <button
                  type="button"
                  disabled={busy || !!resendAt}
                  onClick={() => void act(sendPhoneOtp)}
                >
                  {t(locale, 'আবার কোড পাঠান', 'Resend code')}
                </button>
                <button type="button" disabled={busy} onClick={resetToInput}>
                  {t(locale, 'নম্বর বদলান', 'Change')}
                </button>
              </div>
            </form>
          )}

          {/* STEP 2B: EMAIL OTP VERIFICATION */}
          {step === 'email-otp' && (
            <form
              method="POST"
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void act(verifyEmailOtp);
              }}
            >
              {emailNeedsName && (
                <label className="block">
                  {t(locale, 'আপনার পূর্ণ নাম', 'Your full name')}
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
              <label htmlFor="email-otp-code" className="block">
                {t(locale, '৬-অঙ্কের যাচাইকরণ কোড', '6-digit verification code')}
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
                <button type="button" disabled={busy} onClick={resetToInput}>
                  {t(locale, 'ইমেইল বদলান', 'Change')}
                </button>
              </div>
            </form>
          )}

          {/* STEP 2C: STAFF FREE MFA (EMAIL OTP / TOTP) INSIDE THE SAME PAGE */}
          {step === 'staff-free-mfa' && (
            <form
              method="POST"
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void act(verifyStaffFreeMfa);
              }}
            >
              <div className="grid grid-cols-2 gap-1.5 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-1">
                {staffEmailMfaAvailable && (
                  <button
                    type="button"
                    disabled={busy}
                    aria-pressed={staffFreeMethod === 'email'}
                    onClick={() => {
                      setStaffFreeMethod('email');
                      setCode('');
                    }}
                  >
                    {t(locale, 'ইমেইল ওটিপি', 'Email OTP')}
                  </button>
                )}
                <button
                  type="button"
                  disabled={busy}
                  aria-pressed={staffFreeMethod === 'totp'}
                  onClick={() => {
                    setStaffFreeMethod('totp');
                    setCode('');
                  }}
                >
                  {t(locale, 'অথেনটিকেটর অ্যাপ', 'Authenticator App')}
                </button>
              </div>

              {staffFreeMethod === 'email' && !staffFreeChallengeId && (
                <button
                  type="button"
                  className="identity-primary w-full"
                  disabled={busy}
                  onClick={() => void act(requestStaffEmailMfa)}
                >
                  {t(locale, 'ইমেইলে ৬-অঙ্কের কোড পাঠান', 'Send 6-Digit Email Code')}
                </button>
              )}

              {staffFreeMethod === 'totp' && !staffTotpSetup && (
                <button
                  type="button"
                  className="identity-primary w-full"
                  disabled={busy}
                  onClick={() => void act(setupStaffTotp)}
                >
                  {t(locale, 'অথেনটিকেটর অ্যাপ সেট আপ / যাচাই করুন', 'Set Up / Verify Authenticator')}
                </button>
              )}

              {staffFreeMethod === 'totp' &&
                staffTotpSetup &&
                !staffTotpSetup.enrolled &&
                staffTotpSetup.secret && (
                  <div className="rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/60 p-3 space-y-1.5">
                    <p className="text-xs font-semibold text-[#0A401E]">
                      {t(locale, 'ম্যানুয়াল সেটআপ কী (Google Authenticator / Authy):', 'Setup key (Google Authenticator / Authy):')}
                    </p>
                    <code className="block break-all rounded bg-white px-2.5 py-2 font-mono text-xs text-[#0A401E] border border-[#D8E9DE]">
                      {staffTotpSetup.secret}
                    </code>
                  </div>
                )}

              {((staffFreeMethod === 'email' && !!staffFreeChallengeId) ||
                (staffFreeMethod === 'totp' && !!staffTotpSetup)) && (
                <>
                  <label className="block">
                    {t(locale, '৬-অঙ্কের কোড', '6-digit code')}
                    <input
                      ref={verificationInput}
                      name="staffFreeMfaCode"
                      type="text"
                      disabled={busy}
                      inputMode="numeric"
                      maxLength={6}
                      required
                      className="font-mono text-base tracking-[0.25em]"
                      value={code}
                      onChange={(e) => setCode(asciiDigits(e.target.value))}
                      autoComplete="one-time-code"
                    />
                  </label>
                  <button
                    type="submit"
                    className="identity-primary w-full"
                    disabled={busy || code.length !== 6}
                  >
                    {t(locale, 'যাচাই করে প্রবেশ করুন', 'Verify & Enter Workspace')}
                  </button>
                </>
              )}

              <button type="button" disabled={busy} onClick={resetToInput} className="w-full">
                {t(locale, 'অন্য অ্যাকাউন্ট ব্যবহার করুন', 'Use another account')}
              </button>
            </form>
          )}

          {/* STEP 2D: STAFF FIREBASE SMS MFA INSIDE THE SAME PAGE */}
          {step === 'staff-sms-mfa' && (
            <form
              method="POST"
              className="space-y-4"
              onSubmit={(event) => {
                event.preventDefault();
                void act(verifyStaffSmsMfa);
              }}
            >
              <label className="block">
                {t(locale, '৬-অঙ্কের SMS কোড', '6-digit SMS code')}
                <input
                  ref={verificationInput}
                  name="staffSmsCode"
                  type="text"
                  disabled={busy}
                  inputMode="numeric"
                  maxLength={6}
                  required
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
                  disabled={busy || code.length !== 6}
                >
                  {t(locale, 'যাচাই করে প্রবেশ করুন', 'Verify & Enter Workspace')}
                </button>
                <button type="button" disabled={busy} onClick={resetToInput}>
                  {t(locale, 'পেছনে যান', 'Back')}
                </button>
              </div>
            </form>
          )}

          <div id="recaptcha" className="max-w-full overflow-auto" />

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
