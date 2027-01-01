'use client';

import Image from 'next/image';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useState, type ReactNode } from 'react';
import {
  isSidebarItemActive,
  resolveDefaultWorkspaceHref,
  workspaceSidebarGroups,
  type SidebarNavGroup,
  type WorkspaceNavProfile,
} from '@palito/shared/workspace-navigation';
import {
  formatLiveRoleLabel,
  formatLiveRoleSubtitle,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';
import { normalizeLocale, t, type UiLocale } from '@palito/shared/i18n';
import { Badge, WebIcon } from '@/components/ui';
import { AiAssistantDrawer } from './ai-assistant-drawer';
import {
  PersistentShellProvider,
  useWorkspaceSession,
} from './workspace-session';

function SidebarGroupsNav({
  groups,
  pathname,
  locale,
  onNavigate,
}: {
  groups: SidebarNavGroup[];
  pathname: string;
  locale: UiLocale;
  onNavigate?: () => void;
}) {
  const searchParams = useSearchParams();
  return (
    <nav
      aria-label={t(locale, 'কর্মক্ষেত্র নেভিগেশন', 'Palito workspaces')}
      className="flex flex-col gap-4"
    >
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <div className="px-2.5 text-[11px] font-bold tracking-wider uppercase text-[#61706D]">
            {group.label}
          </div>
          {group.items.map((item) => {
            const active = isSidebarItemActive(item, pathname, searchParams);
            return (
              <Link
                key={item.id}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-10 min-w-0 items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-[13px] font-semibold leading-snug transition-colors ${
                  active
                    ? 'border-[#CCE0DB] bg-[#EDF5F3] text-[#0C302A]'
                    : 'border-transparent text-[#465451] hover:bg-[#F6F7F6] hover:text-[#17211F]'
                }`}
              >
                <WebIcon
                  name={item.icon}
                  className={`h-4 w-4 shrink-0 ${active ? 'text-[#1B5E52]' : 'text-[#61706D]'}`}
                />
                <span className="min-w-0 truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function SidebarGroupsFallback({
  groups,
  pathname,
  locale,
}: {
  groups: SidebarNavGroup[];
  pathname: string;
  locale: UiLocale;
}) {
  return (
    <nav
      aria-label={t(locale, 'কর্মক্ষেত্র নেভিগেশন', 'Palito workspaces')}
      className="flex flex-col gap-4"
    >
      {groups.map((group) => (
        <div key={group.id} className="flex flex-col gap-1">
          <div className="px-2.5 text-[11px] font-bold tracking-wider uppercase text-[#61706D]">
            {group.label}
          </div>
          {group.items.map((item) => {
            const active = isSidebarItemActive(item, pathname);
            return (
              <Link
                key={item.id}
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={`flex min-h-10 min-w-0 items-center gap-2.5 rounded-[10px] border px-2.5 py-2 text-[13px] font-semibold leading-snug transition-colors ${
                  active
                    ? 'border-[#CCE0DB] bg-[#EDF5F3] text-[#0C302A]'
                    : 'border-transparent text-[#465451] hover:bg-[#F6F7F6] hover:text-[#17211F]'
                }`}
              >
                <WebIcon
                  name={item.icon}
                  className={`h-4 w-4 shrink-0 ${active ? 'text-[#1B5E52]' : 'text-[#61706D]'}`}
                />
                <span className="min-w-0 truncate">{item.label}</span>
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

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
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const sidebarGroups = workspaceSidebarGroups(profile, 'web');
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

  return (
    <PersistentShellProvider>
      <div className="palito-workspace min-h-dvh flex flex-col lg:flex-row bg-[#F6F7F6] text-[#17211F]">
        {/* Persistent Left Desktop Sidebar (Compact Header + Slide-Over Drawer on < lg) */}
        <aside className="w-full lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-[#DDE3E1] bg-white flex flex-col justify-between lg:h-dvh lg:self-start lg:sticky lg:top-0">
          {/* Brand Header */}
          <div className="px-3 py-2.5 sm:px-4 lg:px-4 lg:pt-4 lg:pb-3 flex items-center justify-between gap-2 lg:border-b lg:border-[#EDF0EF]">
            <div className="flex min-w-0 items-center gap-2">
              {profile && (
                <button
                  type="button"
                  aria-label={t(locale, 'মেনু খুলুন', 'Open navigation menu')}
                  aria-expanded={mobileMenuOpen}
                  onClick={() => setMobileMenuOpen(true)}
                  className="inline-flex lg:hidden min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-[#DDE3E1] bg-[#F6F7F6] text-[#13483F] cursor-pointer"
                >
                  <WebIcon name="menu" className="h-5 w-5 shrink-0" />
                </button>
              )}
              <Link
                href={homeHref}
                aria-label={brandName}
                className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-xl py-1 focus-visible:outline-2 focus-visible:outline-[#1B5E52]"
              >
                <Image
                  unoptimized
                  src="/images/palito-mark.png"
                  alt=""
                  width={36}
                  height={36}
                  className="h-9 w-9 shrink-0 rounded-[10px] bg-[#EDF5F3] p-1 object-contain"
                />
                <div className="min-w-0">
                  <div className="text-base sm:text-lg font-bold tracking-tight text-[#0C302A] leading-none truncate">
                    {brandName}
                  </div>
                  {profile && (
                    <div className="text-[11px] font-semibold text-[#1B5E52] mt-1 truncate">
                      {roleLabel}
                    </div>
                  )}
                </div>
              </Link>
            </div>

            {/* Mobile Quick Controls: AI + Profile + Language + Sign Out */}
            {profile && (
              <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                {aiEnabled && (
                  <button
                    type="button"
                    aria-label={t(locale, 'এআই সহায়ক', 'AI Assistant')}
                    disabled={shellBusy || paused}
                    onClick={() => setAiOpen(true)}
                    className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-[#1B5E52] bg-[#EDF5F3] px-2 text-xs font-bold text-[#13483F] cursor-pointer disabled:opacity-50"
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
                      ? 'border-[#1B5E52] bg-[#EDF5F3] text-[#13483F]'
                      : 'border-[#DDE3E1] bg-white text-[#465451]'
                  }`}
                >
                  <WebIcon name="user" className="h-4 w-4 shrink-0" />
                </Link>
                <div
                  role="group"
                  aria-label={t(locale, 'ভাষা নির্বাচন', 'Workspace language')}
                  className="inline-flex rounded-[10px] border border-[#DDE3E1] bg-[#F6F7F6] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={locale === 'bn'}
                    disabled={shellBusy || paused}
                    onClick={() => void session.switchLocale('bn')}
                    className={`min-h-11 rounded-[8px] px-2 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                      locale === 'bn'
                        ? 'bg-[#1B5E52] text-white shadow-2xs'
                        : 'text-[#465451]'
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
                        ? 'bg-[#1B5E52] text-white shadow-2xs'
                        : 'text-[#465451]'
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
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-[#DDE3E1] bg-white px-2 text-xs font-semibold text-[#465451] hover:border-[#F5CCD3] hover:bg-[#FDF2F4] hover:text-[#B42336] cursor-pointer disabled:opacity-50"
                >
                  <WebIcon name="close" className="h-4 w-4 shrink-0" />
                </button>
              </div>
            )}
          </div>

          {/* Desktop Grouped Scrollable Navigation */}
          <div className="hidden lg:flex lg:flex-1 lg:flex-col lg:overflow-y-auto px-3 py-3.5">
            {profile ? (
              <Suspense
                fallback={
                  <SidebarGroupsFallback
                    groups={sidebarGroups}
                    pathname={pathname}
                    locale={locale}
                  />
                }
              >
                <SidebarGroupsNav
                  groups={sidebarGroups}
                  pathname={pathname}
                  locale={locale}
                />
              </Suspense>
            ) : (
              session.checked && (
                <nav
                  aria-label={t(locale, 'সাইন ইন', 'Sign in')}
                  className="flex flex-col gap-1"
                >
                  <Link
                    href="/identity"
                    className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] border border-transparent px-3 py-2 text-sm font-semibold text-[#465451] hover:bg-[#F6F7F6] hover:text-[#17211F]"
                  >
                    <WebIcon name="user" className="h-4 w-4 shrink-0 text-[#61706D]" />
                    <span className="min-w-0 truncate">
                      {t(locale, 'খামারি সাইন ইন', 'Farmer Sign In')}
                    </span>
                  </Link>
                  <Link
                    href="/identity/staff"
                    className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] border border-transparent px-3 py-2 text-sm font-semibold text-[#465451] hover:bg-[#F6F7F6] hover:text-[#17211F]"
                  >
                    <WebIcon name="shield-check" className="h-4 w-4 shrink-0 text-[#61706D]" />
                    <span className="min-w-0 truncate">
                      {t(locale, 'স্টাফ সাইন ইন', 'Staff Sign In')}
                    </span>
                  </Link>
                </nav>
              )
            )}
          </div>

          {/* Interactive Bottom-Left User Profile Card + Working Sign Out */}
          {profile && (
            <div className="hidden lg:flex flex-col gap-2 border-t border-[#DDE3E1] p-3 bg-[#F6F7F6]/80">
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
                    ? 'border-[#1B5E52] bg-[#EDF5F3] text-[#0C302A]'
                    : 'border-transparent bg-white hover:border-[#CCE0DB] hover:bg-[#EDF5F3]/50'
                }`}
              >
                {avatarSrc ? (
                  <Image
                    unoptimized
                    src={avatarSrc}
                    alt=""
                    width={36}
                    height={36}
                    className="h-9 w-9 shrink-0 rounded-full object-cover border border-[#CCE0DB]"
                  />
                ) : (
                  <div
                    aria-hidden="true"
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1B5E52] text-sm font-bold text-white"
                  >
                    {initial}
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-bold text-[#17211F] truncate">
                    {profile.displayName}
                  </div>
                  <div className="text-xs text-[#61706D] truncate">
                    {roleLabel} · {t(locale, 'প্রোফাইল', 'Profile')}
                  </div>
                </div>
                <WebIcon
                  name="chevron-right"
                  className="h-4 w-4 shrink-0 text-[#8F9D99] group-hover:text-[#1B5E52]"
                />
              </Link>

              <button
                type="button"
                disabled={shellBusy}
                onClick={() => void session.signOut()}
                className="inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-[10px] border border-[#DDE3E1] bg-white px-3 text-xs font-semibold text-[#465451] hover:border-[#F5CCD3] hover:bg-[#FDF2F4] hover:text-[#B42336] cursor-pointer disabled:opacity-50"
              >
                <WebIcon name="close" className="h-3.5 w-3.5 shrink-0" />
                <span>{t(locale, 'সাইন আউট', 'Sign out')}</span>
              </button>
            </div>
          )}
        </aside>

        {/* Mobile/Tablet Slide-Over Navigation Drawer (< lg) */}
        {profile && mobileMenuOpen && (
          <div
            className="fixed inset-0 z-50 flex lg:hidden"
            role="dialog"
            aria-modal="true"
            aria-label={t(locale, 'নেভিগেশন মেনু', 'Navigation menu')}
          >
            <div
              className="fixed inset-0 bg-[#0C302A]/40 backdrop-blur-[1px]"
              onClick={() => setMobileMenuOpen(false)}
            />
            <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white shadow-xl border-r border-[#DDE3E1]">
              <div className="flex items-center justify-between gap-2 border-b border-[#DDE3E1] px-4 py-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <Image
                    unoptimized
                    src="/images/palito-mark.png"
                    alt=""
                    width={32}
                    height={32}
                    className="h-8 w-8 shrink-0 rounded-[9px] bg-[#EDF5F3] p-1 object-contain"
                  />
                  <div className="min-w-0">
                    <div className="text-sm font-bold text-[#0C302A] truncate">
                      {brandName}
                    </div>
                    <div className="text-[11px] font-semibold text-[#1B5E52] truncate">
                      {roleLabel}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  aria-label={t(locale, 'মেনু বন্ধ করুন', 'Close navigation menu')}
                  onClick={() => setMobileMenuOpen(false)}
                  className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-[10px] border border-[#DDE3E1] bg-white text-[#465451] cursor-pointer"
                >
                  <WebIcon name="close" className="h-4 w-4" />
                </button>
              </div>
              <div className="flex-1 overflow-y-auto px-3 py-4">
                <Suspense
                  fallback={
                    <SidebarGroupsFallback
                      groups={sidebarGroups}
                      pathname={pathname}
                      locale={locale}
                    />
                  }
                >
                  <SidebarGroupsNav
                    groups={sidebarGroups}
                    pathname={pathname}
                    locale={locale}
                    onNavigate={() => setMobileMenuOpen(false)}
                  />
                </Suspense>
              </div>
            </div>
          </div>
        )}

        {/* Main Column */}
        <div className="flex-1 min-w-0 flex flex-col">
          {/* Persistent Desktop Top Bar */}
          <header className="hidden lg:flex sticky top-0 z-20 h-16 border-b border-[#DDE3E1] bg-white/95 backdrop-blur-xs px-8 items-center justify-between gap-4">
            <div className="min-w-0">
              <div className="text-sm font-bold text-[#13483F] truncate">
                {profile ? roleLabel : brandName}
              </div>
              <div className="text-xs text-[#61706D] truncate">
                {roleSubtitle}
              </div>
            </div>
            <div className="flex items-center gap-2.5 shrink-0">
              {profile && aiEnabled && (
                <button
                  type="button"
                  disabled={shellBusy || paused}
                  onClick={() => setAiOpen(true)}
                  className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#1B5E52] bg-[#EDF5F3] px-3.5 text-xs font-bold text-[#13483F] hover:bg-[#DCECE8] cursor-pointer transition-colors disabled:opacity-50"
                >
                  <WebIcon name="stethoscope" className="w-4 h-4 shrink-0 text-[#1B5E52]" />
                  <span>{t(locale, 'এআই সহায়ক', 'AI Assistant')}</span>
                </button>
              )}
              <Badge tone={paused ? 'warning' : 'success'}>
                <WebIcon
                  name={paused ? 'alert' : 'activity'}
                  className="w-3.5 h-3.5"
                />
                {paused
                  ? t(locale, 'সংযোগ বিচ্ছিন্ন', 'Reconnecting…')
                  : t(locale, 'সংযুক্ত', 'Connected')}
              </Badge>
              {profile && (
                <div
                  role="group"
                  aria-label={t(locale, 'ভাষা নির্বাচন', 'Workspace language')}
                  className="inline-flex rounded-[10px] border border-[#DDE3E1] bg-[#F6F7F6] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={locale === 'bn'}
                    disabled={shellBusy || paused}
                    onClick={() => void session.switchLocale('bn')}
                    className={`min-h-11 rounded-[8px] px-3 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                      locale === 'bn'
                        ? 'bg-[#1B5E52] text-white shadow-2xs'
                        : 'text-[#465451] hover:text-[#13483F]'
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
                        ? 'bg-[#1B5E52] text-white shadow-2xs'
                        : 'text-[#465451] hover:text-[#13483F]'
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
                      ? 'border-[#1B5E52] bg-[#EDF5F3] text-[#1B5E52]'
                      : 'border-[#DDE3E1] bg-white text-[#465451] hover:bg-[#F6F7F6] hover:text-[#17211F]'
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
