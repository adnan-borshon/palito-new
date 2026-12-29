'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type ReactNode } from 'react';
import type {
  CareAction,
  CareCard,
  CareMetric,
} from '@palito/shared/care';
import {
  workspaceLinks,
  type WorkspaceArea,
  type WorkspaceNavProfile,
} from '@palito/shared/workspace-navigation';
import {
  classifyActionPresentation,
  classifyCardPresentation,
  formatLiveRoleLabel,
  formatLiveRoleSubtitle,
  resolveLiveRoleMeta,
  type PresentationTone,
} from '@palito/shared/workspace-presentation';
import { csrf } from '@/lib/csrf';
import {
  Badge,
  Button,
  KpiCard,
  WebIcon,
  type IconName,
} from '@/components/ui';

export type ShellArea = WorkspaceArea | 'account';

const workspaceIcons: Record<WorkspaceArea, IconName> = {
  care: 'stethoscope',
  finance: 'landmark',
  operations: 'shield-check',
  inbox: 'bell',
};

const iconBadgeTones: Record<PresentationTone, string> = {
  brand: 'bg-[#EBF4EE] text-[#15803D] border-[#D8E9DE]',
  success: 'bg-[#EBF4EE] text-[#15803D] border-[#D8E9DE]',
  neutral: 'bg-[#F8FAFC] text-[#475569] border-[#E2E8F0]',
  warning: 'bg-[#FFFBEB] text-[#92400E] border-[#FDE68A]',
  danger: 'bg-[#FFF1F2] text-[#BE123C] border-[#FECDD3]',
  info: 'bg-[#EFF6FF] text-[#1D4ED8] border-[#BFDBFE]',
};

export function WorkspaceLayout({
  area,
  profile,
  title,
  refresh,
  busy,
  paused = false,
  priorityActions,
  children,
}: {
  area: ShellArea;
  profile: WorkspaceNavProfile | null;
  title: string;
  refresh?: CareAction;
  busy: boolean;
  paused?: boolean;
  priorityActions?: readonly CareAction[];
  children: ReactNode;
}) {
  const router = useRouter();
  const [shellBusy, setShellBusy] = useState(false);
  const links = workspaceLinks(profile);
  const admin = profile?.memberships.some((member) => member.role === 'ADMIN');
  const roleMeta = resolveLiveRoleMeta(profile);
  const roleLabel = formatLiveRoleLabel(roleMeta, profile?.locale);
  const roleSubtitle = formatLiveRoleSubtitle(roleMeta, profile?.locale);
  const initial = (profile?.displayName?.trim() || 'P').slice(0, 1).toUpperCase();
  const avatarSrc =
    roleMeta.key === 'vet'
      ? '/images/vet-avatar-1.png'
      : roleMeta.key === 'farmer'
        ? '/images/farmer-avatar.png'
        : null;
  const activeLocale = profile?.locale === 'en' ? 'en' : 'bn';

  async function switchLocale(nextLocale: 'bn' | 'en') {
    if (!profile || shellBusy || paused || activeLocale === nextLocale) return;
    setShellBusy(true);
    try {
      const meResponse = await fetch('/api/v1/me', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!meResponse.ok) return;
      const me = (await meResponse.json()) as {
        displayName?: string;
        profileTag?: string | number;
      };
      if (me.profileTag === undefined || me.profileTag === null) return;
      const patch = await fetch('/api/v1/me', {
        method: 'PATCH',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': await csrf(),
          'Idempotency-Key': crypto.randomUUID(),
          'If-Match': String(me.profileTag),
        },
        body: JSON.stringify({
          displayName: me.displayName ?? profile.displayName,
          locale: nextLocale,
        }),
      });
      if (patch.ok) {
        refresh?.run();
      }
    } finally {
      setShellBusy(false);
    }
  }

  async function handleSignOut() {
    if (shellBusy) return;
    setShellBusy(true);
    try {
      await fetch('/api/v1/sessions/current', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': await csrf() },
      });
    } catch {
      // Navigate to sign-in even if the session already expired.
    } finally {
      setShellBusy(false);
      router.push('/identity');
    }
  }

  return (
    <div className="palito-workspace min-h-dvh flex flex-col lg:flex-row bg-[#F8FAFC] text-[#1F2937]">
      {/* Left Desktop Navigation Sidebar (Compact Header + 2-Col Nav on Mobile) */}
      <aside className="w-full lg:w-64 lg:shrink-0 border-b lg:border-b-0 lg:border-r border-[#E2E8F0] bg-white flex flex-col justify-between lg:h-dvh lg:self-start lg:sticky lg:top-0">
        <div className="px-3 py-2.5 sm:px-4 lg:p-5 flex flex-col gap-2.5 lg:gap-5">
          {/* Brand Header */}
          <div className="flex items-center justify-between gap-2">
            <Link
              href="/identity"
              prefetch={false}
              aria-label="পালিতো · Palito"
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
                  পালিতো · Palito
                </div>
                {profile && (
                  <div className="text-[11px] font-semibold text-[#15803D] mt-1 truncate">
                    {roleLabel}
                  </div>
                )}
              </div>
            </Link>
            {profile && (
              <div className="flex lg:hidden items-center gap-1.5 shrink-0">
                <div
                  role="group"
                  aria-label="Mobile workspace language"
                  className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
                >
                  <button
                    type="button"
                    aria-pressed={activeLocale === 'bn'}
                    disabled={shellBusy || paused}
                    onClick={() => void switchLocale('bn')}
                    className={`min-h-11 rounded-[8px] px-2 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                      activeLocale === 'bn'
                        ? 'bg-[#15803D] text-white shadow-2xs'
                        : 'text-[#475569]'
                    }`}
                  >
                    বাং
                  </button>
                  <button
                    type="button"
                    aria-pressed={activeLocale === 'en'}
                    disabled={shellBusy || paused}
                    onClick={() => void switchLocale('en')}
                    className={`min-h-11 rounded-[8px] px-2 text-xs font-bold cursor-pointer disabled:opacity-50 ${
                      activeLocale === 'en'
                        ? 'bg-[#15803D] text-white shadow-2xs'
                        : 'text-[#475569]'
                    }`}
                  >
                    EN
                  </button>
                </div>
                <button
                  type="button"
                  aria-label="Sign out"
                  disabled={shellBusy}
                  onClick={() => void handleSignOut()}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-[#E2E8F0] bg-white px-2 text-xs font-semibold text-[#475569] hover:border-[#FECDD3] hover:bg-[#FFF1F2] hover:text-[#BE123C] cursor-pointer disabled:opacity-50"
                >
                  <WebIcon name="close" className="h-4 w-4 shrink-0" />
                </button>
              </div>
            )}
          </div>

          {/* Primary Workspace Navigation (2-col wrap on narrow phones -> zero horizontal clip) */}
          <nav
            aria-label="Palito workspaces"
            className="grid grid-cols-2 gap-1.5 lg:flex lg:flex-col lg:gap-1"
          >
            {links.map((link) => {
              const active = area === link.area;
              return (
                <Link
                  key={link.area}
                  href={link.href}
                  prefetch={false}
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
            <Link
              href="/identity"
              prefetch={false}
              aria-current={area === 'account' ? 'page' : undefined}
              className={`flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] border px-3 py-2 text-xs sm:text-sm font-semibold leading-snug transition-colors ${
                area === 'account'
                  ? 'border-[#D8E9DE] bg-[#EBF4EE] text-[#0F602D]'
                  : 'border-transparent text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]'
              }`}
            >
              <WebIcon
                name="user"
                className={`h-4 w-4 shrink-0 ${area === 'account' ? 'text-[#15803D]' : 'text-[#64748B]'}`}
              />
              <span className="min-w-0 wrap-anywhere">Sign-in &amp; account</span>
            </Link>
            {!profile && (
              <Link
                href="/identity/staff"
                prefetch={false}
                className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] border border-transparent px-3 py-2 text-xs sm:text-sm font-semibold leading-snug text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]"
              >
                <WebIcon name="shield-check" className="h-4 w-4 shrink-0 text-[#64748B]" />
                <span className="min-w-0 wrap-anywhere">Staff MFA sign-in</span>
              </Link>
            )}
            {admin && (
              <Link
                href="/identity/admin"
                prefetch={false}
                className="flex min-h-11 min-w-0 items-center gap-2.5 rounded-[10px] border border-transparent px-3 py-2 text-xs sm:text-sm font-semibold leading-snug text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]"
              >
                <WebIcon name="users" className="h-4 w-4 shrink-0 text-[#64748B]" />
                <span className="min-w-0 wrap-anywhere">Identity administration</span>
              </Link>
            )}
          </nav>
        </div>

        {/* Bottom Desktop Account Card (Matching Pre-Nov 29 AppShell) */}
        {profile && (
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
            <div className="flex items-center justify-between gap-2 text-xs text-[#64748B]">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span
                  aria-hidden="true"
                  className={`h-2 w-2 rounded-full ${paused ? 'bg-[#D97706]' : 'bg-[#15803D]'}`}
                />
                {paused ? 'Paused' : 'Live sync'}
              </span>
              <button
                type="button"
                disabled={shellBusy}
                onClick={() => void handleSignOut()}
                className="inline-flex min-h-11 items-center gap-1.5 rounded-[10px] border border-[#E2E8F0] bg-white px-2.5 text-xs font-semibold text-[#475569] hover:border-[#FECDD3] hover:bg-[#FFF1F2] hover:text-[#BE123C] cursor-pointer disabled:opacity-50"
              >
                <WebIcon name="close" className="h-3.5 w-3.5 shrink-0" />
                <span>Sign out</span>
              </button>
            </div>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Sticky Top Context Bar (Matching Pre-Nov 29 AppShell) */}
        <header className="hidden lg:flex sticky top-0 z-20 h-16 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-xs px-8 items-center justify-between gap-4">
          <div className="min-w-0">
            <div className="text-sm font-bold text-[#0F602D] truncate">
              {profile ? roleLabel : 'পালিতো · Palito'}
            </div>
            <div className="text-xs text-[#64748B] truncate">{roleSubtitle}</div>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Badge tone={paused ? 'warning' : 'success'}>
              <WebIcon name={paused ? 'alert' : 'activity'} className="w-3.5 h-3.5" />
              {paused ? 'Offline · Paused' : 'Live DB Sync'}
            </Badge>
            {profile && (
              <div
                role="group"
                aria-label="Workspace language"
                className="inline-flex rounded-[10px] border border-[#E2E8F0] bg-[#F8FAFC] p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={activeLocale === 'bn'}
                  disabled={shellBusy || paused}
                  onClick={() => void switchLocale('bn')}
                  className={`min-h-11 rounded-[8px] px-3 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 ${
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
                  disabled={shellBusy || paused}
                  onClick={() => void switchLocale('en')}
                  className={`min-h-11 rounded-[8px] px-3 text-xs font-bold cursor-pointer transition-colors disabled:opacity-50 ${
                    activeLocale === 'en'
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
                prefetch={false}
                aria-label="Open notifications"
                className="flex min-h-11 min-w-11 items-center justify-center rounded-[10px] border border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]"
              >
                <WebIcon name="bell" className="w-4 h-4" />
              </Link>
            )}
          </div>
        </header>

        {/* Main Content Container (Hallmark Floor max 1440px) */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-3 sm:px-6 sm:py-5 lg:px-8 lg:py-6 space-y-4 sm:space-y-5">
          {/* Tinted Emerald Hero Header Card (Matching Pre-Nov 29 Card tinted Callout) */}
          <div className="rounded-[18px] border border-[#D8E9DE] bg-[#EBF4EE]/75 p-4 sm:p-5 lg:p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <h1 className="min-w-0 max-w-full break-words text-xl sm:text-2xl font-bold text-[#0A401E]">
                {title}
              </h1>
              {profile && (
                <p className="hidden sm:block text-xs sm:text-sm text-[#0F602D]">
                  {roleSubtitle}
                </p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {priorityActions &&
                priorityActions.map((action) => (
                  <Button
                    key={action.label}
                    variant="danger"
                    icon="phone"
                    className="min-h-11 min-w-0 whitespace-normal wrap-anywhere"
                    disabled={busy}
                    onClick={action.run}
                  >
                    {action.label}
                  </Button>
                ))}
              {refresh && (
                <Button
                  variant="outline"
                  className="min-h-11 bg-white"
                  icon="refresh"
                  disabled={busy}
                  onClick={refresh.run}
                >
                  {refresh.label}
                </Button>
              )}
            </div>
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}

/**
 * Wrap-safe horizontal section / queue filter bar following WCAG 1.4.1
 * (uses both contrast fill and a bottom indicator border on the active item)
 * and zero horizontal clipping at 320px/375px/1366px viewports.
 */
export function WorkspaceTabs({
  label,
  items,
  busy,
}: {
  label: string;
  items: readonly {
    key: string;
    label: string;
    icon?: IconName;
    active?: boolean;
    onSelect: () => void;
  }[];
  busy: boolean;
}) {
  if (!items.length) return null;
  return (
    <div
      role="group"
      aria-label={label}
      className="grid grid-cols-2 gap-1.5 rounded-[14px] border border-[#E2E8F0] bg-white p-1.5 shadow-2xs sm:flex sm:flex-wrap"
    >
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          aria-pressed={item.active}
          disabled={busy}
          onClick={item.onSelect}
          className={`relative inline-flex min-h-11 min-w-0 items-center justify-center gap-2 rounded-[10px] border px-3 py-2 text-xs sm:text-sm font-semibold wrap-anywhere transition-colors cursor-pointer disabled:opacity-50 ${
            item.active
              ? 'border-[#15803D] border-b-[3px] border-b-[#0A401E] bg-[#15803D] text-white shadow-2xs'
              : 'border-transparent bg-transparent text-[#475569] hover:bg-[#EBF4EE] hover:text-[#0F602D]'
          }`}
        >
          {item.icon && <WebIcon name={item.icon} className="h-4 w-4 shrink-0" />}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
}

const metricMeta: Record<
  CareMetric['kind'],
  { icon: IconName; tone: PresentationTone; hint: string }
> = {
  farm: {
    icon: 'layout-dashboard',
    tone: 'brand',
    hint: 'নিবন্ধিত খামার · Registered farms',
  },
  animal: {
    icon: 'paw',
    tone: 'success',
    hint: 'ডিজিটাল স্বাস্থ্য পাসপোর্টসহ · Health passports',
  },
  visit: {
    icon: 'calendar',
    tone: 'info',
    hint: 'সক্রিয় ও আসন্ন ভিজিট · Active & upcoming',
  },
  request: {
    icon: 'file-check',
    tone: 'warning',
    hint: 'পর্যালোচনার অপেক্ষায় · Awaiting review',
  },
};

export function WorkspaceOverview({
  metrics,
}: {
  metrics: readonly CareMetric[];
}) {
  return (
    <section
      aria-label="Care overview"
      className="grid grid-cols-2 gap-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2 sm:grid-cols-3"
    >
      {metrics.map((metric) => {
        const meta = metricMeta[metric.kind];
        return (
          <KpiCard
            key={metric.kind}
            label={metric.label}
            value={metric.value}
            hint={meta.hint}
            icon={meta.icon}
            tone={meta.tone}
          />
        );
      })}
    </section>
  );
}

export function WorkspaceActions({
  actions,
  secondaryActions,
  busy,
  layout = 'inline',
  heading,
}: {
  actions: readonly CareAction[];
  secondaryActions?: readonly CareAction[];
  busy: boolean;
  layout?: 'inline' | 'rail';
  heading?: string;
}) {
  const [showMore, setShowMore] = useState(false);
  if (!actions.length && !secondaryActions?.length) return null;

  const renderRailButton = (action: CareAction) => {
    const { icon, variant } = classifyActionPresentation(action);
    const isPrimary = variant === 'primary';
    const isDanger = variant === 'danger';
    return (
      <button
        key={action.label}
        type="button"
        disabled={busy}
        onClick={action.run}
        className={`flex min-h-11 w-full min-w-0 items-center justify-between gap-3 rounded-[12px] border px-3 py-2.5 text-left text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
          isPrimary
            ? 'border-[#15803D] bg-[#15803D] text-white hover:bg-[#0F602D]'
            : isDanger
              ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C] hover:bg-[#FFE4E6]'
              : 'border-[#E2E8F0] bg-[#F8FAFC]/70 text-[#1F2937] hover:border-[#D8E9DE] hover:bg-[#EBF4EE]/60'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] ${
              isPrimary
                ? 'bg-white/15 text-white'
                : isDanger
                  ? 'bg-white text-[#BE123C]'
                  : 'bg-[#EBF4EE] text-[#15803D]'
            }`}
          >
            <WebIcon name={icon} className="h-4 w-4" />
          </span>
          <span className="min-w-0 wrap-anywhere leading-snug">
            {action.label}
          </span>
        </span>
        <WebIcon
          name="chevron-right"
          className={`h-4 w-4 shrink-0 ${
            isPrimary ? 'text-white/80' : 'text-[#94A3B8]'
          }`}
        />
      </button>
    );
  };

  if (layout === 'rail') {
    const totalCount = actions.length + (secondaryActions?.length ?? 0);
    return (
      <section className="rounded-[16px] border border-[#E2E8F0] bg-white p-4 shadow-2xs space-y-3">
        {heading && (
          <div className="flex items-center justify-between gap-2 border-b border-[#F1F5F9] pb-2.5">
            <h2 className="text-sm font-bold text-[#1F2937]">{heading}</h2>
            <Badge tone="brand" className="tabular-nums">
              {totalCount}
            </Badge>
          </div>
        )}
        {actions.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {actions.map(renderRailButton)}
          </div>
        )}
        {secondaryActions && secondaryActions.length > 0 && (
          <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC]/60 p-2 space-y-2">
            <button
              type="button"
              aria-expanded={showMore}
              onClick={() => setShowMore((open) => !open)}
              className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2 text-xs font-bold text-[#475569] hover:bg-[#EBF4EE]/60"
            >
              <span>আরও সেটিংস ও টুলস · More tools</span>
              <Badge tone="neutral" className="tabular-nums">
                {secondaryActions.length}
              </Badge>
            </button>
            {showMore && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                {secondaryActions.map(renderRailButton)}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <div
      className={
        actions.length > 4
          ? 'grid grid-cols-2 gap-2 sm:grid-cols-3 sm:gap-2.5'
          : 'flex flex-wrap gap-2'
      }
    >
      {actions.map((action) => {
        const { icon, variant } = classifyActionPresentation(action);
        return (
          <Button
            key={action.label}
            variant={variant}
            size="sm"
            icon={icon}
            className="min-h-11 min-w-0 whitespace-normal wrap-anywhere text-center"
            disabled={busy}
            onClick={action.run}
          >
            {action.label}
          </Button>
        );
      })}
    </div>
  );
}

export function WorkspaceRecords({
  cards,
  busy,
}: {
  cards: readonly CareCard[];
  busy: boolean;
}) {
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  if (!cards.length) return null;

  // Group cards cleanly when group metadata is present while preserving card order
  const sections: { label: string | null; items: CareCard[] }[] = [];
  for (const card of cards) {
    const label = card.group ?? null;
    const last = sections.at(-1);
    if (last && last.label === label) {
      last.items.push(card);
    } else {
      sections.push({ label, items: [card] });
    }
  }
  const showGroupHeadings = sections.some((section) => section.label !== null);

  return (
    <div className="space-y-5">
      {sections.map((section, sectionIdx) => (
        <div key={section.label ?? `group-${sectionIdx}`} className="space-y-3">
          {showGroupHeadings && section.label && (
            <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-1.5">
              <h2 className="text-xs sm:text-sm font-bold text-[#475569]">
                {section.label}
              </h2>
              <Badge tone="neutral" className="tabular-nums">
                {section.items.length}
              </Badge>
            </div>
          )}
          <div
            className={
              section.items.length === 1
                ? 'grid grid-cols-1 gap-4'
                : 'grid grid-cols-1 md:grid-cols-2 gap-4'
            }
          >
            {section.items.map((card) => {
              const { icon, tone, statusBadge, thumbnail } =
                classifyCardPresentation(card);
              const visibleLines =
                card.lines.length > 4 && !expandedCards[card.id]
                  ? card.lines.slice(0, 4)
                  : card.lines;
              const hasOverflow = card.lines.length > 4;
              const isExpanded = !!expandedCards[card.id];
              return (
                <article
                  key={card.id}
                  className={`min-w-0 flex flex-col justify-between gap-3.5 rounded-[16px] border p-4 sm:p-5 shadow-2xs transition-colors ${
                    card.urgent
                      ? 'border-[#FECDD3] bg-[#FFF1F2]/50'
                      : 'border-[#E2E8F0] bg-white hover:border-[#15803D]/40'
                  }`}
                >
                  <div className="min-w-0 space-y-3">
                    {/* Visual Card Header with Real Photo Thumbnail or Icon Chip */}
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-3">
                        {thumbnail ? (
                          <Image
                            unoptimized
                            src={thumbnail}
                            alt=""
                            width={48}
                            height={48}
                            className="h-12 w-12 shrink-0 rounded-[12px] border border-[#D8E9DE] object-cover"
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border ${iconBadgeTones[tone]}`}
                          >
                            <WebIcon name={icon} className="h-5 w-5" />
                          </span>
                        )}
                        <h3 className="min-w-0 flex-1 break-words text-base font-bold text-[#1F2937] leading-snug">
                          {card.title}
                        </h3>
                      </div>
                      {statusBadge && (
                        <span aria-hidden="true" className="shrink-0">
                          <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
                        </span>
                      )}
                    </div>

                    {/* Structured Metadata Details with Progressive Disclosure for Dense Records */}
                    {visibleLines.length > 0 && (
                      <div className="space-y-1.5 rounded-[12px] border border-[#F1F5F9] bg-[#F8FAFC] p-3">
                        {visibleLines.map((line, i) => (
                          <p
                            key={i}
                            className={`whitespace-pre-wrap break-words text-sm leading-relaxed tabular-nums ${
                              i === 0 ? 'font-semibold text-[#1F2937]' : 'text-[#475569]'
                            }`}
                          >
                            {line}
                          </p>
                        ))}
                        {hasOverflow && (
                          <div className="pt-1 border-t border-[#E2E8F0]">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() =>
                                setExpandedCards((prev) => ({
                                  ...prev,
                                  [card.id]: !prev[card.id],
                                }))
                              }
                              className="inline-flex min-h-11 items-center text-xs font-semibold text-[#0F602D] hover:underline cursor-pointer"
                            >
                              {isExpanded
                                ? 'কম দেখুন · Show less'
                                : `আরও তথ্য · More details (${card.lines.length - 4})`}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {card.actions.length > 0 && (
                    <div className="border-t border-[#F1F5F9] pt-3">
                      <WorkspaceActions actions={card.actions} busy={busy} />
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
