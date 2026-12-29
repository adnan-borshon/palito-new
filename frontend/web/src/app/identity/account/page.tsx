'use client';

import Link from 'next/link';
import { normalizeLocale, t } from '@palito/shared/i18n';
import { WebIcon } from '@/components/ui';
import { IdentityShell } from '@/components/identity-shell';
import { PersistentWorkspaceShell } from '@/features/persistent-shell';
import { AccountSecurityPanel } from '@/features/account-security-panel';
import { useWorkspaceSession } from '@/features/workspace-session';

export default function AccountSecurityPage() {
  const session = useWorkspaceSession();
  const profile = session.profile;
  const locale = profile ? normalizeLocale(profile.locale) : session.locale;
  const isStaff = (profile?.memberships.length ?? 0) > 0;

  // When signed in, keep Account Security seamlessly inside the Dashboard UI!
  if (profile) {
    return (
      <PersistentWorkspaceShell>
        <div className="space-y-5">
          <div className="rounded-[18px] border border-[#D8E9DE] bg-[#EBF4EE]/75 p-5 sm:p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <h1 className="text-xl sm:text-2xl font-bold text-[#0A401E]">
                {t(locale, 'অ্যাকাউন্ট নিরাপত্তা', 'Account Security')}
              </h1>
              <p className="text-xs sm:text-sm text-[#0F602D]">
                {t(
                  locale,
                  'আপনার নিবন্ধিত ফোন নম্বর পরিবর্তন করুন অথবা সব ডিভাইস থেকে সেশন বন্ধ করুন।',
                  'Manage your verified phone number, device sessions, and account recovery.',
                )}
              </p>
            </div>
            <Link
              href="/profile"
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#D8E9DE] bg-white px-4 py-2 text-sm font-semibold text-[#0F602D] hover:bg-[#EBF4EE]"
            >
              <WebIcon name="user" className="h-4 w-4 shrink-0" />
              {t(locale, 'প্রোফাইলে ফিরে যান', 'Back to Profile')}
            </Link>
          </div>

          <div className="max-w-2xl rounded-[16px] border border-[#E2E8F0] bg-white p-5 sm:p-6 shadow-2xs">
            <AccountSecurityPanel
              locale={locale}
              signedIn
              isStaff={isStaff}
            />
          </div>
        </div>
      </PersistentWorkspaceShell>
    );
  }

  // Signed-out public recovery fallback
  return (
    <IdentityShell
      badge={t(locale, 'অ্যাকাউন্ট নিরাপত্তা', 'Account Security')}
      topNav={
        <nav aria-label={t(locale, 'অ্যাকাউন্ট', 'Account')} className="flex flex-wrap gap-2">
          <Link
            href="/identity"
            className="rounded-[10px] border border-[#E2E8F0] bg-white shadow-2xs"
          >
            <WebIcon name="user" className="h-4 w-4 shrink-0" />
            {t(locale, 'সাইন ইনে ফিরে যান', 'Back to sign-in')}
          </Link>
        </nav>
      }
    >
      <AccountSecurityPanel locale={locale} signedIn={false} isStaff={false} />
    </IdentityShell>
  );
}
