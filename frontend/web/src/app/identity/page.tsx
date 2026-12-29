'use client';
import Image from 'next/image';
import Link from 'next/link';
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
import {
  formatLiveRoleLabel,
  formatLiveRoleSubtitle,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';
import type { Profile } from '@palito/shared/profile';
import { Badge, WebIcon } from '@/components/ui';
import { IdentityShell } from '@/components/identity-shell';
import { ProfileSettings } from './profile-settings';

export default function IdentityPage() {
  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [activationCode, setActivationCode] = useState('');
  const [showActivationCode, setShowActivationCode] = useState(false);
  const canActivate = /^[a-f0-9]{64}$/.test(activationCode.trim().toLowerCase());
  const [name, setName] = useState('');
  const [consent, setConsent] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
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
    if (sentPhone && !busy) verificationInput.current?.focus();
  }, [sentPhone, busy]);
  useEffect(() => {
    if (!resendAt) return;
    const timer = setTimeout(() => setResendAt(0), Math.max(0, resendAt - Date.now()));
    return () => clearTimeout(timer);
  }, [resendAt]);
  useEffect(() => {
    let active = true;
    void api('/me')
      .then((value) => {
        if (active) setProfile(value);
      })
      .catch((error) => {
        if (!active) return;
        if (!(error instanceof IdentityRequestError) || error.status !== 401)
          if (error instanceof IdentityRequestError && error.status === 403) {
            setMessage('Access is restricted. Contact your administrator.');
          } else {
            setConnectionError(true);
            setMessage('সার্ভারে সংযোগ হচ্ছে না · Could not connect to Palito. Try again.');
          }
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
      captcha.current?.clear();
      captcha.current = null;
    };
  }, [restore]);

  async function act(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    try {
      await work();
    } catch (error) {
      if (error instanceof IdentityRequestError && error.status === 403 && mode === 'activate') {
        setMessage(
          'অ্যাক্টিভেশন যাচাই হয়নি। Check the registered phone and activation code, or contact support.',
        );
      } else if (error instanceof IdentityRequestError && error.status === 403) {
        setMessage(
          'অ্যাকাউন্টে প্রবেশ করা যাচ্ছে না। নতুন হলে অ্যাকাউন্ট তৈরি করুন। If you are new to Palito, create an account. For help with an existing account, contact support.',
        );
      } else if (error instanceof IdentityRequestError && error.status === 409) {
        setMessage(
          'অ্যাকাউন্ট যাচাইয়ে সহায়তা নিন। Contact support to verify your existing account.',
        );
      } else {
        setMessage(
          phoneVerificationMessage(error) ??
            'সাইন ইন সম্পন্ন হয়নি। আবার চেষ্টা করুন। Sign-in failed. Check your details and try again.',
        );
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function send() {
    if (!consent || (mode === 'activate' && !canActivate) || resendAt > Date.now()) return;
    const number = sentPhone || farmerPhone(phone);
    if (!number) {
      setMessage(invalidFarmerPhone);
      return;
    }
    const auth = firebaseAuth();
    captcha.current?.clear();
    captcha.current = new RecaptchaVerifier(auth, 'recaptcha', { size: 'normal' });
    setConfirmation(await signInWithPhoneNumber(auth, number, captcha.current));
    setSentPhone(number);
    setResendAt(Date.now() + CODE_RESEND_WAIT_MS);
    setCode('');
    setMessage('কোড পাঠানো হয়েছে · Verification code sent.');
  }

  async function verify() {
    if (
      !confirmation ||
      (mode === 'signup' && !name.trim()) ||
      (mode === 'activate' && !canActivate)
    )
      return;
    if (!/^\d{6}$/.test(code)) {
      setMessage(invalidFarmerCode);
      return;
    }
    const auth = firebaseAuth();
    try {
      const credential = await confirmation.confirm(code);
      setConfirmation(null);
      setCode('');
      const idToken = await credential.user.getIdToken(true);
      if (mode === 'signup')
        await api('/onboarding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken, displayName: name.trim(), locale: 'bn' }),
        });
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
        headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': await csrf() },
        body: JSON.stringify({ idToken }),
      });
      setProfile(await api('/me'));
      setActivationCode('');
      setSentPhone('');
      setResendAt(0);
    } finally {
      await signOut(auth);
    }
  }

  function selectMode(next: typeof mode) {
    captcha.current?.clear();
    captcha.current = null;
    setConfirmation(null);
    if (next !== mode) setActivationCode('');
    setMode(next);
    setSentPhone('');
    setCode('');
    setMessage('');
  }

  async function logout() {
    await api('/sessions/current', {
      method: 'DELETE',
      headers: { 'X-CSRF-Token': await csrf() },
    });
    setProfile(null);
    setCode('');
    setPhone('');
    setName('');
    setConsent(false);
    selectMode('login');
  }

  const roles = profile?.memberships.map((membership) => membership.role) ?? [];
  const administrator = roles.includes('ADMIN');
  const financeStaff = roles.includes('BANK_STAFF') || roles.includes('INSURER_STAFF');
  const roleMeta = resolveLiveRoleMeta(profile);
  const roleLabel = formatLiveRoleLabel(roleMeta, profile?.locale);
  const roleSubtitle = formatLiveRoleSubtitle(roleMeta, profile?.locale);

  // Signed-in My Account & Verified Workspaces Hub (unified AppShell styling, zero duplicate links)
  if (!checking && profile) {
    const initial = (profile.displayName.trim() || 'P').slice(0, 1).toUpperCase();
    const avatarSrc =
      roleMeta.key === 'vet'
        ? '/images/vet-avatar-1.png'
        : roleMeta.key === 'farmer'
          ? '/images/farmer-avatar.png'
          : null;
    const activeLocale = profile.locale === 'en' ? 'en' : 'bn';
    const isEn = activeLocale === 'en';
    const switchHubLocale = async (nextLocale: 'bn' | 'en') => {
      if (busy || activeLocale === nextLocale || !profile.profileTag) return;
      await act(async () => {
        const updated = (await api('/me', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': await csrf(),
            'Idempotency-Key': crypto.randomUUID(),
            'If-Match': String(profile.profileTag),
          },
          body: JSON.stringify({
            displayName: profile.displayName,
            locale: nextLocale,
          }),
        })) as Profile;
        setProfile(updated);
      });
    };

    return (
      <div className="palito-workspace min-h-dvh flex flex-col lg:flex-row bg-[#F8FAFC] text-[#1F2937]">
        {/* Left Sidebar (aligned with WorkspaceLayout; no Staff sign-in clutter for signed-in users) */}
        <aside className="w-full lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] bg-white flex flex-col justify-between lg:h-dvh lg:self-start lg:sticky lg:top-0">
          <div className="px-3 py-2.5 sm:px-4 lg:p-5 flex flex-col gap-2.5 lg:gap-5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <Image
                  unoptimized
                  src="/images/palito-mark.png"
                  alt="Palito"
                  width={36}
                  height={36}
                  className="h-9 w-9 shrink-0 rounded-[10px] bg-[#EBF4EE] p-1 object-contain"
                />
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-bold tracking-tight text-[#0A401E] leading-none truncate">
                    পালিতো · Palito
                  </div>
                  <div className="text-[11px] font-semibold text-[#15803D] mt-1 truncate">
                    {roleLabel}
                  </div>
                </div>
              </div>

              {/* Mobile quick language switch */}
              <div
                role="group"
                aria-label="Mobile account language"
                className="inline-flex lg:hidden rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5 shrink-0"
              >
                <button
                  type="button"
                  aria-pressed={activeLocale === 'bn'}
                  disabled={busy}
                  onClick={() => void switchHubLocale('bn')}
                  className={`min-h-11 rounded-[8px] px-2.5 text-xs font-bold cursor-pointer ${
                    activeLocale === 'bn'
                      ? 'bg-[#15803D] text-white shadow-2xs'
                      : 'text-[#475569]'
                  }`}
                >
                  বাংলা
                </button>
                <button
                  type="button"
                  aria-pressed={activeLocale === 'en'}
                  disabled={busy}
                  onClick={() => void switchHubLocale('en')}
                  className={`min-h-11 rounded-[8px] px-2.5 text-xs font-bold cursor-pointer ${
                    activeLocale === 'en'
                      ? 'bg-[#15803D] text-white shadow-2xs'
                      : 'text-[#475569]'
                  }`}
                >
                  EN
                </button>
              </div>
            </div>

            <nav
              aria-label="Account"
              className="grid grid-cols-2 gap-1.5 lg:flex lg:flex-col lg:gap-1"
            >
              <span
                aria-current="page"
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] border border-[#D8E9DE] bg-[#EBF4EE] px-2.5 py-2 text-xs sm:text-sm font-semibold text-[#0F602D]"
              >
                <WebIcon name="user" className="h-4 w-4 shrink-0 text-[#15803D]" />
                <span className="min-w-0 wrap-anywhere">
                  {isEn ? 'My account' : 'আমার অ্যাকাউন্ট · My account'}
                </span>
              </span>
              {administrator && (
                <Link
                  href="/identity/admin"
                  prefetch={false}
                  className="flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] border border-transparent px-2.5 py-2 text-xs sm:text-sm font-semibold text-[#475569] hover:bg-[#EBF4EE] hover:text-[#0F602D]"
                >
                  <WebIcon name="users" className="h-4 w-4 shrink-0 text-[#15803D]" />
                  <span className="min-w-0 wrap-anywhere">Identity administration</span>
                </Link>
              )}
              {!roles.length && (
                <Link
                  href="/identity/account"
                  prefetch={false}
                  className="flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] border border-transparent px-2.5 py-2 text-xs sm:text-sm font-semibold text-[#475569] hover:bg-[#EBF4EE] hover:text-[#0F602D]"
                >
                  <WebIcon name="shield-check" className="h-4 w-4 shrink-0 text-[#15803D]" />
                  <span className="min-w-0 wrap-anywhere">Account security</span>
                </Link>
              )}
            </nav>
          </div>

          <div className="hidden lg:flex flex-col gap-3 border-t border-[#E2E8F0] p-4 bg-[#F8FAFC]/80">
            <div className="flex items-center gap-3">
              {avatarSrc ? (
                <Image
                  unoptimized
                  src={avatarSrc}
                  alt=""
                  width={36}
                  height={36}
                  className="h-9 w-9 shrink-0 rounded-full object-cover border border-[#D8E9DE]"
                />
              ) : (
                <div
                  aria-hidden="true"
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#15803D] text-sm font-bold text-white"
                >
                  {initial}
                </div>
              )}
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#1F2937] truncate">
                  {profile.displayName}
                </div>
                <div className="text-xs text-[#64748B] truncate">{roleLabel}</div>
              </div>
            </div>
          </div>
        </aside>

        {/* Main Account Hub Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          <header className="hidden lg:flex sticky top-0 z-20 h-16 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-xs px-8 items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0F602D] truncate">{roleLabel}</div>
              <div className="text-xs text-[#64748B] truncate">{roleSubtitle}</div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              <Badge tone="success">
                <WebIcon name="activity" className="w-3.5 h-3.5" />
                Live Sync
              </Badge>
              <div
                role="group"
                aria-label="Account language"
                className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={activeLocale === 'bn'}
                  disabled={busy}
                  onClick={() => void switchHubLocale('bn')}
                  className={`min-h-11 rounded-[8px] px-3 text-xs font-bold cursor-pointer ${
                    activeLocale === 'bn'
                      ? 'bg-[#15803D] text-white shadow-2xs'
                      : 'text-[#475569] hover:text-[#0F602D]'
                  }`}
                >
                  বাংলা
                </button>
                <button
                  type="button"
                  aria-pressed={activeLocale === 'en'}
                  disabled={busy}
                  onClick={() => void switchHubLocale('en')}
                  className={`min-h-11 rounded-[8px] px-3 text-xs font-bold cursor-pointer ${
                    activeLocale === 'en'
                      ? 'bg-[#15803D] text-white shadow-2xs'
                      : 'text-[#475569] hover:text-[#0F602D]'
                  }`}
                >
                  EN
                </button>
              </div>
            </div>
          </header>

          <main className="identity-controls mx-auto w-full max-w-[1200px] flex-1 px-3 py-4 sm:px-6 sm:py-6 lg:px-8 lg:py-8 space-y-5">
            {/* Compact Account Hero */}
            <div className="rounded-[18px] border border-[#D8E9DE] bg-[#EBF4EE]/75 p-4 sm:p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-3.5 min-w-0">
                {avatarSrc ? (
                  <Image
                    unoptimized
                    src={avatarSrc}
                    alt=""
                    width={48}
                    height={48}
                    className="h-12 w-12 shrink-0 rounded-full object-cover border-2 border-[#15803D]/30"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[#15803D] text-lg font-bold text-white"
                  >
                    {initial}
                  </div>
                )}
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <h1 className="text-xl sm:text-2xl font-bold text-[#0A401E]">
                      পালিতো · My account
                    </h1>
                    <Badge tone="brand">{roleLabel}</Badge>
                  </div>
                  <p className="wrap-anywhere text-sm sm:text-base font-medium text-[#1F2937]">
                    {isEn ? 'Welcome' : 'স্বাগতম · Welcome'}, {profile.displayName}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void act(logout)}
              >
                <WebIcon name="close" className="h-4 w-4 shrink-0" />
                সাইন আউট · Sign out
              </button>
            </div>

            {/* Verified Workspaces Grid */}
            <section className="space-y-3">
              <h2 className="text-base font-bold text-[#1F2937]">
                {isEn
                  ? 'Your workspaces'
                  : 'আপনার কর্মক্ষেত্রসমূহ · Your workspaces'}
              </h2>
              <nav
                className="grid grid-cols-1 sm:grid-cols-2 gap-3"
                aria-label="Verified dashboards"
              >
                {(!roles.length ||
                  roles.includes('VET') ||
                  profile?.features?.alerts ||
                  profile?.features?.partnerships) && (
                  <Link
                    href="/care"
                    prefetch={false}
                    className="!flex !min-h-[72px] !items-center !justify-between !gap-3 !rounded-[16px] !border !border-[#E2E8F0] !bg-white !p-4 !text-left shadow-2xs hover:!border-[#15803D] hover:!bg-[#EBF4EE]/40"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#EBF4EE] text-[#15803D]">
                        <WebIcon name="stethoscope" className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 font-bold text-[#1F2937] wrap-anywhere">
                        খামার ও চিকিৎসা · Farm &amp; care
                      </span>
                    </span>
                    <WebIcon name="chevron-right" className="h-4 w-4 shrink-0 text-[#15803D]" />
                  </Link>
                )}

                {profile.features?.financeSandbox && (
                  <Link
                    href="/finance"
                    prefetch={false}
                    className="!flex !min-h-[72px] !items-center !justify-between !gap-3 !rounded-[16px] !border !border-[#E2E8F0] !bg-white !p-4 !text-left shadow-2xs hover:!border-[#15803D] hover:!bg-[#EBF4EE]/40"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#FFFBEB] text-[#92400E]">
                        <WebIcon name="landmark" className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 font-bold text-[#1F2937] wrap-anywhere">
                        {financeStaff
                          ? 'আর্থিক কর্মক্ষেত্র · Bank & insurance workspace'
                          : 'স্যান্ডবক্স ঋণ ও লেজার · Finance sandbox'}
                      </span>
                    </span>
                    <WebIcon name="chevron-right" className="h-4 w-4 shrink-0 text-[#15803D]" />
                  </Link>
                )}

                {administrator && (
                  <Link
                    href="/operations"
                    prefetch={false}
                    className="!flex !min-h-[72px] !items-center !justify-between !gap-3 !rounded-[16px] !border !border-[#E2E8F0] !bg-white !p-4 !text-left shadow-2xs hover:!border-[#15803D] hover:!bg-[#EBF4EE]/40"
                  >
                    <span className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#EBF4EE] text-[#15803D]">
                        <WebIcon name="shield-check" className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 font-bold text-[#1F2937] wrap-anywhere">
                        প্রশাসন · Administration dashboard
                      </span>
                    </span>
                    <WebIcon name="chevron-right" className="h-4 w-4 shrink-0 text-[#15803D]" />
                  </Link>
                )}

                <Link
                  href="/inbox"
                  prefetch={false}
                  className="!flex !min-h-[72px] !items-center !justify-between !gap-3 !rounded-[16px] !border !border-[#E2E8F0] !bg-white !p-4 !text-left shadow-2xs hover:!border-[#15803D] hover:!bg-[#EBF4EE]/40"
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] bg-[#EFF6FF] text-[#1D4ED8]">
                      <WebIcon name="bell" className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 font-bold text-[#1F2937] wrap-anywhere">
                      {isEn
                        ? 'Inbox & support'
                        : 'বিজ্ঞপ্তি ও সহায়তা · Inbox & support'}
                    </span>
                  </span>
                  <WebIcon name="chevron-right" className="h-4 w-4 shrink-0 text-[#15803D]" />
                </Link>
              </nav>
            </section>

            {/* Profile & Language Settings Card */}
            <div className="rounded-[18px] border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-2xs space-y-3">
              <ProfileSettings
                key={profile.userId}
                profile={profile}
                update={setProfile}
                busy={busy}
              />
            </div>

            {(busy || message) && (
              <p
                role="status"
                className="rounded-[12px] border border-[#D8E9DE] bg-white px-4 py-3 text-sm font-medium text-[#1F2937]"
              >
                {busy ? 'অপেক্ষা করুন · Please wait…' : message}
              </p>
            )}
          </main>
        </div>
      </div>
    );
  }

  // Signed-out / Loading State -> Institutional 2-Column Split Auth Shell
  return (
    <IdentityShell
      badge="নিরাপদ ফোন যাচাইকরণ · Verified Phone Sign-In"
      topNav={
        <nav className="flex flex-wrap items-center justify-end gap-2" aria-label="Account">
          <Link
            href="/identity/staff"
            prefetch={false}
            className="rounded-[10px] border border-[#E2E8F0] bg-white shadow-2xs"
          >
            <WebIcon name="shield-check" className="h-4 w-4 shrink-0" />
            Staff invitation / MFA sign-in
          </Link>
        </nav>
      }
    >
      <div className="space-y-1">
        <h1 className="text-2xl font-bold text-[#0A401E]">পালিতো · Palito sign-in</h1>
        <p className="text-sm text-[#64748B]">
          আপনার নিবন্ধিত বাংলাদেশি মোবাইল নম্বর যাচাই করে নিরাপদে প্রবেশ করুন।
        </p>
      </div>

      {checking ? (
        <p
          role="status"
          className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 text-sm font-medium text-[#475569]"
        >
          অপেক্ষা করুন · Checking sign-in…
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
              সংযোগ আবার পরীক্ষা · Retry connection
            </button>
          )}

          {!sentPhone && (
            <div
              className="grid grid-cols-1 sm:grid-cols-3 gap-2 rounded-[12px] bg-[#F8FAFC] p-1.5 border border-[#E2E8F0]"
              role="group"
              aria-label="Choose how to continue"
            >
              <button
                type="button"
                disabled={busy}
                aria-pressed={mode === 'login'}
                onClick={() => selectMode('login')}
              >
                সাইন ইন · Sign in
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={mode === 'activate'}
                onClick={() => selectMode('activate')}
              >
                অ্যাকাউন্ট সক্রিয় করুন · Activate existing account
              </button>
              <button
                type="button"
                disabled={busy}
                aria-pressed={mode === 'signup'}
                onClick={() => selectMode('signup')}
              >
                অ্যাকাউন্ট তৈরি করুন · Create account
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
                নাম · Name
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
                  অ্যাক্টিভেশন কোড · Activation code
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
                    সহায়তা টিম থেকে প্রাপ্ত ৬৪ অক্ষরের কোড · 64-character code from Palito support.
                  </p>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setShowActivationCode((open) => !open)}
                  >
                    {showActivationCode ? 'লুকান · Hide' : 'দেখান · Show'}
                  </button>
                </div>
              </div>
            )}
            {sentPhone ? (
              <div className="rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/60 px-4 py-3 text-sm font-semibold text-[#0F602D]">
                কোড পাঠানো হয়েছে · Code sent to {sentPhone}
              </div>
            ) : (
              <>
                <label className="block">
                  ফোন · Phone (+880)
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
                    যাচাইয়ের এসএমএস পেতে সম্মত · I agree to receive a verification SMS.
                  </span>
                </label>
              </>
            )}

            <div id="recaptcha" className="max-w-full overflow-auto" />

            {sentPhone ? (
              <>
                <label className="block">
                  কোড · Code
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
                    যাচাই করুন · Verify
                  </button>
                  <button
                    type="button"
                    disabled={busy || !!resendAt}
                    onClick={() => void act(send)}
                  >
                    আবার কোড পাঠান · Resend code
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => selectMode(mode)}
                  >
                    নম্বর বদলান · Change phone number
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
                কোড পাঠান · Send code
              </button>
            )}
            {!!resendAt && (
              <p className="text-xs sm:text-sm text-[#64748B]">
                এক মিনিট পর আবার কোড পাঠাতে পারবেন · You can resend one minute after the last code.
              </p>
            )}
          </form>
        </>
      )}

      {(busy || message) && (
        <p
          role="status"
          className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] px-4 py-3 text-sm font-medium text-[#1F2937]"
        >
          {busy ? 'অপেক্ষা করুন · Please wait…' : message}
        </p>
      )}
    </IdentityShell>
  );
}
