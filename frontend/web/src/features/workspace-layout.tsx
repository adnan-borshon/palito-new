'use client';

import Image from 'next/image';
import { useEffect, useState, type ReactNode } from 'react';
import type {
  CareAction,
  CareCard,
  CareMetric,
} from '@palito/shared/care';
import type {
  WorkspaceArea,
  WorkspaceNavProfile,
} from '@palito/shared/workspace-navigation';
import {
  classifyActionPresentation,
  classifyCardPresentation,
  formatLiveRoleSubtitle,
  resolveLiveRoleMeta,
  type PresentationTone,
} from '@palito/shared/workspace-presentation';
import {
  formatLocaleNumber,
  localizeText,
  normalizeLocale,
  t,
  type UiLocale,
} from '@palito/shared/i18n';
import { narrateCardForFarmer } from '@palito/shared/bangla-voice';
import {
  Badge,
  Button,
  KpiCard,
  WebIcon,
  type IconName,
} from '@/components/ui';
import { VoiceSpeakButton } from './bangla-voice';
import { PersistentWorkspaceShell } from './persistent-shell';
import {
  useInsidePersistentShell,
  useWorkspaceSession,
} from './workspace-session';

export type ShellArea = WorkspaceArea | 'account';

const iconBadgeTones: Record<PresentationTone, string> = {
  brand: 'bg-[#EDF5F3] text-[#1B5E52] border-[#CCE0DB]',
  success: 'bg-[#EDF5F3] text-[#1B5E52] border-[#CCE0DB]',
  neutral: 'bg-[#F6F7F6] text-[#465451] border-[#DDE3E1]',
  warning: 'bg-[#FEF9EE] text-[#9A5B13] border-[#F2DCA8]',
  danger: 'bg-[#FDF2F4] text-[#B42336] border-[#F5CCD3]',
  info: 'bg-[#EFF5FC] text-[#1E4E8C] border-[#C8DCF4]',
};

export function WorkspaceLayout({
  profile,
  title,
  subtitle,
  refresh,
  busy,
  paused = false,
  priorityActions,
  headerActions,
  children,
}: {
  area: ShellArea;
  profile: WorkspaceNavProfile | null;
  title: string;
  subtitle?: string;
  refresh?: CareAction;
  busy: boolean;
  paused?: boolean;
  priorityActions?: readonly CareAction[];
  headerActions?: ReactNode;
  children: ReactNode;
}) {
  const insideShell = useInsidePersistentShell();
  const session = useWorkspaceSession();

  // Keep persistent shell's paused indicator & profile synced without flashing null
  useEffect(() => {
    session.setPaused(paused);
  }, [paused]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeProfile = profile ?? session.profile;
  const locale = activeProfile
    ? normalizeLocale(activeProfile.locale)
    : session.locale;
  const roleMeta = resolveLiveRoleMeta(activeProfile);
  const roleSubtitle = subtitle ?? formatLiveRoleSubtitle(roleMeta, locale);
  const localizedTitle = localizeText(title, locale);

  const innerContent = (
    <>
      {/* Compact Hero Banner with Primary & Contextual Actions */}
      <div className="rounded-[18px] border border-[#CCE0DB] bg-[#EDF5F3]/75 p-4 sm:p-5 lg:p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0 space-y-1">
          <h1 className="min-w-0 max-w-full break-words text-xl sm:text-2xl font-bold text-[#0C302A]">
            {localizedTitle}
          </h1>
          {activeProfile && (
            <p className="hidden sm:block text-xs sm:text-sm text-[#13483F]">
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
                {localizeText(action.label, locale)}
              </Button>
            ))}
          {headerActions}
          {refresh && (
            <Button
              variant="outline"
              className="min-h-11 bg-white"
              icon="refresh"
              disabled={busy}
              onClick={refresh.run}
            >
              {localizeText(refresh.label, locale)}
            </Button>
          )}
        </div>
      </div>

      {children}
    </>
  );

  if (insideShell) {
    return innerContent;
  }

  return (
    <PersistentWorkspaceShell overrideProfile={activeProfile}>
      {innerContent}
    </PersistentWorkspaceShell>
  );
}

/**
 * Sleek horizontal underlined tab bar following Modern Web Guidance (tabs):
 * - Single-row underlined bar on sm+ viewports with 3px border-bottom indicator (WCAG 1.4.1)
 * - 2-column grid on <640px viewports so zero controls ever clip at 320px/375px
 * - Optional live count badges & right-aligned toolbar controls
 */
export function WorkspaceTabs({
  label,
  items,
  busy,
  rightSlot,
  hideTabsOnDesktop = false,
}: {
  label: string;
  items: readonly {
    key: string;
    label: string;
    icon?: IconName;
    count?: number;
    active?: boolean;
    onSelect: () => void;
  }[];
  busy: boolean;
  rightSlot?: ReactNode;
  hideTabsOnDesktop?: boolean;
}) {
  const session = useWorkspaceSession();
  const locale = session.locale;
  if (!items.length && !rightSlot) return null;

  return (
    <div
      className={`flex flex-col gap-3 border-b border-[#DDE3E1] pb-1 sm:flex-row sm:items-end sm:justify-between ${
        hideTabsOnDesktop
          ? rightSlot
            ? 'lg:justify-end lg:border-b-0 lg:pb-0'
            : 'lg:hidden'
          : ''
      }`}
    >
      <div
        role="tablist"
        aria-label={label}
        className={`flex flex-nowrap items-center gap-1 overflow-x-auto pb-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden ${
          hideTabsOnDesktop ? 'lg:hidden' : ''
        }`}
      >
        {items.map((item) => {
          const isActive = !!item.active;
          return (
            <button
              key={item.key}
              id={`tab-${item.key}`}
              type="button"
              role="tab"
              aria-selected={isActive}
              disabled={busy}
              onClick={item.onSelect}
              className={`relative inline-flex min-h-11 shrink-0 items-center justify-center sm:justify-start gap-2 rounded-t-[10px] px-3.5 py-2 text-xs sm:text-sm font-semibold whitespace-nowrap transition-colors cursor-pointer disabled:opacity-50 ${
                isActive
                  ? 'bg-[#EDF5F3]/70 text-[#0C302A] after:content-[""] after:absolute after:inset-x-0 after:bottom-[-1px] after:border-b-[3px] after:border-[#1B5E52]'
                  : 'text-[#465451] hover:bg-[#F6F7F6] hover:text-[#17211F]'
              }`}
            >
              {item.icon && (
                <WebIcon
                  name={item.icon}
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-[#1B5E52]' : 'text-[#61706D]'}`}
                />
              )}
              <span>{localizeText(item.label, locale)}</span>
              {item.count !== undefined && (
                <span
                  className={`rounded-full px-2 py-0.5 text-[11px] font-bold tabular-nums ${
                    isActive
                      ? 'bg-[#1B5E52] text-white'
                      : 'bg-[#EFF2F1] text-[#465451]'
                  }`}
                >
                  {formatLocaleNumber(item.count, locale)}
                </span>
              )}
            </button>
          );
        })}
      </div>
      {rightSlot && (
        <div className="flex flex-wrap items-center gap-2 pb-1.5 shrink-0">
          {rightSlot}
        </div>
      )}
    </div>
  );
}

function metricHint(kind: CareMetric['kind'], locale: UiLocale): string {
  switch (kind) {
    case 'farm':
      return t(locale, 'নিবন্ধিত খামার', 'Registered farms');
    case 'animal':
      return t(locale, 'ডিজিটাল স্বাস্থ্য পাসপোর্টসহ', 'With health passports');
    case 'visit':
      return t(locale, 'সক্রিয় ও আসন্ন ভিজিট', 'Active & upcoming');
    case 'request':
      return t(locale, 'পর্যালোচনার অপেক্ষায়', 'Awaiting review');
  }
}

const metricIconTone: Record<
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
  locale,
  onSelectKind,
}: {
  metrics: readonly CareMetric[];
  locale?: UiLocale;
  onSelectKind?: (kind: CareMetric['kind']) => void;
}) {
  const session = useWorkspaceSession();
  const activeLocale = locale ?? session.locale;

  return (
    <section
      aria-label={t(activeLocale, 'সারসংক্ষেপ', 'Care overview')}
      className={`grid grid-cols-2 gap-3 max-sm:[&>*:last-child:nth-child(odd)]:col-span-2 ${
        metrics.length >= 4
          ? 'sm:grid-cols-4'
          : metrics.length === 2
            ? 'sm:grid-cols-2'
            : 'sm:grid-cols-3'
      }`}
    >
      {metrics.map((metric) => {
        const meta = metricIconTone[metric.kind];
        const card = (
          <KpiCard
            label={localizeText(metric.label, activeLocale)}
            value={formatLocaleNumber(metric.value, activeLocale)}
            hint={metricHint(metric.kind, activeLocale)}
            icon={meta.icon}
            tone={meta.tone}
          />
        );
        if (!onSelectKind) {
          return <div key={metric.kind}>{card}</div>;
        }
        return (
          <button
            key={metric.kind}
            type="button"
            onClick={() => onSelectKind(metric.kind)}
            className="text-left rounded-[16px] cursor-pointer transition-transform hover:-translate-y-0.5 focus-visible:outline-2 focus-visible:outline-[#1B5E52]"
          >
            {card}
          </button>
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
  locale,
}: {
  actions: readonly CareAction[];
  secondaryActions?: readonly CareAction[];
  busy: boolean;
  layout?: 'inline' | 'rail' | 'compact-grid';
  heading?: string;
  locale?: UiLocale;
}) {
  const session = useWorkspaceSession();
  const activeLocale = locale ?? session.locale;
  const [showMore, setShowMore] = useState(false);
  if (!actions.length && !secondaryActions?.length) return null;

  const renderTileButton = (action: CareAction) => {
    const { icon, variant } = classifyActionPresentation(action);
    const isPrimary = variant === 'primary';
    const isDanger = variant === 'danger';
    return (
      <button
        key={action.label}
        type="button"
        disabled={busy}
        onClick={action.run}
        className={`flex min-h-11 w-full min-w-0 items-center justify-between gap-2.5 rounded-[12px] border px-3 py-2.5 text-left text-xs sm:text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50 ${
          isPrimary
            ? 'border-[#1B5E52] bg-[#1B5E52] text-white hover:bg-[#13483F]'
            : isDanger
              ? 'border-[#F5CCD3] bg-[#FDF2F4] text-[#B42336] hover:bg-[#FADDE2]'
              : 'border-[#DDE3E1] bg-white text-[#17211F] hover:border-[#1B5E52]/50 hover:bg-[#EDF5F3]/50'
        }`}
      >
        <span className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] ${
              isPrimary
                ? 'bg-white/15 text-white'
                : isDanger
                  ? 'bg-white text-[#B42336]'
                  : 'bg-[#EDF5F3] text-[#1B5E52]'
            }`}
          >
            <WebIcon name={icon} className="h-4 w-4" />
          </span>
          <span className="min-w-0 wrap-anywhere leading-snug">
            {localizeText(action.label, activeLocale)}
          </span>
        </span>
        <WebIcon
          name="chevron-right"
          className={`h-4 w-4 shrink-0 ${
            isPrimary ? 'text-white/80' : 'text-[#8F9D99]'
          }`}
        />
      </button>
    );
  };

  if (layout === 'compact-grid') {
    const totalCount = actions.length + (secondaryActions?.length ?? 0);
    return (
      <section className="rounded-[16px] border border-[#DDE3E1] bg-white p-4 shadow-2xs space-y-3">
        {heading && (
          <div className="flex items-center justify-between gap-2 border-b border-[#EFF2F1] pb-2">
            <h2 className="text-sm font-bold text-[#17211F]">
              {localizeText(heading, activeLocale)}
            </h2>
            <Badge tone="brand" className="tabular-nums">
              {formatLocaleNumber(totalCount, activeLocale)}
            </Badge>
          </div>
        )}
        {actions.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {actions.map(renderTileButton)}
          </div>
        )}
        {secondaryActions && secondaryActions.length > 0 && (
          <div className="pt-1">
            <button
              type="button"
              aria-expanded={showMore}
              onClick={() => setShowMore((open) => !open)}
              className="inline-flex min-h-11 items-center gap-2 rounded-[10px] border border-[#DDE3E1] bg-[#F6F7F6] px-3 py-1.5 text-xs font-semibold text-[#465451] hover:bg-[#EDF5F3]/60 cursor-pointer"
            >
              <span>
                {showMore
                  ? t(activeLocale, 'অতিরিক্ত টুল লুকান', 'Hide extra tools')
                  : t(activeLocale, 'আরও সেটিংস ও টুলস', 'More tools & settings')}
              </span>
              <Badge tone="neutral" className="tabular-nums">
                {formatLocaleNumber(secondaryActions.length, activeLocale)}
              </Badge>
            </button>
            {showMore && (
              <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                {secondaryActions.map(renderTileButton)}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  if (layout === 'rail') {
    const totalCount = actions.length + (secondaryActions?.length ?? 0);
    return (
      <section className="rounded-[16px] border border-[#DDE3E1] bg-white p-4 shadow-2xs space-y-3">
        {heading && (
          <div className="flex items-center justify-between gap-2 border-b border-[#EFF2F1] pb-2.5">
            <h2 className="text-sm font-bold text-[#17211F]">
              {localizeText(heading, activeLocale)}
            </h2>
            <Badge tone="brand" className="tabular-nums">
              {formatLocaleNumber(totalCount, activeLocale)}
            </Badge>
          </div>
        )}
        {actions.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
            {actions.map(renderTileButton)}
          </div>
        )}
        {secondaryActions && secondaryActions.length > 0 && (
          <div className="rounded-[12px] border border-[#DDE3E1] bg-[#F6F7F6]/60 p-2 space-y-2">
            <button
              type="button"
              aria-expanded={showMore}
              onClick={() => setShowMore((open) => !open)}
              className="flex min-h-11 w-full cursor-pointer items-center justify-between gap-2 rounded-[8px] px-2 text-xs font-bold text-[#465451] hover:bg-[#EDF5F3]/60"
            >
              <span>
                {t(activeLocale, 'আরও সেটিংস ও টুলস', 'More tools')}
              </span>
              <Badge tone="neutral" className="tabular-nums">
                {formatLocaleNumber(secondaryActions.length, activeLocale)}
              </Badge>
            </button>
            {showMore && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-1 gap-2">
                {secondaryActions.map(renderTileButton)}
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  return (
    <div className="flex flex-wrap gap-2">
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
            {localizeText(action.label, activeLocale)}
          </Button>
        );
      })}
    </div>
  );
}

export function WorkspaceRecords({
  cards,
  busy,
  locale,
  columns = 2,
  compact = false,
  hideGroupHeadings = false,
}: {
  cards: readonly CareCard[];
  busy: boolean;
  locale?: UiLocale;
  columns?: 1 | 2 | 3;
  compact?: boolean;
  hideGroupHeadings?: boolean;
}) {
  const session = useWorkspaceSession();
  const activeLocale = locale ?? session.locale;
  const activeProfile = session.profile;
  const isFarmerVoice =
    !!activeProfile &&
    activeProfile.memberships.length === 0 &&
    !!activeProfile.features?.voice;
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>({});
  if (!cards.length) return null;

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
  const showGroupHeadings =
    !hideGroupHeadings && sections.some((section) => section.label !== null);

  const gridClassFor = (len: number) => {
    if (columns === 1) return 'grid grid-cols-1 gap-3';
    if (!compact && len === 1) return 'grid grid-cols-1 gap-4';
    if (columns === 3) return 'grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5';
    return compact
      ? 'grid grid-cols-1 md:grid-cols-2 gap-3'
      : 'grid grid-cols-1 md:grid-cols-2 gap-4';
  };

  return (
    <div className={compact ? 'space-y-4' : 'space-y-5'}>
      {sections.map((section, sectionIdx) => (
        <div key={section.label ?? `group-${sectionIdx}`} className="space-y-2.5">
          {showGroupHeadings && section.label && (
            <div className="flex items-center justify-between gap-2 border-b border-[#DDE3E1] pb-1.5">
              <h2 className="text-xs sm:text-sm font-bold text-[#465451]">
                {localizeText(section.label, activeLocale)}
              </h2>
              <Badge tone="neutral" className="tabular-nums">
                {formatLocaleNumber(section.items.length, activeLocale)}
              </Badge>
            </div>
          )}
          <div className={gridClassFor(section.items.length)}>
            {section.items.map((card) => {
              const { icon, tone, statusBadge, thumbnail } =
                classifyCardPresentation(card, activeLocale);
              const cardImageSrc = card.photoPath
                ? `/api/v1${card.photoPath}`
                : thumbnail;
              const maxInitialLines = compact ? 3 : 4;
              const visibleLines =
                card.lines.length > maxInitialLines && !expandedCards[card.id]
                  ? card.lines.slice(0, maxInitialLines)
                  : card.lines;
              const hasOverflow = card.lines.length > maxInitialLines;
              const isExpanded = !!expandedCards[card.id];
              const cardVoice = isFarmerVoice
                ? narrateCardForFarmer({ ...card, lines: visibleLines })
                : null;
              return (
                <article
                  key={card.id}
                  className={`min-w-0 flex flex-col justify-between rounded-[14px] border shadow-2xs transition-colors ${
                    compact ? 'gap-2.5 p-3.5 sm:p-4' : 'gap-3.5 p-4 sm:p-5 rounded-[16px]'
                  } ${
                    card.urgent
                      ? 'border-[#F5CCD3] bg-[#FDF2F4]/50'
                      : 'border-[#DDE3E1] bg-white hover:border-[#1B5E52]/40'
                  }`}
                >
                  <div className={compact ? 'min-w-0 space-y-2' : 'min-w-0 space-y-3'}>
                    <div className="flex items-start justify-between gap-2.5">
                      <div className="flex min-w-0 items-center gap-2.5">
                        {cardImageSrc ? (
                          <Image
                            unoptimized
                            src={cardImageSrc}
                            alt=""
                            width={compact ? 40 : 48}
                            height={compact ? 40 : 48}
                            className={`${
                              compact ? 'h-10 w-10 rounded-[10px]' : 'h-12 w-12 rounded-[12px]'
                            } shrink-0 border border-[#CCE0DB] object-cover`}
                          />
                        ) : (
                          <span
                            aria-hidden="true"
                            className={`flex shrink-0 items-center justify-center border ${
                              compact ? 'h-9 w-9 rounded-[10px]' : 'h-11 w-11 rounded-[12px]'
                            } ${iconBadgeTones[tone]}`}
                          >
                            <WebIcon
                              name={icon}
                              className={compact ? 'h-4 w-4' : 'h-5 w-5'}
                            />
                          </span>
                        )}
                        <h3
                          className={`min-w-0 flex-1 break-words font-bold text-[#17211F] leading-snug ${
                            compact ? 'text-sm sm:text-[15px]' : 'text-base'
                          }`}
                        >
                          {localizeText(card.title, activeLocale)}
                        </h3>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        {statusBadge && (
                          <span aria-hidden="true" className="shrink-0">
                            <Badge tone={statusBadge.tone}>{statusBadge.label}</Badge>
                          </span>
                        )}
                        {cardVoice && (
                          <VoiceSpeakButton
                            id={`card-${card.id}`}
                            textBn={cardVoice.bn}
                            textEn={cardVoice.en}
                            locale={activeLocale}
                            variant="icon"
                          />
                        )}
                      </div>
                    </div>

                    {visibleLines.length > 0 && (
                      <div
                        className={
                          compact
                            ? 'space-y-1 border-t border-[#EFF2F1] pt-2'
                            : 'space-y-1.5 rounded-[12px] border border-[#EFF2F1] bg-[#F6F7F6] p-3'
                        }
                      >
                        {visibleLines.map((line, i) => (
                          <p
                            key={i}
                            className={`whitespace-pre-wrap break-words leading-relaxed tabular-nums ${
                              compact ? 'text-xs sm:text-[13px]' : 'text-sm'
                            } ${
                              i === 0 ? 'font-semibold text-[#17211F]' : 'text-[#465451]'
                            }`}
                          >
                            {card.privateLines
                              ? line
                              : localizeText(line, activeLocale)}
                          </p>
                        ))}
                        {hasOverflow && (
                          <div className="pt-1 border-t border-[#DDE3E1]">
                            <button
                              type="button"
                              aria-expanded={isExpanded}
                              onClick={() =>
                                setExpandedCards((prev) => ({
                                  ...prev,
                                  [card.id]: !prev[card.id],
                                }))
                              }
                              className="inline-flex min-h-10 items-center text-xs font-semibold text-[#13483F] hover:underline cursor-pointer"
                            >
                              {isExpanded
                                ? t(activeLocale, 'কম দেখুন', 'Show less')
                                : t(
                                    activeLocale,
                                    `আরও তথ্য (${formatLocaleNumber(card.lines.length - maxInitialLines, activeLocale)})`,
                                    `More details (${card.lines.length - maxInitialLines})`,
                                  )}
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {card.actions.length > 0 && (
                    <div className="pt-1.5 border-t border-[#EFF2F1]">
                      <WorkspaceActions
                        actions={card.actions}
                        busy={busy}
                        locale={activeLocale}
                      />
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
