'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import {
  resolveDefaultWorkspaceHref,
  workspaceLinks,
  type WorkspaceArea,
  type WorkspaceNavProfile,
} from '@palito/shared/workspace-navigation';
import {
  formatLiveRoleLabel,
  formatLiveRoleSubtitle,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';
import { normalizeLocale, t } from '@palito/shared/i18n';
import { Badge, WebIcon, type IconName } from '@/components/ui';
import { AiAssistantDrawer } from './ai-assistant-drawer';
import {
  PersistentShellProvider,
  useWorkspaceSession,
} from './workspace-session';

const workspaceIcons: Record<WorkspaceArea, IconName> = {
  care: 'stethoscope',
  finance: 'landmark',
  operations: 'shield-check',
  inbox: 'bell',
};

export function PersistentWorkspaceShell({
  overrideProfile,
  children,
}: {
  overrideProfile?: WorkspaceNavProfile | null;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const session = useWorkspaceSession();
  const profile = overrideProfile ?? session.profile;
  const locale = profile ? normalizeLocale(profile.locale) : session.locale;
  const paused = session.paused;
  const shellBusy = session.shellBusy;
  const [aiOpen, setAiOpen] = useState(false);

  const links = workspaceLinks(profile);
  const admin = profile?.memberships.some((member) => member.role === 'ADMIN');
  const roleMeta = resolveLiveRoleMeta(profile);
  const aiEnabled =
    roleMeta.key === 'farmer' && !!session.profile?.features?.aiChat;
  const roleLabel = formatLiveRoleLabel(roleMeta, locale);
  const roleSubtitle = formatLiveRoleSubtitle(roleMeta, locale);
  const initial = (profile?.displayName?.trim() || 'P').slice(0, 1).toUpperCase();
  const avatarSrc =
    roleMeta.key === 'vet'
      ? '/images/vet-avatar-1.png'
      : roleMeta.key === 'farmer'
        ? '/images/farmer-avatar.png'
        : null;
  const brandName = t(locale, 'পালিতো', 'Palito');
  const homeHref = resolveDefaultWorkspaceHref(profile);
  const isProfileRoute =
    pathname === '/profile' || pathname === '/identity/account';
  const isIdentityAdminRoute = pathname === '/identity/admin';

  const isAreaActive = (area: WorkspaceArea) => {
    if (area === 'care') return pathname === '/care';
    if (area === 'finance') return pathname === '/finance';
    if (area === 'operations') return pathname === '/operations';
    if (area === 'inbox') return pathname === '/inbox';
    return false;
  };

  return (
    <PersistentShellProvider>
      <div className="palito-workspace min-h-dvh flex flex-col lg:flex-row bg-[#F8FAFC] text-[#1F2937]">
        {/* Persistent Left Desktop Sidebar (Compact Header + 2-Col Nav on Mobile) */}
        <aside className="w-full lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] bg-white flex flex-col justify-between lg:h-dvh lg:self-start lg:sticky lg:top-0">
          <div className="px-3 py-2.5 sm:px-4 lg:p-5 flex flex-col gap-2.5 lg:gap-5">
            {/* Brand Header */}
            <div className="flex items-center justify-between gap-2">
              <Link
                href={homeHref}
                aria-label={brandName}
                className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl py-1 focus-visible:outline-2 focus-visible:outline-[#15803D]"
              >
                <Image
                  unoptimized
                  src="/images/palito-mark.png"
                  alt=""
                  width={36}
                  height={36}
                  className="h-9 w-9 shrink-0 rounded-[10px] bg-[#EBF4EE] p-1 object-contain"
                />
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-bold tracking-tight text-[#0A401E] leading-none truncate">
                    {brandName}
                  </div>
                  {profile && (
                    <div className="text-[11px] font-semibold text-[#15803D] mt-1 truncate">
                      {roleLabel}
                    </div>
                  )}
                </div>
              </Link>

              {/* Mobile Quick Controls: AI + Profile + Language + Sign Out */}
              {profile && (
                <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                  {aiEnabled && (
                    <button
                      type="button"
                      aria-label={t(locale, 'এআই সহায়ক', 'AI Assistant')}
                      disabled={shellBusy || paused}
                      onClick={() => setAiOpen(true)}
                      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-[#15803D] bg-[#EBF4EE] px-2 text-xs font-bold text-[#0F602D] cursor-pointer disabled:opacity-50"
                    >
                      <WebIcon name="stethoscope" className="h-4 w-4 shrink-0" />
                    </button>
                  )}
                  <Link
                    href="/profile"
                    aria-label={t(locale, 'আমার প্রোফাইল', 'My profile')}
                    aria-current={isProfileRoute ? 'page' : undefined}
                    className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border px-2 text-xs font-semibold ${
                      isProfileRoute
                        ? 'border-[#15803D] bg-[#EBF4EE] text-[#0F602D]'
                        : 'border-[#E2E8F0] bg-white text-[#475569]'
                    }`}
                  >
                    <WebIcon name="user" className="h-4 w-4 shrink-0" />
                  </Link>
                  <div
                    role="group"
                    aria-label={t(locale, 'ভাষা নির্বাচন', 'Workspace language')}
                    className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                  >
                    <button
                      type="button"
                      aria-pressed={locale === 'bn'}
                      disabled={shellBusy || paused}
                      onClick={() => void session.switchLocale('bn')}
                      className={`min-h-11 rounded-[8px] px-2 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                        locale === 'bn'
                          ? 'bg-[#15803D] text-white shadow-2xs'
                          : 'text-[#475569]'
                      }`}
                    >
                      বাং
                    </button>
                    <button
                      type="button"
                      aria-pressed={locale === 'en'}
                      disabled={shellBusy || paused}
                      onClick={() => void session.switchLocale('en')}
                      className={`min-h-11 rounded-[8px] px-2 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                        locale === 'en'
                          ? 'bg-[#15803D] text-white shadow-2xs'
                          : 'text-[#475569]'
                      }`}
                    >
                      EN
                    </button>
                  </div>
                  <button
                    type="button"
                    aria-label={t(locale, 'সাইন আউট', 'Sign out')}
                    disabled={shellBusy}
                    onClick={() => void session.signOut()}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-[#E2E8F0] bg-white px-2 text-xs font-semibold text-[#475569] hover:border-[#FECDD3] hover:bg-[#FFF1F2] hover:text-[#BE123C] cursor-pointer disabled:opacity-50"
                  >
                    <WebIcon name="close" className="h-4 w-4 shrink-0" />
                  </button>
                </div>
              )}
            </div>

            {/* Primary Role-Scoped Navigation (Zero "Sign-in & account" clutter when signed in) */}
            <nav
              aria-label={t(locale, 'কর্মক্ষেত্র নেভিগেশন', 'Palito workspaces')}
              className="grid grid-cols-2 gap-1.5 lg:flex lg:flex-col lg:gap-1"
            >
              {links.map((link) => {
                const active = isAreaActive(link.area);
                return (
                  <Link
                    key={link.area}
                    href={link.href}
                    aria-current={active ? 'page' : undefined}
                    className={`flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] border px-3 py-2 text-xs sm:text-sm font-semibold leading-snug transition-colors ${
                      active
                        ? 'border-[#D8E9DE] bg-[#EBF4EE] text-[#0F602D]'
                        : 'border-transparent text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]'
                    }`}
                  >
                    <WebIcon
                      name={workspaceIcons[link.area]}
                      className={`h-4 w-4 shrink-0 ${active ? 'text-[#15803D]' : 'text-[#64748B]'}`}
                    />
                    <span className="min-w-0 wrap-anywhere">{link.label}</span>
                  </Link>
                );
              })}

              {admin && (
                <Link
                  href="/identity/admin"
                  aria-current={isIdentityAdminRoute ? 'page' : undefined}
                  className={`flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] border px-3 py-2 text-xs sm:text-sm font-semibold leading-snug transition-colors ${
                    isIdentityAdminRoute
                      ? 'border-[#D8E9DE] bg-[#EBF4EE] text-[#0F602D]'
                      : 'border-transparent text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]'
                  }`}
                >
                  <WebIcon
                    name="users"
                    className={`h-4 w-4 shrink-0 ${isIdentityAdminRoute ? 'text-[#15803D]' : 'text-[#64748B]'}`}
                  />
                  <span className="min-w-0 wrap-anywhere">
                    {t(locale, 'স্টাফ ও অ্যাক্সেস প্রশাসন', 'Staff & Access Admin')}
                  </span>
                </Link>
              )}

              {!profile && session.checked && (
                <>
                  <Link
                    href="/identity"
                    className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] border border-transparent px-3 py-2 text-xs sm:text-sm font-semibold leading-snug text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]"
                  >
                    <WebIcon name="user" className="h-4 w-4 shrink-0 text-[#64748B]" />
                    <span className="min-w-0 wrap-anywhere">
                      {t(locale, 'খামারি সাইন ইন', 'Farmer Sign In')}
                    </span>
                  </Link>
                  <Link
                    href="/identity/staff"
                    className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] border border-transparent px-3 py-2 text-xs sm:text-sm font-semibold leading-snug text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]"
                  >
                    <WebIcon name="shield-check" className="h-4 w-4 shrink-0 text-[#64748B]" />
                    <span className="min-w-0 wrap-anywhere">
                      {t(locale, 'স্টাফ সাইন ইন', 'Staff MFA Sign In')}
                    </span>
                  </Link>
                </>
              )}
            </nav>
          </div>

          {/* Interactive Bottom-Left User Profile Card + Working Sign Out */}
          {profile && (
            <div className="hidden lg:flex flex-col gap-2.5 border-t border-[#E2E8F0] p-3.5 bg-[#F8FAFC]/80">
              <Link
                href="/profile"
                aria-current={isProfileRoute ? 'page' : undefined}
                aria-label={t(
                  locale,
                  `${profile.displayName} — প্রোফাইল ও নিরাপত্তা সেটিংস`,
                  `${profile.displayName} — Profile & security settings`,
                )}
                className={`group flex min-h-12 items-center gap-2.5 rounded-[12px] border p-2 transition-colors ${
                  isProfileRoute
                    ? 'border-[#15803D] bg-[#EBF4EE] text-[#0A401E]'
                    : 'border-transparent bg-white hover:border-[#D8E9DE] hover:bg-[#EBF4EE]/50'
                }`}
              >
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
                  <div className="text-xs text-[#64748B] truncate">
                    {roleLabel} · {t(locale, 'প্রোফাইল', 'Profile')}
                  </div>
                </div>
                <WebIcon
                  name="chevron-right"
                  className="h-4 w-4 shrink-0 text-[#94A3B8] group-hover:text-[#15803D]"
                />
              </Link>

              <div className="flex items-center justify-between gap-2 px-1 text-xs text-[#64748B]">
                <span className="inline-flex items-center gap-1.5 font-medium">
                  <span
                    aria-hidden="true"
                    className={`h-2 w-2 rounded-full ${paused ? 'bg-[#D97706]' : 'bg-[#15803D]'}`}
                  />
                  {paused
                    ? t(locale, 'সংযোগ বিরতি', 'Paused')
                    : t(locale, 'লাইভ সিঙ্ক', 'Live sync')}
                </span>
                <button
                  type="button"
                  disabled={shellBusy}
                  onClick={() => void session.signOut()}
                  className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#475569] hover:border-[#FECDD3] hover:bg-[#FFF1F2] hover:text-[#BE123C] cursor-pointer disabled:opacity-50"
                >
                  <WebIcon name="close" className="h-3.5 w-3.5 shrink-0" />
                  <span>{t(locale, 'সাইন আউট', 'Sign out')}</span>
                </button>
              </div>
            </div>
          )}
        </aside>

        {/* Main Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Persistent Desktop Top Bar */}
          <header className="hidden lg:flex sticky top-0 z-20 h-16 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-xs px-8 items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#0F602D] truncate">
                {profile ? roleLabel : brandName}
              </div>
              <div className="text-xs text-[#64748B] truncate">
                {roleSubtitle}
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              {profile && aiEnabled && (
                <button
                  type="button"
                  disabled={shellBusy || paused}
                  onClick={() => setAiOpen(true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#15803D] bg-[#EBF4EE] px-3.5 text-xs font-bold text-[#0F602D] hover:bg-[#DCFCE7] cursor-pointer transition-colors disabled:opacity-50"
                >
                  <WebIcon name="stethoscope" className="w-4 h-4 shrink-0 text-[#15803D]" />
                  <span>{t(locale, 'এআই সহায়ক', 'AI Assistant')}</span>
                </button>
              )}
              <Badge tone={paused ? 'warning' : 'success'}>
                <WebIcon
                  name={paused ? 'alert' : 'activity'}
                  className="w-3.5 h-3.5"
                />
                {paused
                  ? t(locale, 'অফলাইন · বিরতি', 'Offline · Paused')
                  : t(locale, 'লাইভ সিঙ্ক', 'Live Sync')}
              </Badge>
              {profile && (
                <div
                  role="group"
                  aria-label={t(locale, 'ভাষা নির্বাচন', 'Workspace language')}
                  className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={locale === 'bn'}
                    disabled={shellBusy || paused}
                    onClick={() => void session.switchLocale('bn')}
                    className={`min-h-11 rounded-[8px] px-3 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                      locale === 'bn'
                        ? 'bg-[#15803D] text-white shadow-2xs'
                        : 'text-[#475569] hover:text-[#0F602D]'
                    }`}
                  >
                    বাংলা
                  </button>
                  <button
                    type="button"
                    aria-pressed={locale === 'en'}
                    disabled={shellBusy || paused}
                    onClick={() => void session.switchLocale('en')}
                    className={`min-h-11 rounded-[8px] px-3 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                      locale === 'en'
                        ? 'bg-[#15803D] text-white shadow-2xs'
                        : 'text-[#475569] hover:text-[#0F602D]'
                    }`}
                  >
                    EN
                  </button>
                </div>
              )}
              {profile && (
                <Link
                  href="/inbox"
                  aria-label={t(locale, 'বিজ্ঞপ্তি দেখুন', 'Open notifications')}
                  className={`flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border transition-colors ${
                    pathname === '/inbox'
                      ? 'border-[#15803D] bg-[#EBF4EE] text-[#15803D]'
                      : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]'
                  }`}
                >
                  <WebIcon name="bell" className="w-4 h-4" />
                </Link>
              )}
            </div>
          </header>

          {/* Main Content Container (Full 1440px Canvas) */}
          <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-3 sm:px-6 sm:py-5 lg:px-8 lg:py-6 space-y-4 sm:space-y-5">
            {children}
          </main>
        </div>
      </div>

      {aiEnabled && (
        <AiAssistantDrawer
          open={aiOpen}
          onClose={() => setAiOpen(false)}
          profile={session.profile}
          locale={locale}
        />
      )}
    </PersistentShellProvider>
  );
}
