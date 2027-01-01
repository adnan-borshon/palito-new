'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import {
  signInWithPhoneNumber,
  PhoneAuthProvider,
  RecaptchaVerifier,
  updatePhoneNumber,
  signOut,
} from 'firebase/auth';
import { api, csrf, firebaseAuth } from '@/lib/firebase';
import {
  AccountJourney,
  accountControls,
  accountView,
  getAccountLabels,
  type AccountProvider,
} from '@palito/shared/account-security';
import { localizeText, t, type UiLocale } from '@palito/shared/i18n';
import { Button, WebIcon } from '@/components/ui';

function createAccountProvider() {
  let captcha: RecaptchaVerifier | undefined;
  let verifiedUid: string | undefined;
  function cleanup() {
    captcha?.clear();
    captcha = undefined;
  }
  function verifier() {
    cleanup();
    captcha = new RecaptchaVerifier(firebaseAuth(), 'account-recaptcha', {
      size: 'normal',
    });
    return captcha;
  }
  function current() {
    const user = firebaseAuth().currentUser;
    if (!user || verifiedUid !== user.uid) throw new Error('Session changed');
    return user;
  }
  async function post(path: string, body: object) {
    await api(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': await csrf(),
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
      await post('/me/contact-check', {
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
        if (user.uid !== uid) throw new Error('Session changed');
        await updatePhoneNumber(user, PhoneAuthProvider.credential(id, code));
      };
    },
    async sync() {
      const idToken = await current().getIdToken(true);
      await api('/me/verified-contact', {
        credentials: 'omit',
        method: 'POST',
        headers: {
          Authorization: `Bearer ${idToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ idToken }),
      });
    },
    async revoke() {
      await post('/sessions/revoke-all', {
        idToken: await current().getIdToken(true),
      });
    },
    recover: () => post('/me/recovery-requests', { kind: 'PHONE_CHANGE' }),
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

export function AccountSecurityPanel({
  locale,
  signedIn = true,
  isStaff = false,
}: {
  locale: UiLocale;
  signedIn?: boolean;
  isStaff?: boolean;
}) {
  const [access] = useState(createAccountProvider);
  const [view, setView] = useState(accountView);
  const [journey] = useState(() => new AccountJourney(access.provider, setView));
  const heading = useRef<HTMLHeadingElement>(null);
  const { step, busy } = view;
  const labels = getAccountLabels(locale);
  const { field, otp, prompt, submit } = accountControls(view, locale);

  useEffect(() => {
    heading.current?.focus();
    return access.cleanup;
  }, [access, step]);

  const securityStage =
    step === 'home' || step === 'existing' || step === 'proof'
      ? 0
      : step === 'done'
        ? 2
        : 1;

  const steps =
    locale === 'bn'
      ? ['১. ফোন যাচাই', '২. নিরাপত্তা কাজ', '৩. সম্পন্ন']
      : ['1. Verify phone', '2. Security action', '3. Complete'];

  if (signedIn && isStaff) {
    return (
      <div className="space-y-4">
        <div className="flex items-start gap-3 rounded-[14px] border border-[#CCE0DB] bg-[#EDF5F3]/60 p-4">
          <WebIcon name="shield-check" className="mt-0.5 h-5 w-5 shrink-0 text-[#1B5E52]" />
          <div className="space-y-1 text-sm text-[#17211F]">
            <p className="font-bold text-[#0C302A]">
              {t(locale, 'প্রাতিষ্ঠানিক অ্যাকাউন্ট নিরাপত্তা', 'Organization Account Security')}
            </p>
            <p className="text-[#465451]">
              {t(
                locale,
                'স্টাফ অ্যাকাউন্টের পাসওয়ার্ড, নিরাপত্তা যাচাই এবং অ্যাকাউন্ট পুনরুদ্ধার স্টাফ নিরাপত্তা পোর্টাল থেকে পরিচালিত হয়।',
                'Staff password resets, verification settings, and account recovery are managed through the Staff Security portal.',
              )}
            </p>
          </div>
        </div>
        <Link
          href="/identity/staff"
          className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#CCE0DB] bg-white px-4 py-2 text-sm font-semibold text-[#13483F] hover:bg-[#EDF5F3]"
        >
          <WebIcon name="shield-check" className="h-4 w-4 shrink-0" />
          {t(locale, 'স্টাফ নিরাপত্তা ও পুনরুদ্ধার খুলুন', 'Open Staff Security & Recovery')}
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* 3-Step Indicator */}
      <div
        aria-label={t(locale, 'অ্যাকাউন্ট নিরাপত্তার ধাপ', 'Account security steps')}
        className="grid grid-cols-3 gap-1.5 rounded-[12px] border border-[#DDE3E1] bg-[#F6F7F6] p-1.5"
      >
        {steps.map((label, index) => (
          <span
            key={label}
            className={`rounded-[8px] px-2 py-2 text-center text-xs font-semibold ${
              index === securityStage
                ? 'bg-[#1B5E52] text-white shadow-2xs'
                : index < securityStage
                  ? 'bg-[#EDF5F3] text-[#13483F]'
                  : 'text-[#61706D]'
            }`}
          >
            {label}
          </span>
        ))}
      </div>

      <h2
        tabIndex={-1}
        ref={heading}
        className="text-lg sm:text-xl font-bold text-[#0C302A]"
      >
        {labels[step]}
      </h2>

      {step === 'home' && (
        <div className="space-y-4">
          <p className="text-sm text-[#465451]">
            {t(
              locale,
              'ফোন নম্বর পরিবর্তন করতে অথবা সব ডিভাইস থেকে সাইন আউট করতে আগে আপনার বর্তমান নম্বরটি যাচাই করুন।',
              'Verify your current phone number to change it or sign out on all devices.',
            )}
          </p>
          <div className="flex flex-wrap gap-3">
            <Button
              variant="primary"
              icon="shield-check"
              className="min-h-11"
              disabled={busy}
              onClick={() => journey.choose('existing')}
            >
              {t(locale, 'বর্তমান ফোন যাচাই করুন', 'Verify existing phone')}
            </Button>
            <Button
              variant="outline"
              icon="help-circle"
              className="min-h-11"
              disabled={busy}
              onClick={() => journey.choose('recover')}
            >
              {t(
                locale,
                'সহায়তা টিমের মাধ্যমে ফোন পুনরুদ্ধার',
                'Request assisted phone recovery',
              )}
            </Button>
          </div>
          {!signedIn && (
            <nav
              aria-label={t(locale, 'স্টাফ নিরাপত্তা', 'Staff security')}
              className="border-t border-[#DDE3E1] pt-3"
            >
              <Link
                href="/identity/staff"
                className="text-sm font-semibold text-[#13483F] hover:underline"
              >
                {t(
                  locale,
                  'স্টাফ সাইন ইন ও এমএফএ পুনরুদ্ধার',
                  'Staff sign-in and MFA recovery',
                )}
              </Link>
            </nav>
          )}
        </div>
      )}

      {step === 'verified' && (
        <div className="flex flex-wrap gap-3">
          <Button
            variant="primary"
            icon="phone"
            className="min-h-11"
            disabled={busy}
            onClick={() => journey.choose('phone')}
          >
            {t(locale, 'ফোন নম্বর পরিবর্তন করুন', 'Change phone number')}
          </Button>
          <Button
            variant="danger"
            icon="close"
            className="min-h-11"
            disabled={busy}
            onClick={() => journey.choose('revoke')}
          >
            {t(locale, 'সব ডিভাইস থেকে সাইন আউট', 'Sign out all devices')}
          </Button>
        </div>
      )}

      {prompt && <p className="text-sm text-[#465451]">{prompt}</p>}

      {(busy || view.message) && (
        <p
          role="status"
          className="rounded-[12px] border border-[#CCE0DB] bg-[#EDF5F3]/50 px-4 py-3 text-sm font-medium text-[#17211F]"
        >
          {busy
            ? t(locale, 'অপেক্ষা করুন…', 'Please wait…')
            : localizeText(view.message, locale)}
        </p>
      )}

      <form
        method="POST"
        onSubmit={(event) => {
          event.preventDefault();
          void journey.submit();
        }}
        className="space-y-4"
      >
        {field && (
          <label className="block space-y-1.5 text-sm font-semibold text-[#17211F]">
            <span>{field}</span>
            <input
              key={step}
              disabled={busy}
              required
              value={view.input}
              onChange={(event) => journey.input(event.target.value)}
              type={otp ? 'text' : 'tel'}
              inputMode={otp ? 'numeric' : 'tel'}
              placeholder={otp ? '123456' : '+88017XXXXXXXX'}
              className={`block min-h-11 w-full rounded-[10px] border border-[#C5CECB] bg-white px-3.5 py-2.5 text-sm text-[#17211F] focus:border-[#1B5E52] ${
                otp ? 'font-mono text-base tracking-[0.25em]' : ''
              }`}
              maxLength={otp ? 6 : 24}
              autoComplete={otp ? 'one-time-code' : 'tel'}
            />
          </label>
        )}
        <div id="account-recaptcha" className="max-w-full overflow-auto" />
        <div className="flex flex-wrap gap-2.5">
          {submit && (
            <Button
              type="submit"
              variant="primary"
              className="min-h-11"
              disabled={busy}
            >
              {submit}
            </Button>
          )}
          {!['home', 'done', 'sync'].includes(step) && (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy}
              onClick={() => void journey.cancel()}
            >
              {t(locale, 'বাতিল', 'Cancel')}
            </Button>
          )}
        </div>
      </form>
    </div>
  );
}
