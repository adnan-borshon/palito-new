'use client';

import Image from 'next/image';
import Link from 'next/link';
import type { ReactNode } from 'react';
import type {
  CareAction,
  CareCard,
  CareMetric,
  CareProfile,
} from '@palito/shared/care';
import {
  workspaceLinks,
  type WorkspaceArea,
} from '@palito/shared/workspace-navigation';
import {
  classifyActionPresentation,
  classifyCardPresentation,
  formatLiveRoleLabel,
  formatLiveRoleSubtitle,
  resolveLiveRoleMeta,
  type PresentationTone,
} from '@palito/shared/workspace-presentation';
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
  profile: CareProfile | null;
  title: string;
  refresh?: CareAction;
  busy: boolean;
  paused?: boolean;
  priorityActions?: readonly CareAction[];
  children: ReactNode;
}) {
  const links = workspaceLinks(profile);
  const admin = profile?.memberships.some((member) => member.role === 'ADMIN');
  const roleMeta = resolveLiveRoleMeta(profile);
  const roleLabel = formatLiveRoleLabel(roleMeta, profile?.locale);
  const roleSubtitle = formatLiveRoleSubtitle(roleMeta, profile?.locale);
  const initial = (profile?.displayName?.trim() || 'P').slice(0, 1).toUpperCase();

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
              <span className="lg:hidden min-w-0 max-w-[44%] truncate rounded-lg border border-[#D8E9DE] bg-[#EBF4EE] px-2.5 py-1 text-xs font-semibold text-[#0F602D]">
                {profile.displayName}
              </span>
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
                  className={`flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] border px-2.5 py-2 text-xs sm:text-sm font-semibold leading-snug transition-colors ${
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
              className={`flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] border px-2.5 py-2 text-xs sm:text-sm font-semibold leading-snug transition-colors ${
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
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] border border-transparent px-2.5 py-2 text-xs sm:text-sm font-semibold leading-snug text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]"
              >
                <WebIcon name="shield-check" className="h-4 w-4 shrink-0 text-[#64748B]" />
                <span className="min-w-0 wrap-anywhere">Staff MFA sign-in</span>
              </Link>
            )}
            {area === 'operations' && admin && (
              <Link
                href="/identity/admin"
                prefetch={false}
                className="flex min-h-11 min-w-0 items-center gap-2 rounded-[10px] border border-transparent px-2.5 py-2 text-xs sm:text-sm font-semibold leading-snug text-[#475569] hover:bg-[#F8FAFC] hover:text-[#1F2937]"
              >
                <WebIcon name="users" className="h-4 w-4 shrink-0 text-[#64748B]" />
                <span className="min-w-0 wrap-anywhere">Identity administration</span>
              </Link>
            )}
          </nav>
        </div>

        {/* Bottom Desktop Account Card */}
        {profile && (
          <div className="hidden lg:flex flex-col gap-3 border-t border-[#E2E8F0] p-4 bg-[#F8FAFC]/80">
            <div className="flex items-center gap-3">
              <div
                aria-hidden="true"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#15803D] text-sm font-bold text-white"
              >
                {initial}
              </div>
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
              <span className="rounded-md border border-[#E2E8F0] bg-white px-2 py-0.5 font-semibold text-[#1F2937]">
                {profile.locale === 'en' ? 'EN' : 'বাংলা'}
              </span>
            </div>
          </div>
        )}
      </aside>

      {/* Main Column */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Desktop Sticky Top Context Bar */}
        <header className="hidden lg:flex sticky top-0 z-20 h-14 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-xs px-8 items-center justify-between gap-4">
          <div className="min-w-0 flex items-center gap-2.5">
            <span className="text-sm font-bold text-[#0F602D] truncate">
              {profile ? roleLabel : 'পালিতো · Palito'}
            </span>
            <span aria-hidden="true" className="text-[#CBD5E1]">·</span>
            <span className="text-xs text-[#64748B] truncate">{roleSubtitle}</span>
          </div>
          <div className="flex items-center gap-2.5 shrink-0">
            <Badge tone={paused ? 'warning' : 'success'}>
              <WebIcon name={paused ? 'alert' : 'activity'} className="w-3.5 h-3.5" />
              {paused ? 'Offline · Paused' : 'Live DB Sync'}
            </Badge>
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

        {/* Main Content Container */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-3 py-3 sm:px-6 sm:py-5 lg:px-8 lg:py-6 space-y-4 sm:space-y-5">
          {/* Compact Workspace Hero Header */}
          <div className="rounded-[18px] border border-[#D8E9DE] bg-gradient-to-br from-[#EBF4EE] via-[#F4FAF6] to-white p-3.5 sm:p-5 lg:p-6 shadow-2xs space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 space-y-1">
                <h1 className="min-w-0 max-w-full break-words text-xl sm:text-2xl lg:text-3xl font-bold text-[#0A401E]">
                  {title}
                </h1>
                {profile && (
                  <p className="hidden sm:block text-xs sm:text-sm text-[#475569]">
                    {roleSubtitle}
                  </p>
                )}
              </div>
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

            {priorityActions && priorityActions.length > 0 && (
              <div className="flex flex-wrap gap-2.5 pt-0.5">
                {priorityActions.map((action) => (
                  <Button
                    key={action.label}
                    variant="primary"
                    icon="alert"
                    className="min-h-11 min-w-0 whitespace-normal wrap-anywhere"
                    disabled={busy}
                    onClick={action.run}
                  >
                    {action.label}
                  </Button>
                ))}
              </div>
            )}
          </div>

          {children}
        </main>
      </div>
    </div>
  );
}

const metricMeta: Record<
  CareMetric['kind'],
  { icon: IconName; tone: PresentationTone }
> = {
  farm: { icon: 'layout-dashboard', tone: 'brand' },
  animal: { icon: 'paw', tone: 'success' },
  visit: { icon: 'calendar', tone: 'info' },
  request: { icon: 'file-check', tone: 'warning' },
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
  busy,
  framed = false,
}: {
  actions: readonly CareAction[];
  busy: boolean;
  framed?: boolean;
}) {
  if (!actions.length) return null;
  const content = (
    <div
      className={
        actions.length > 4
          ? 'grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 sm:gap-2.5'
          : 'flex flex-wrap gap-2.5'
      }
    >
      {actions.map((action) => {
        const { icon, variant } = classifyActionPresentation(action);
        return (
          <Button
            key={action.label}
            variant={variant}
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

  if (!framed) return content;

  return (
    <section className="rounded-[16px] border border-[#E2E8F0] bg-white p-3.5 sm:p-4 shadow-2xs">
      {content}
    </section>
  );
}

export function WorkspaceRecords({
  cards,
  busy,
}: {
  cards: readonly CareCard[];
  busy: boolean;
}) {
  if (!cards.length) return null;
  return (
    <div className="grid gap-4 xl:grid-cols-2">
      {cards.map((card) => {
        const { icon, tone, statusBadge } = classifyCardPresentation(card);
        return (
          <article
            key={card.id}
            className={`min-w-0 flex flex-col justify-between gap-4 rounded-[16px] border p-4 sm:p-5 shadow-2xs transition-colors ${
              card.urgent
                ? 'border-[#FECDD3] bg-[#FFF1F2]/40'
                : 'border-[#E2E8F0] bg-white hover:border-[#CBD5E1]'
            }`}
          >
            <div className="min-w-0 space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-3">
                  <span
                    aria-hidden="true"
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border ${iconBadgeTones[tone]}`}
                  >
                    <WebIcon name={icon} className="h-4 w-4" />
                  </span>
                  <h2 className="min-w-0 break-words pt-1 text-base sm:text-lg font-bold text-[#1F2937] leading-snug">
                    {card.title}
                  </h2>
                </div>
                {statusBadge && (
                  <span aria-hidden="true" className="shrink-0">
                    <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
                  </span>
                )}
              </div>

              {card.lines.length > 0 && (
                <div className="space-y-1.5 rounded-[12px] border border-[#F1F5F9] bg-[#F8FAFC]/80 p-3">
                  {card.lines.map((line, i) => (
                    <p
                      key={i}
                      className={`whitespace-pre-wrap break-words text-sm leading-relaxed tabular-nums ${
                        i === 0 ? 'font-medium text-[#1F2937]' : 'text-[#475569]'
                      }`}
                    >
                      {line}
                    </p>
                  ))}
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
  );
}
