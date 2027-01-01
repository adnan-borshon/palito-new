'use client';

import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  CareWorkspace,
  SYNC_PAUSED,
  careDisplayGroups,
  careInitialView,
  CareFailure,
  type CareAction,
  type CareCard,
  type CareSection,
  type CareTransport,
  type CareView,
} from '@palito/shared/care';
import { AdminWorkspace } from '@palito/shared/admin-workspace';
import {
  classifyActionPresentation,
  humanizeHealthKey,
  isWorkspaceTabActive,
  partitionWorkspaceActions,
} from '@palito/shared/workspace-presentation';
import {
  getFarmerPageVoiceGuide,
  type FarmerVoicePageKey,
} from '@palito/shared/bangla-voice';
import {
  formatLocaleNumber,
  localizeText,
  normalizeLocale,
  t,
} from '@palito/shared/i18n';
import { csrf } from '@/lib/csrf';
import {
  Button,
  EmptyWorkspaceState,
  KpiCard,
  ModalDialog,
  WebIcon,
} from '@/components/ui';
import { WorkbenchForm } from '@/components/workbench-form';
import { VoiceSpeakButton } from './bangla-voice';
import { UrgentVisitModal } from './urgent-visit-modal';
import {
  WorkspaceActions,
  WorkspaceLayout,
  WorkspaceOverview,
  WorkspaceRecords,
  WorkspaceTabs,
} from './workspace-layout';
import { useWorkspaceSession } from './workspace-session';

const ConsultationVideo = lazy(() => import('./consultation-video'));

const secondaryCareToolPattern = /(Notification prefs|Set area)/i;
const sidebarPromotedFeaturePattern =
  /(Find a vet|Vaccine schedule|Disease alerts|Veterinary advisory|Published content|Pharmacy & orders|AI triage)/i;
const webSidebarDuplicateActionPattern =
  /^(সহায়তা · Help & support|বিজ্ঞপ্তি · Notifications)$/i;
const farmerModalActionPattern =
  /(Add farm|Register animal|Add calf|Professional profile)/i;
const backActionPattern = /^(Back|ফিরে যান|ফিরুন|সব খামার)/i;

const transport: CareTransport = async <T,>(path: string, request = {}) => {
  const r = request as Parameters<CareTransport>[1];
  const headers: Record<string, string> = {};
  if (r?.method && r.method !== 'GET') {
    headers['X-CSRF-Token'] = await csrf();
    if (r.key) headers['Idempotency-Key'] = r.key;
    if (r.version !== undefined) headers['If-Match'] = String(r.version);
  }
  if (r?.body !== undefined) headers['Content-Type'] = 'application/json';
  if (r?.contentType) headers['Content-Type'] = r.contentType;
  const response = await fetch(`/api/v1${path}`, {
    method: r?.method ?? 'GET',
    signal: r?.signal,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    body:
      r?.raw ?? (r?.body === undefined ? undefined : JSON.stringify(r.body)),
  });
  if (!response.ok) {
    let detail: string | undefined;
    try {
      const payload = (await response.json()) as {
        error?: { message?: string };
        message?: string | string[];
      } | null;
      const rawMsg =
        payload?.error?.message ??
        (Array.isArray(payload?.message) ? payload.message[0] : payload?.message);
      if (typeof rawMsg === 'string' && rawMsg.trim()) detail = rawMsg.trim();
    } catch {
      // Ignore non-JSON bodies
    }
    throw new CareFailure(response.status, detail);
  }
  return (
    r?.binary ? await response.arrayBuffer() : await response.json()
  ) as T;
};

type VetActiveTab = 'home' | 'visits' | 'schedule' | 'alerts' | 'prescriptions';

export function CareDashboard({
  operations = false,
  inboxOnly = false,
}: {
  operations?: boolean;
  inboxOnly?: boolean;
}) {
  return (
    <Suspense fallback={null}>
      <CareDashboardInner operations={operations} inboxOnly={inboxOnly} />
    </Suspense>
  );
}

function CareDashboardInner({
  operations = false,
  inboxOnly = false,
}: {
  operations?: boolean;
  inboxOnly?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const session = useWorkspaceSession();
  const [view, setView] = useState<CareView>(() => careInitialView(inboxOnly));
  const [dismissedNotice, setDismissedNotice] = useState('');
  const [workspace] = useState(
    () =>
      new (operations ? AdminWorkspace : CareWorkspace)(
        transport,
        () => crypto.randomUUID(),
        (v) => setView(v),
        inboxOnly,
      ),
  );

  const requestedTarget = operations
    ? searchParams.get('section') ?? 'overview'
    : inboxOnly
      ? 'inbox'
      : searchParams.get('view') ?? 'home';
  const requestedTargetRef = useRef(requestedTarget);
  useEffect(() => {
    requestedTargetRef.current = requestedTarget;
  }, [requestedTarget]);

  // Local UI state for search, filters, and guided Urgent Visit modal
  const [searchQuery, setSearchQuery] = useState('');
  const [speciesFilter, setSpeciesFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [visitFilter, setVisitFilter] = useState<string>('all');
  const [adminFilter, setAdminFilter] = useState<string>('all');
  const [copiedCodeValue, setCopiedCodeValue] = useState<string | null>(null);
  const [urgentModalOpen, setUrgentModalOpen] = useState(false);
  const [vetTab, setVetTab] = useState<VetActiveTab>('home');
  const copiedCode =
    !!view.privateCode?.value && copiedCodeValue === view.privateCode.value;

  const openRequestedTarget = useCallback(
    (target: string) => {
      if (operations) {
        return workspace.act(() =>
          (workspace as AdminWorkspace).openSection(target),
        );
      }
      if (inboxOnly) {
        return workspace.act(() => workspace.home());
      }
      if (
        target === 'home' ||
        target === 'visits' ||
        target === 'schedule' ||
        target === 'alerts' ||
        target === 'prescriptions'
      ) {
        setVetTab(target);
      }
      return workspace.act(() => workspace.openCareView(target));
    },
    [inboxOnly, operations, workspace],
  );

  const mountedRef = useRef(false);
  useEffect(() => {
    let active = true;
    let timer: number | undefined;
    const schedule = () => {
      if (!active) return;
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (!active) return;
        if (document.visibilityState === 'visible') {
          void Promise.resolve(workspace.sync()).finally(schedule);
        } else {
          schedule();
        }
      }, workspace.syncIntervalMs());
    };
    const load = () => {
      if (document.visibilityState === 'visible' && !workspace.view.videoCall)
        void openRequestedTarget(requestedTargetRef.current);
    };
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void Promise.resolve(workspace.sync()).finally(schedule);
      }
    };
    const offline = () => workspace.disconnect();
    const reconnect = () => {
      if (document.visibilityState !== 'visible') return;
      if (workspace.view.profile) void Promise.resolve(workspace.sync(true)).finally(schedule);
      else load();
    };
    const clear = () => workspace.clear();
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') clear();
      else load();
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', load);
    window.addEventListener('focus', refresh);
    window.addEventListener('offline', offline);
    window.addEventListener('online', reconnect);
    load();
    mountedRef.current = true;
    schedule();
    return () => {
      active = false;
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', load);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', reconnect);
      window.clearTimeout(timer);
      clear();
    };
  }, [workspace, openRequestedTarget]);

  const lastNavigatedTargetRef = useRef(requestedTarget);
  useEffect(() => {
    if (!mountedRef.current) return;
    if (lastNavigatedTargetRef.current === requestedTarget) return;
    lastNavigatedTargetRef.current = requestedTarget;
    setSearchQuery('');
    setSpeciesFilter('all');
    setStatusFilter('all');
    setVisitFilter('all');
    setAdminFilter('all');
    void openRequestedTarget(requestedTarget);
  }, [requestedTarget, openRequestedTarget]);

  const navigateCareView = useCallback(
    (target: string) => {
      lastNavigatedTargetRef.current = target;
      const href = target === 'home' ? '/care' : `/care?view=${target}`;
      router.replace(href, { scroll: false });
      void openRequestedTarget(target);
    },
    [openRequestedTarget, router],
  );

  const navigateAdminSection = useCallback(
    (sectionKey: string) => {
      lastNavigatedTargetRef.current = sectionKey;
      const href =
        sectionKey === 'overview'
          ? '/operations'
          : `/operations?section=${sectionKey}`;
      router.replace(href, { scroll: false });
    },
    [router],
  );

  const resetFilters = () => {
    setSearchQuery('');
    setSpeciesFilter('all');
    setStatusFilter('all');
    setVisitFilter('all');
  };

  // Keep workspace profile synced when user toggles language in persistent top bar
  useEffect(() => {
    if (
      session.profile &&
      view.profile &&
      session.profile.locale !== view.profile.locale &&
      !view.form
    ) {
      void workspace.refresh();
    }
  }, [session.profile?.locale]); // eslint-disable-line react-hooks/exhaustive-deps

  const leaveVideo = useCallback(
    (notice?: string) => workspace.leaveVideo(notice),
    [workspace],
  );
  const secretHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!view.privateCode) return;
    secretHeading.current?.focus();
    const timer = window.setTimeout(() => workspace.hidePrivateCode(), 120_000);
    return () => window.clearTimeout(timer);
  }, [view.privateCode, workspace]);
  useEffect(
    () =>
      view.videoCall ? workspace.watchVideoAccess(view.videoCall) : undefined,
    [view.videoCall, workspace],
  );

  const activeProfile = view.profile ?? session.profile;
  const locale = activeProfile
    ? normalizeLocale(activeProfile.locale)
    : session.locale;

  const { urgentActions, otherActions, urgentCards, otherCards } =
    careDisplayGroups(view);
  const controlsDisabled = view.busy || !!view.paused || !!view.form;
  const isVet = !!activeProfile?.memberships.some((m) => m.role === 'VET');
  const isFarmer = !operations && !inboxOnly && !isVet;

  const workspaceMode = operations
    ? 'operations'
    : inboxOnly
      ? 'inbox'
      : 'care';
  const { tabActions: promotedTabActions, otherActions: allContextualActions } =
    partitionWorkspaceActions(workspaceMode, otherActions);

  // Separate quick modal actions vs service navigation links vs back buttons
  const backActions = allContextualActions.filter((a) =>
    backActionPattern.test(a.label),
  );
  const nonBackActions = allContextualActions.filter(
    (a) => !backActionPattern.test(a.label),
  );

  const quickModalActions =
    workspaceMode === 'care'
      ? nonBackActions.filter((a) => farmerModalActionPattern.test(a.label))
      : [];
  const serviceNavActions =
    workspaceMode === 'care'
      ? nonBackActions.filter(
          (a) =>
            !farmerModalActionPattern.test(a.label) &&
            !secondaryCareToolPattern.test(a.label) &&
            !sidebarPromotedFeaturePattern.test(a.label) &&
            !webSidebarDuplicateActionPattern.test(a.label) &&
            !/View all animals|View all visits/i.test(a.label) &&
            !(isVet && /(My availability|Disease alerts)/i.test(a.label)),
        )
      : nonBackActions;
  const secondaryToolActions =
    workspaceMode === 'care' && view.section === 'home'
      ? nonBackActions.filter((a) => secondaryCareToolPattern.test(a.label))
      : [];

  // Admin System Health KPI tiles (include ALL outbox counters including staleLeases rollback trigger)
  const healthCard = operations
    ? view.cards.find((card) => card.id === 'health')
    : undefined;
  const adminKpis = healthCard
    ? healthCard.lines
        .map((line) => {
          const match = /^([A-Za-z_ ]+):\s*(\d+)$/.exec(line.trim());
          return match
            ? { label: humanizeHealthKey(match[1]!.trim()), value: Number(match[2]) }
            : null;
        })
        .filter((item): item is { label: string; value: number } => item !== null)
    : [];

  const adminActiveSection =
    !operations || view.section !== 'home'
      ? null
      : /Users & access|ব্যবহারকারী/i.test(view.title)
        ? 'users'
        : /Content|শিক্ষামূলক কন্টেন্ট/i.test(view.title)
          ? 'content'
          : /Pharmacy & orders|ফার্মেসি ও অর্ডার/i.test(view.title)
            ? 'pharmacy'
            : /Audit log|অডিট/i.test(view.title)
              ? 'audit'
              : /Support inbox|সহায়তা/i.test(view.title)
                ? 'support'
                : /Reports|প্রতিবেদন/i.test(view.title)
                  ? 'reports'
                  : 'overview';

  const baseCards: CareCard[] =
    operations && adminKpis.length > 0
      ? otherCards.map((card) =>
          card.id === 'health'
            ? {
                ...card,
                lines: card.lines.filter(
                  (line) => !/^[A-Za-z_ ]+:\s*\d+$/.test(line.trim()),
                ),
              }
            : card,
        )
      : otherCards;

  // Farmer Home tab: DO NOT duplicate full Farms & Animals CRUD cards (they belong in "Farms & Herd" tab!)
  // Instead show Urgent/Recent Visits & Follow-up Reminders + a compact Herd Summary card with CTA
  const farmerHomeActivityCards =
    !isFarmer || view.section !== 'home'
      ? baseCards
      : baseCards.filter(
          (card) =>
            !card.group?.includes('আমার খামার') &&
            !card.group?.includes('সক্রিয় পশু') &&
            !card.group?.includes('খামারের পশু'),
        );

  // Client-side search & filtering for Farms & Herd, Visits, and Prescriptions
  const q = searchQuery.trim().toLowerCase();
  const sourceCards =
    isFarmer && view.section === 'home' ? farmerHomeActivityCards : baseCards;
  const filteredCards = sourceCards.filter((card) => {
    const haystack = `${card.title} ${card.lines.join(' ')}`.toLowerCase();

    if (q && !haystack.includes(q)) return false;

    if (isFarmer && view.section === 'animals') {
      const isFarmCard = card.group?.includes('আমার খামার');
      if (!isFarmCard) {
        if (speciesFilter !== 'all' && !haystack.includes(speciesFilter)) {
          return false;
        }
        if (statusFilter !== 'all' && !haystack.includes(statusFilter)) {
          return false;
        }
      }
    }

    if (
      (view.section === 'visits' || (isVet && vetTab === 'visits')) &&
      visitFilter !== 'all'
    ) {
      if (visitFilter === 'urgent')
        return !!card.urgent || haystack.includes('urgent');
      if (visitFilter === 'pending') return haystack.includes('requested');
      if (visitFilter === 'active')
        return (
          haystack.includes('accepted') || haystack.includes('in_progress')
        );
      if (visitFilter === 'past')
        return (
          haystack.includes('completed') ||
          haystack.includes('cancelled') ||
          haystack.includes('rejected')
        );
    }

    if (operations && adminFilter !== 'all') {
      if (adminActiveSection === 'users') {
        if (!haystack.includes(adminFilter)) return false;
      } else if (adminActiveSection === 'content') {
        if (!haystack.includes(adminFilter)) return false;
      } else if (adminActiveSection === 'pharmacy') {
        if (adminFilter === 'catalog') {
          if (!card.group?.includes('Pharmacy catalog')) return false;
        } else if (!haystack.includes(adminFilter)) {
          return false;
        }
      }
    }

    return true;
  });

  const isFarmerAccount =
    !!activeProfile && activeProfile.memberships.length === 0;
  const hasVoice =
    isFarmerAccount &&
    !view.paused &&
    !view.privateCode &&
    !!activeProfile?.features?.voice;

  const voicePageKey: FarmerVoicePageKey = inboxOnly
    ? 'inbox'
    : view.section === 'animals'
      ? 'care:animals'
      : view.section === 'visits'
        ? 'care:visits'
        : view.section === 'prescriptions'
          ? 'care:prescriptions'
          : view.section === null
            ? /Passport|পাসপোর্ট/i.test(view.title)
              ? 'care:passport'
              : 'care:subview'
            : 'care:home';
  const pageVoiceGuide = getFarmerPageVoiceGuide(voicePageKey);

  // Keep Urgent Visit accessible across Farmer Care tabs whenever booking is enabled
  const canOpenUrgentModal =
    isFarmer &&
    !!activeProfile?.features?.appointmentBooking &&
    (urgentActions.length > 0 ||
      (view.section !== 'home' && view.section !== null));

  const headerPriorityActions: CareAction[] = !isFarmer
    ? urgentActions
    : !canOpenUrgentModal
      ? []
      : [
          {
            urgent: true,
            label: t(locale, 'জরুরি ভিজিট', 'Urgent Visit'),
            run: () => setUrgentModalOpen(true),
          },
        ];

  // Determine whether we're inside a drilled-down sub-view (Animal Passport, Vet Directory, Admin Organizations/Members/Activations/Recovery/Export, etc.)
  const isSubView =
    !inboxOnly &&
    view.section === null &&
    !(isVet && (vetTab === 'schedule' || vetTab === 'alerts'));

  if (view.videoCall) {
    return (
      <Suspense
        fallback={
          <div className="p-6">
            <Button variant="outline" onClick={() => leaveVideo()}>
              {t(locale, 'ভিডিও সংযোগ বাতিল করুন', 'Cancel video connection')}
            </Button>
          </div>
        }
      >
        <ConsultationVideo call={view.videoCall} leave={leaveVideo} />
      </Suspense>
    );
  }

  // Farm & animal counts from overview for sleek tab count badges
  const overviewFarmCount = view.overview?.find((m) => m.kind === 'farm')?.value;
  const overviewAnimalCount = view.overview?.find((m) => m.kind === 'animal')?.value;
  const overviewVisitCount = view.overview?.find((m) => m.kind === 'visit')?.value;
  const overviewRequestCount = view.overview?.find((m) => m.kind === 'request')?.value;

  const farmerTabItems = [
    {
      key: 'home',
      label: t(locale, 'প্রধান পাতা', 'Overview'),
      icon: 'layout-dashboard' as const,
      active: view.section === 'home',
      onSelect: () => {
        resetFilters();
        navigateCareView('home');
      },
    },
    {
      key: 'animals',
      label: t(locale, 'খামার ও পশু', 'Farms & Herd'),
      icon: 'paw' as const,
      count: overviewAnimalCount,
      active: view.section === 'animals',
      onSelect: () => {
        resetFilters();
        navigateCareView('animals');
      },
    },
    {
      key: 'visits',
      label: t(locale, 'ভিজিট', 'Visits'),
      icon: 'calendar' as const,
      count: overviewVisitCount,
      active: view.section === 'visits',
      onSelect: () => {
        resetFilters();
        navigateCareView('visits');
      },
    },
    {
      key: 'prescriptions',
      label: t(locale, 'প্রেসক্রিপশন', 'Prescriptions'),
      icon: 'file-check' as const,
      active: view.section === 'prescriptions',
      onSelect: () => {
        resetFilters();
        navigateCareView('prescriptions');
      },
    },
  ];

  // Veterinarian-specific Clinical Desk tabs (ZERO farmer "Farms & animals" tab!)
  const vetTabItems = [
    {
      key: 'home',
      label: t(locale, 'ট্রায়াজ ও অনুরোধ', 'Triage & Requests'),
      icon: 'stethoscope' as const,
      count: overviewRequestCount,
      active: vetTab === 'home' && view.section === 'home',
      onSelect: () => {
        resetFilters();
        navigateCareView('home');
      },
    },
    {
      key: 'visits',
      label: t(locale, 'ভিজিট ও পরামর্শ', 'Consultations'),
      icon: 'calendar' as const,
      count: overviewVisitCount,
      active: vetTab === 'visits' && view.section === 'visits',
      onSelect: () => {
        resetFilters();
        navigateCareView('visits');
      },
    },
    {
      key: 'schedule',
      label: t(locale, 'আমার সময়সূচি', 'My Schedule'),
      icon: 'clock' as const,
      active: vetTab === 'schedule' && view.section === null,
      onSelect: () => {
        resetFilters();
        navigateCareView('schedule');
      },
    },
    ...(activeProfile?.features?.alerts
      ? [
          {
            key: 'alerts',
            label: t(locale, 'রোগের সতর্কতা', 'Disease Alerts'),
            icon: 'shield-alert' as const,
            active: vetTab === 'alerts' && view.section === null,
            onSelect: () => {
              resetFilters();
              navigateCareView('alerts');
            },
          },
        ]
      : []),
    {
      key: 'prescriptions',
      label: t(locale, 'প্রেসক্রিপশন', 'Prescriptions'),
      icon: 'file-check' as const,
      active: vetTab === 'prescriptions' && view.section === 'prescriptions',
      onSelect: () => {
        resetFilters();
        navigateCareView('prescriptions');
      },
    },
  ];

  const handleOverviewMetricClick = (kind: 'farm' | 'animal' | 'visit' | 'request') => {
    if (controlsDisabled) return;
    if (isVet) {
      navigateCareView(kind === 'request' ? 'home' : 'visits');
    } else {
      const target: CareSection = kind === 'visit' ? 'visits' : 'animals';
      navigateCareView(target);
    }
  };

  return (
    <WorkspaceLayout
      area={operations ? 'operations' : inboxOnly ? 'inbox' : 'care'}
      profile={activeProfile}
      title={view.title}
      busy={controlsDisabled}
      paused={!!view.paused}
      priorityActions={headerPriorityActions}
      headerActions={
        <>
          {isVet && !operations && !inboxOnly && (
            <Button
              variant="secondary"
              icon="user"
              className="min-h-11 bg-white"
              disabled={controlsDisabled}
              onClick={() =>
                void workspace.act(() => workspace.openProfessionalProfile())
              }
            >
              {t(locale, 'পেশাগত প্রোফাইল', 'Practice Profile')}
            </Button>
          )}
          {hasVoice && (
            <VoiceSpeakButton
              id={`guide-${voicePageKey}`}
              textBn={pageVoiceGuide.bn}
              textEn={pageVoiceGuide.en}
              locale={locale}
              variant="guide"
            />
          )}
        </>
      }
      refresh={{
        label: operations
          ? t(locale, 'রিফ্রেশ', 'Refresh')
          : inboxOnly
            ? t(locale, 'রিফ্রেশ', 'Refresh')
            : t(locale, 'তথ্য হালনাগাদ', 'Refresh'),
        run: () => void workspace.refresh(),
      }}
    >
      {view.paused && !view.form && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-[14px] border border-[#F2DCA8] bg-[#FEF9EE] p-4 text-sm font-semibold text-[#9A5B13]"
        >
          <WebIcon name="alert" className="h-5 w-5 shrink-0" />
          <span>{localizeText(SYNC_PAUSED, locale)}</span>
        </div>
      )}

      {/* Top KPI Row (Farmer & Vet Overview) */}
      {view.section === 'home' && !operations && !inboxOnly && view.overview && (
        <WorkspaceOverview
          metrics={view.overview}
          locale={locale}
          onSelectKind={handleOverviewMetricClick}
        />
      )}

      {/* Admin System Health KPI Strip */}
      {operations && adminKpis.length > 0 && (
        <section
          aria-label={t(locale, 'সিস্টেম হেলথ', 'System health metrics')}
          className={`grid grid-cols-2 gap-3 ${
            adminKpis.length >= 5
              ? 'sm:grid-cols-3 lg:grid-cols-5'
              : 'lg:grid-cols-4'
          }`}
        >
          {adminKpis.map((item) => (
            <KpiCard
              key={item.label}
              label={localizeText(item.label, locale)}
              value={formatLocaleNumber(item.value, locale)}
              icon="activity"
              tone={
                /dead|fail|stale/i.test(item.label) && item.value > 0
                  ? 'danger'
                  : 'brand'
              }
            />
          ))}
        </section>
      )}

      {/* Role-Specific Underlined Section Tabs (Sidebar handles desktop navigation; keep tabs on < lg and action toolbar on all sizes) */}
      {view.profile && !operations && !inboxOnly && (
        <WorkspaceTabs
          label={
            isVet
              ? t(locale, 'ক্লিনিক্যাল ডেস্ক বিভাগ', 'Clinical desk sections')
              : t(locale, 'খামার ও চিকিৎসা বিভাগ', 'Care dashboard sections')
          }
          busy={controlsDisabled}
          hideTabsOnDesktop
          items={isVet ? vetTabItems : farmerTabItems}
          rightSlot={
            quickModalActions.length > 0 && !isSubView ? (
              <div className="flex flex-wrap items-center gap-2">
                {quickModalActions
                  .filter((a) => !/Professional profile/i.test(a.label))
                  .map((action) => (
                    <Button
                      key={action.label}
                      variant="primary"
                      size="sm"
                      icon={classifyActionPresentation(action).icon}
                      className="min-h-11"
                      disabled={controlsDisabled}
                      onClick={action.run}
                    >
                      {localizeText(action.label, locale)}
                    </Button>
                  ))}
              </div>
            ) : undefined
          }
        />
      )}

      {/* Admin Operations & Inbox Horizontal Tabs */}
      {view.profile && promotedTabActions.length > 0 && (
        <WorkspaceTabs
          label={
            operations
              ? t(locale, 'প্রশাসন বিভাগ', 'Administration sections')
              : t(locale, 'ইনবক্স ফিল্টার', 'Inbox filters')
          }
          busy={controlsDisabled}
          hideTabsOnDesktop={operations}
          items={promotedTabActions.map((action) => ({
            key: action.label,
            label: action.label,
            icon: classifyActionPresentation(action).icon,
            active: isWorkspaceTabActive(
              operations ? 'operations' : 'inbox',
              view.title,
              action.label,
            ),
            onSelect: () => {
              setSearchQuery('');
              setAdminFilter('all');
              if (operations) {
                const sectionId = /Users & access/i.test(action.label)
                  ? 'users'
                  : /Content/i.test(action.label)
                    ? 'content'
                    : /Pharmacy/i.test(action.label)
                      ? 'pharmacy'
                      : /Support/i.test(action.label)
                        ? 'support'
                        : /Audit/i.test(action.label)
                          ? 'audit'
                          : /Reports/i.test(action.label)
                            ? 'reports'
                            : 'overview';
                navigateAdminSection(sectionId);
              }
              action.run();
            },
          }))}
          rightSlot={
            nonBackActions.length > 0 ? (
              <div className="flex flex-wrap items-center gap-2">
                {nonBackActions.map((action) => {
                  const pres = classifyActionPresentation(action);
                  return (
                    <Button
                      key={action.label}
                      variant={pres.variant}
                      size="sm"
                      icon={pres.icon}
                      className="min-h-11"
                      disabled={controlsDisabled}
                      onClick={action.run}
                    >
                      {localizeText(action.label, locale)}
                    </Button>
                  );
                })}
              </div>
            ) : undefined
          }
        />
      )}

      {/* Sub-View Breadcrumb + Contextual Toolbar (Passport, Vet Directory, Advisory, Schedule, Alerts) */}
      {(isSubView || (isVet && (vetTab === 'schedule' || vetTab === 'alerts'))) &&
        (backActions.length > 0 || nonBackActions.length > 0) && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#DDE3E1] bg-white px-4 py-3 shadow-2xs">
            <div className="flex flex-wrap items-center gap-2">
              {backActions.length > 0 && isSubView && (
                <Button
                  variant="outline"
                  size="sm"
                  icon="chevron-right"
                  className="min-h-11"
                  disabled={controlsDisabled}
                  onClick={() => {
                    setSearchQuery('');
                    setAdminFilter('all');
                    backActions[0]!.run();
                  }}
                >
                  {localizeText(backActions[0]!.label, locale)}
                </Button>
              )}
              <span className="text-sm font-bold text-[#17211F]">
                {localizeText(view.title, locale)}
              </span>
            </div>
            {nonBackActions.length > 0 && (
              <WorkspaceActions
                actions={nonBackActions}
                busy={controlsDisabled}
                locale={locale}
              />
            )}
          </div>
        )}

      {/* Search & Filter Toolbars for Admin Operations Sections */}
      {operations &&
        view.profile &&
        adminActiveSection &&
        ['users', 'content', 'pharmacy', 'audit', 'support'].includes(
          adminActiveSection,
        ) && (
          <div className="flex flex-col gap-3 rounded-[14px] border border-[#DDE3E1] bg-white p-3.5 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 min-w-0 max-w-md">
              <WebIcon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61706D]"
              />
              <input
                type="search"
                aria-label={t(locale, 'প্রশাসন রেকর্ড খুঁজুন', 'Search admin records')}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={
                  adminActiveSection === 'users'
                    ? t(locale, 'নাম, আইডি বা ভূমিকা দিয়ে খুঁজুন…', 'Search by name, ID, or role…')
                    : adminActiveSection === 'content'
                      ? t(locale, 'শিরোনাম, স্লাগ বা বিভাগ দিয়ে খুঁজুন…', 'Search by title, slug, or category…')
                      : adminActiveSection === 'pharmacy'
                        ? t(locale, 'অর্ডার, SKU বা ঠিকানা দিয়ে খুঁজুন…', 'Search by order, SKU, or address…')
                        : adminActiveSection === 'audit'
                          ? t(locale, 'অ্যাকশন, অ্যাক্টর বা টার্গেট খুঁজুন…', 'Search by action, actor, or target…')
                          : t(locale, 'রেফারেন্স বা বার্তা দিয়ে খুঁজুন…', 'Search by reference or message…')
                }
                className="min-h-11 w-full rounded-[10px] border border-[#C5CECB] bg-[#F6F7F6] pl-9 pr-3 text-sm text-[#17211F] focus:border-[#1B5E52] focus:bg-white"
              />
            </div>

            {adminActiveSection === 'users' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', t(locale, 'সবাই', 'All')],
                    ['active', t(locale, 'সক্রিয়', 'Active')],
                    ['suspended', t(locale, 'স্থগিত', 'Suspended')],
                    ['farmer', t(locale, 'খামারি', 'Farmer')],
                    ['vet', t(locale, 'চিকিৎসক', 'Vet')],
                    ['bank_staff', t(locale, 'ব্যাংক', 'Bank')],
                    ['insurer_staff', t(locale, 'বীমা', 'Insurer')],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={adminFilter === val}
                    onClick={() => setAdminFilter(val)}
                    className={`min-h-11 rounded-[10px] border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      adminFilter === val
                        ? 'border-[#1B5E52] bg-[#1B5E52] text-white'
                        : 'border-[#DDE3E1] bg-[#F6F7F6] text-[#465451] hover:bg-[#EDF5F3]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {adminActiveSection === 'content' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', t(locale, 'সব নিবন্ধ', 'All')],
                    ['draft', t(locale, 'খসড়া', 'Draft')],
                    ['published', t(locale, 'প্রকাশিত', 'Published')],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={adminFilter === val}
                    onClick={() => setAdminFilter(val)}
                    className={`min-h-11 rounded-[10px] border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      adminFilter === val
                        ? 'border-[#1B5E52] bg-[#1B5E52] text-white'
                        : 'border-[#DDE3E1] bg-[#F6F7F6] text-[#465451] hover:bg-[#EDF5F3]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}

            {adminActiveSection === 'pharmacy' && (
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', t(locale, 'সব', 'All')],
                    ['paid', t(locale, 'পরিশোধিত', 'Paid')],
                    ['packed', t(locale, 'প্যাকড', 'Packed')],
                    ['shipped', t(locale, 'পাঠানো হয়েছে', 'Shipped')],
                    ['delivered', t(locale, 'ডেলিভার্ড', 'Delivered')],
                    ['catalog', t(locale, 'পণ্য তালিকা', 'Catalog')],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={adminFilter === val}
                    onClick={() => setAdminFilter(val)}
                    className={`min-h-11 rounded-[10px] border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                      adminFilter === val
                        ? 'border-[#1B5E52] bg-[#1B5E52] text-white'
                        : 'border-[#DDE3E1] bg-[#F6F7F6] text-[#465451] hover:bg-[#EDF5F3]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

      {/* Search & Filter Toolbars for Farms & Herd / Visits / Prescriptions */}
      {isFarmer && view.section === 'animals' && view.profile && (
        <div className="flex flex-col gap-3 rounded-[14px] border border-[#DDE3E1] bg-white p-3.5 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
          <div className="relative flex-1 min-w-0 max-w-md">
            <WebIcon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61706D]"
            />
            <input
              type="search"
              aria-label={t(locale, 'খামার বা পশু খুঁজুন', 'Search farms or animals')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                locale,
                'নাম, ট্যাগ বা জেলা দিয়ে খুঁজুন…',
                'Search by name, tag, or district…',
              )}
              className="min-h-11 w-full rounded-[10px] border border-[#C5CECB] bg-[#F6F7F6] pl-9 pr-3 text-sm text-[#17211F] focus:border-[#1B5E52] focus:bg-white"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                ['all', t(locale, 'সব প্রজাতি', 'All species')],
                ['cattle', t(locale, 'গরু', 'Cattle')],
                ['goat', t(locale, 'ছাগল', 'Goat')],
                ['buffalo', t(locale, 'মহিষ', 'Buffalo')],
                ['sheep', t(locale, 'ভেড়া', 'Sheep')],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={speciesFilter === val}
                onClick={() => setSpeciesFilter(val)}
                className={`min-h-11 rounded-[10px] border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                  speciesFilter === val
                    ? 'border-[#1B5E52] bg-[#1B5E52] text-white'
                    : 'border-[#DDE3E1] bg-[#F6F7F6] text-[#465451] hover:bg-[#EDF5F3]'
                }`}
              >
                {label}
              </button>
            ))}
            <select
              aria-label={t(locale, 'অবস্থা অনুযায়ী ফিল্টার', 'Filter by status')}
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="min-h-11 rounded-[10px] border border-[#C5CECB] bg-white px-3 text-xs font-semibold text-[#17211F]"
            >
              <option value="all">{t(locale, 'সব অবস্থা', 'All statuses')}</option>
              <option value="active">{t(locale, 'সক্রিয়', 'Active')}</option>
              <option value="archived">{t(locale, 'আর্কাইভকৃত', 'Archived')}</option>
            </select>
          </div>
        </div>
      )}

      {(view.section === 'visits' || (isVet && vetTab === 'visits')) &&
        view.profile &&
        !operations &&
        !inboxOnly && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#DDE3E1] bg-white p-3.5 shadow-2xs">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', t(locale, 'সব ভিজিট', 'All visits')],
                  ['urgent', t(locale, 'জরুরি', 'Urgent')],
                  ['pending', t(locale, 'অপেক্ষমাণ', 'Pending')],
                  ['active', t(locale, 'সক্রিয়', 'Active')],
                  ['past', t(locale, 'সম্পন্ন / বাতিল', 'Past')],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={visitFilter === val}
                  onClick={() => setVisitFilter(val)}
                  className={`min-h-11 rounded-[10px] border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
                    visitFilter === val
                      ? 'border-[#1B5E52] bg-[#1B5E52] text-white'
                      : 'border-[#DDE3E1] bg-[#F6F7F6] text-[#465451] hover:bg-[#EDF5F3]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {isFarmer && (
              <Button
                variant="secondary"
                size="sm"
                icon="stethoscope"
                className="min-h-11"
                disabled={controlsDisabled}
                onClick={() =>
                  void workspace.act(() => workspace.openVetDirectory())
                }
              >
                {t(locale, 'পশুচিকিৎসক খুঁজুন', 'Find a Vet')}
              </Button>
            )}
          </div>
        )}

      {view.section === 'prescriptions' && view.profile && !operations && !inboxOnly && (
        <div className="flex flex-wrap items-center gap-3 rounded-[14px] border border-[#DDE3E1] bg-white p-3.5 shadow-2xs">
          <div className="relative flex-1 min-w-0 max-w-md">
            <WebIcon
              name="search"
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61706D]"
            />
            <input
              type="search"
              aria-label={t(locale, 'প্রেসক্রিপশন খুঁজুন', 'Search prescriptions')}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={t(
                locale,
                'পশুর নাম বা ট্যাগ দিয়ে খুঁজুন…',
                'Search by animal name or tag…',
              )}
              className="min-h-11 w-full rounded-[10px] border border-[#C5CECB] bg-[#F6F7F6] pl-9 pr-3 text-sm text-[#17211F] focus:border-[#1B5E52] focus:bg-white"
            />
          </div>
        </div>
      )}

      {/* Full-Width 12-Column Primary Workspace Content */}
      <div className="space-y-5">
        {urgentCards.length > 0 && (
          <WorkspaceRecords
            cards={urgentCards}
            busy={controlsDisabled}
            locale={locale}
          />
        )}

        {operations && view.privateCode && (
          <section className="space-y-3 rounded-[16px] border border-[#CCE0DB] bg-[#EDF5F3]/60 p-5 shadow-2xs">
            <div className="flex items-center gap-2.5">
              <WebIcon name="shield-check" className="h-5 w-5 text-[#1B5E52]" />
              <h2
                className="text-lg font-bold text-[#0C302A]"
                ref={secretHeading}
                tabIndex={-1}
              >
                {localizeText(view.privateCode.label, locale)}
              </h2>
            </div>
            <p className="text-sm text-[#465451]">
              {t(
                locale,
                `এই কোডটি একবার দেখানো হয়েছে এবং ২ মিনিট পর লুকানো হবে। মেয়াদ: ${localizeText(view.privateCode.expiresAt, locale)}`,
                `This code is shown once and will be hidden in two minutes. Expires ${view.privateCode.expiresAt}.`,
              )}
            </p>
            <label
              className="block text-sm font-semibold text-[#17211F]"
              htmlFor="operations-one-time-code"
            >
              {t(locale, 'একবার ব্যবহারযোগ্য কোড', 'One-time code')}
            </label>
            <textarea
              id="operations-one-time-code"
              className="block w-full rounded-[10px] border border-[#C5CECB] bg-white p-3 font-mono text-sm text-[#0C302A]"
              autoComplete="off"
              spellCheck={false}
              readOnly
              value={view.privateCode.value}
              rows={3}
            />
            <div className="flex flex-wrap items-center gap-2.5">
              <Button
                type="button"
                variant="primary"
                icon="check"
                className="min-h-11"
                onClick={() => {
                  if (typeof navigator !== 'undefined' && navigator.clipboard && view.privateCode) {
                    const code = view.privateCode.value;
                    void navigator.clipboard.writeText(code).then(() => {
                      setCopiedCodeValue(code);
                    });
                  }
                }}
              >
                {copiedCode
                  ? t(locale, 'কোড কপি হয়েছে', 'Copied')
                  : t(locale, 'কোড কপি করুন', 'Copy code')}
              </Button>
              <Button
                type="button"
                variant="outline"
                icon="close"
                className="min-h-11"
                onClick={() => {
                  setCopiedCodeValue(null);
                  workspace.hidePrivateCode();
                }}
              >
                {t(locale, 'কোড লুকান', 'Hide code')}
              </Button>
            </div>
          </section>
        )}

        {(view.busy || view.notice) && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-[14px] border border-[#CCE0DB] bg-white px-4 py-3 text-sm font-medium text-[#17211F] shadow-2xs"
          >
            <WebIcon
              name={view.busy ? 'clock' : 'check'}
              className="h-4 w-4 shrink-0 text-[#1B5E52]"
            />
            <span className="min-w-0 break-words">
              {view.busy
                ? t(locale, 'অপেক্ষা করুন…', 'Please wait…')
                : localizeText(view.notice, locale)}
            </span>
          </div>
        )}

        {/* Farmer Overview: Compact Herd Summary Card (Links to Tab 2 instead of duplicating full Farms & Animals list!) */}
        {isFarmer && view.section === 'home' && view.overview && (
          <div className="rounded-[16px] border border-[#CCE0DB] bg-white p-4 sm:p-5 shadow-2xs flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] bg-[#EDF5F3] text-[#1B5E52]">
                <WebIcon name="paw" className="h-6 w-6" />
              </span>
              <div className="min-w-0">
                <h2 className="text-base font-bold text-[#17211F]">
                  {t(locale, 'আমার খামার ও পশু তালিকা', 'My Farms & Herd Registry')}
                </h2>
                <p className="text-xs sm:text-sm text-[#61706D]">
                  {t(
                    locale,
                    `মোট ${formatLocaleNumber(overviewFarmCount ?? 0, locale)}টি খামার ও ${formatLocaleNumber(overviewAnimalCount ?? 0, locale)}টি সক্রিয় পশু নিবন্ধিত আছে।`,
                    `${overviewFarmCount ?? 0} registered farm(s) and ${overviewAnimalCount ?? 0} active animal(s) in your herd.`,
                  )}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                variant="secondary"
                icon="paw"
                className="min-h-11"
                disabled={controlsDisabled}
                onClick={() => navigateCareView('animals')}
              >
                {t(locale, 'খামার ও পশু পরিচালনা করুন', 'Manage Farms & Herd')}
              </Button>
            </div>
          </div>
        )}

        {/* Farm Cover Photo & Upload Card (Farm Details) */}
        {view.uploadFarmId && !view.form && (
          <section className="rounded-[16px] border border-[#CCE0DB] bg-white p-4 sm:p-5 shadow-2xs space-y-4">
            {view.farmPhoto ? (
              <div className="overflow-hidden rounded-[12px] border border-[#DDE3E1] bg-[#F6F7F6]">
                <Image
                  unoptimized
                  src={view.farmPhoto}
                  alt={t(locale, 'খামারের ছবি', 'Farm photo')}
                  width={1200}
                  height={520}
                  className="max-h-72 w-full object-cover"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 rounded-[12px] border border-dashed border-[#CCE0DB] bg-[#EDF5F3]/50 px-4 py-8 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-white text-[#1B5E52] border border-[#CCE0DB]">
                  <WebIcon name="layout-dashboard" className="h-6 w-6" />
                </span>
                <p className="text-sm font-semibold text-[#0C302A]">
                  {t(locale, 'খামারের কোনো ছবি এখনো যোগ করা হয়নি', 'No farm photo added yet')}
                </p>
                <p className="text-xs text-[#465451]">
                  {t(
                    locale,
                    'আপনার খামারের একটি স্পষ্ট ছবি আপলোড করুন (PNG, JPEG বা WebP, সর্বোচ্চ ৪ এমবি)।',
                    'Upload a clear photo of your farm (PNG, JPEG, or WebP, up to 4 MB).',
                  )}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex min-h-11 items-center gap-2.5 rounded-[12px] border border-[#1B5E52]/40 bg-[#EDF5F3] px-4 py-2 text-sm font-semibold text-[#0C302A] cursor-pointer hover:bg-[#DCECE8] transition-colors">
                <WebIcon name="plus" className="h-4 w-4 shrink-0 text-[#1B5E52]" />
                <span>
                  {view.farmHasPhoto
                    ? t(locale, 'খামারের ছবি পরিবর্তন করুন', 'Change farm photo')
                    : t(locale, 'খামারের ছবি আপলোড করুন', 'Upload farm photo')}
                </span>
                <input
                  className="sr-only"
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  disabled={view.busy || !!view.paused}
                  onChange={(e) => {
                    const file = e.target.files?.[0],
                      farmId = view.uploadFarmId;
                    e.target.value = '';
                    if (file && farmId)
                      void workspace.act(async () =>
                        workspace.uploadFarmPhoto(
                          farmId,
                          await file.arrayBuffer(),
                          file.type || 'image/jpeg',
                        ),
                      );
                  }}
                />
              </label>

              {view.farmHasPhoto && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  icon="close"
                  className="min-h-11"
                  disabled={view.busy || !!view.paused}
                  onClick={() => {
                    const farmId = view.uploadFarmId;
                    if (farmId)
                      void workspace.act(() => workspace.deleteFarmPhoto(farmId));
                  }}
                >
                  {t(locale, 'ছবি সরান', 'Remove photo')}
                </Button>
              )}
            </div>
          </section>
        )}

        {/* Animal Photo Cover & Clinical Evidence Upload (Animal Passport) */}
        {view.uploadAnimalId && !view.form && (
          <section className="rounded-[16px] border border-[#CCE0DB] bg-white p-4 sm:p-5 shadow-2xs space-y-4">
            {view.animalPhoto ? (
              <div className="overflow-hidden rounded-[12px] border border-[#DDE3E1] bg-[#F6F7F6]">
                <Image
                  unoptimized
                  src={view.animalPhoto}
                  alt={t(locale, 'পশুর ছবি', 'Animal photo')}
                  width={1200}
                  height={520}
                  className="max-h-72 w-full object-contain bg-[#F6F7F6]"
                />
              </div>
            ) : (
              <div className="flex flex-col items-center justify-center gap-2 rounded-[12px] border border-dashed border-[#CCE0DB] bg-[#EDF5F3]/50 px-4 py-7 text-center">
                <span className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-white text-[#1B5E52] border border-[#CCE0DB]">
                  <WebIcon name="paw" className="h-6 w-6" />
                </span>
                <p className="text-sm font-semibold text-[#0C302A]">
                  {t(locale, 'পশুর কোনো ছবি এখনো যোগ করা হয়নি', 'No animal photo added yet')}
                </p>
                <p className="text-xs text-[#465451]">
                  {t(
                    locale,
                    'পশুর স্পষ্ট ছবি আপলোড করুন (PNG, JPEG বা WebP, সর্বোচ্চ ৪ এমবি)।',
                    'Upload a clear photo of this animal (PNG, JPEG, or WebP, up to 4 MB).',
                  )}
                </p>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-3">
              {view.uploadOwner && (
                <label className="inline-flex min-h-11 items-center gap-2.5 rounded-[12px] border border-[#1B5E52]/40 bg-[#EDF5F3] px-4 py-2 text-sm font-semibold text-[#0C302A] cursor-pointer hover:bg-[#DCECE8] transition-colors">
                  <WebIcon name="plus" className="h-4 w-4 shrink-0 text-[#1B5E52]" />
                  <span>
                    {view.animalHasPhoto
                      ? t(locale, 'পশুর ছবি পরিবর্তন করুন', 'Change animal photo')
                      : t(locale, 'পশুর ছবি আপলোড করুন', 'Upload animal photo')}
                  </span>
                  <input
                    className="sr-only"
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    disabled={view.busy || !!view.paused}
                    onChange={(e) => {
                      const file = e.target.files?.[0],
                        animalId = view.uploadAnimalId;
                      e.target.value = '';
                      if (file && animalId)
                        void workspace.act(async () =>
                          workspace.uploadAnimalPhoto(
                            animalId,
                            await file.arrayBuffer(),
                            file.type || 'image/jpeg',
                          ),
                        );
                    }}
                  />
                </label>
              )}

              <label className="inline-flex min-h-11 items-center gap-2.5 rounded-[12px] border border-[#DDE3E1] bg-[#F6F7F6] px-4 py-2 text-sm font-semibold text-[#17211F] cursor-pointer hover:bg-[#EDF5F3] transition-colors">
                <WebIcon name="file-check" className="h-4 w-4 shrink-0 text-[#1B5E52]" />
                <span>
                  {t(
                    locale,
                    'চিকিৎসার প্রমাণ আপলোড করুন (PNG / JPEG)',
                    'Upload clinical evidence (PNG / JPEG)',
                  )}
                </span>
                <input
                  className="sr-only"
                  type="file"
                  accept="image/png,image/jpeg"
                  disabled={view.busy || !!view.paused}
                  onChange={(e) => {
                    const file = e.target.files?.[0],
                      animalId = view.uploadAnimalId;
                    e.target.value = '';
                    if (file && animalId)
                      void workspace.act(async () =>
                        workspace.upload(
                          animalId,
                          await file.arrayBuffer(),
                          file.type,
                          true,
                        ),
                      );
                  }}
                />
              </label>
            </div>
          </section>
        )}

        {/* Primary Records Grid */}
        {filteredCards.length > 0 ? (
          <WorkspaceRecords
            cards={filteredCards}
            busy={controlsDisabled}
            locale={locale}
          />
        ) : (
          (view.section || (operations && !view.privateCode)) &&
          !view.busy &&
          !view.notice &&
          !view.form &&
          !(isFarmer && view.section === 'home') && (
            <EmptyWorkspaceState
              title={
                searchQuery ||
                speciesFilter !== 'all' ||
                statusFilter !== 'all' ||
                visitFilter !== 'all' ||
                adminFilter !== 'all'
                  ? t(locale, 'ফিল্টার অনুযায়ী কোনো তথ্য পাওয়া যায়নি।', 'No matching records found.')
                  : isVet && view.section === 'home'
                    ? t(locale, 'বর্তমানে কোনো নতুন ভিজিট অনুরোধ নেই।', 'No pending visit requests right now.')
                    : t(locale, 'এই তালিকা খালি।', 'No records to show.')
              }
              description={
                searchQuery ||
                speciesFilter !== 'all' ||
                statusFilter !== 'all' ||
                visitFilter !== 'all' ||
                adminFilter !== 'all'
                  ? t(locale, 'ফিল্টার পরিবর্তন করে অথবা অনুসন্ধান মুছে আবার দেখুন।', 'Try clearing your search or changing filters.')
                  : isVet
                    ? t(
                        locale,
                        'নতুন সময়সূচি প্রকাশ করতে “আমার সময়সূচি” ট্যাবে যান অথবা রোগের সতর্কতা দেখুন।',
                        'Open “My Schedule” to publish open consultation slots or review district disease alerts.',
                      )
                    : t(
                        locale,
                        'নতুন তথ্য যোগ করতে উপরের বাটন ব্যবহার করুন বা অন্য বিভাগ দেখুন।',
                        'Use the action buttons above to add new records or switch tabs.',
                      )
              }
            />
          )
        )}

        {/* Compact Area & Preferences Card on Home Overview (All main features live in the left sidebar!) */}
        {workspaceMode === 'care' &&
          view.section === 'home' &&
          (serviceNavActions.length > 0 || secondaryToolActions.length > 0) && (
            <WorkspaceActions
              actions={
                serviceNavActions.length > 0
                  ? serviceNavActions
                  : secondaryToolActions
              }
              secondaryActions={
                serviceNavActions.length > 0 ? secondaryToolActions : undefined
              }
              busy={controlsDisabled}
              layout="compact-grid"
              heading={
                serviceNavActions.length > 0
                  ? isVet
                    ? t(locale, 'চিকিৎসক সেবা ও টুলস', 'Clinical Services & Tools')
                    : t(locale, 'সেবা ও পছন্দ', 'Services & Preferences')
                  : t(locale, 'এলাকা ও বিজ্ঞপ্তি পছন্দ', 'Area & Notification Preferences')
              }
              locale={locale}
            />
          )}
      </div>

      {/* Modal Popup for All Forms (Add Farm, Register Animal, Book Visit, Vet Decisions, Prescriptions, etc.) */}
      {view.form && (
        <WorkbenchForm
          key={view.form.id}
          form={view.form}
          profile={view.profile}
          busy={view.busy || !!view.paused}
          submitting={view.busy}
          paused={!!view.paused}
          submitLabel={t(locale, 'সংরক্ষণ করুন', 'Save')}
          modal
          onSubmit={(values, formId) => void workspace.submit(values, formId)}
          onDismiss={() => workspace.dismiss()}
        />
      )}

      {/* Modal Popup for Private Animal Images */}
      {view.image && (
        <ModalDialog
          open
          onClose={() => workspace.dismiss()}
          title={t(locale, 'সংযুক্ত ছবি', 'Authorized Private Image')}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4">
            <Image
              unoptimized
              src={view.image}
              alt={t(locale, 'সংযুক্ত পশুর ছবি', 'Authorized private animal image')}
              width={600}
              height={600}
              className="max-h-[65vh] w-full rounded-[12px] border border-[#DDE3E1] object-contain"
            />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                icon="close"
                className="min-h-11"
                onClick={() => workspace.dismiss()}
              >
                {t(locale, 'বন্ধ করুন', 'Close image')}
              </Button>
            </div>
          </div>
        </ModalDialog>
      )}

      {/* Guided 3-Step Emergency Visit Wizard Modal */}
      {isFarmer && (
        <UrgentVisitModal
          open={urgentModalOpen}
          locale={locale}
          hasAdvisory={!!activeProfile?.features?.vetAdvisory}
          voiceEnabled={!!activeProfile?.features?.voice}
          onClose={() => setUrgentModalOpen(false)}
          onBooked={() => {
            setUrgentModalOpen(false);
            void workspace.act(() => workspace.home('visits'));
          }}
          onFindRegularVet={() => {
            void workspace.act(() => workspace.openVetDirectory());
          }}
          onOpenAdvisory={() => {
            void workspace.act(() => workspace.openVetAdvisories());
          }}
        />
      )}

      {/* Floating viewport toast so scrolled actions (like Start Consultation) always give immediate feedback */}
      {!view.busy && !!view.notice && view.notice !== dismissedNotice && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-40 flex max-w-md items-start gap-3 rounded-[14px] border border-[#1B5E52]/25 bg-[#0C302A] px-4 py-3 text-sm font-medium text-white shadow-lg"
        >
          <WebIcon name="check" className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD3C0]" />
          <span className="min-w-0 flex-1 break-words">
            {localizeText(view.notice, locale)}
          </span>
          {hasVoice && (
            <VoiceSpeakButton
              id={`toast-${view.notice}`}
              textBn={localizeText(view.notice, 'bn')}
              textEn={localizeText(view.notice, 'en')}
              locale={locale}
              variant="icon"
              dark
            />
          )}
          <button
            type="button"
            aria-label={t(locale, 'বার্তা বন্ধ করুন', 'Dismiss notification')}
            onClick={() => setDismissedNotice(view.notice)}
            className="shrink-0 rounded-md p-1 text-white/75 hover:bg-white/10 hover:text-white cursor-pointer"
          >
            <WebIcon name="close" className="h-4 w-4" />
          </button>
        </div>
      )}
    </WorkspaceLayout>
  );
}
