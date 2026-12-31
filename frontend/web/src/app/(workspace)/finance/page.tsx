'use client';

import Image from 'next/image';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  SYNC_PAUSED,
  CareFailure,
  type CareTransport,
} from '@palito/shared/care';
import {
  FinanceWorkspace,
  financeInitialView,
  type FinanceView,
} from '@palito/shared/finance-workspace';
import { resolveLiveRoleMeta } from '@palito/shared/workspace-presentation';
import { getFarmerPageVoiceGuide } from '@palito/shared/bangla-voice';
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
import { VoiceSpeakButton } from '@/features/bangla-voice';
import {
  FinanceSelectionModal,
  type FinancePickerMode,
} from '@/features/finance-selection-modal';
import {
  WorkspaceLayout,
  WorkspaceRecords,
  WorkspaceTabs,
} from '@/features/workspace-layout';
import { useWorkspaceSession } from '@/features/workspace-session';

const transport: CareTransport = async <T,>(path: string, request = {}) => {
  const r = request as Parameters<CareTransport>[1];
  const headers: Record<string, string> = {};
  if (r?.method && r.method !== 'GET') {
    headers['X-CSRF-Token'] = await csrf();
    if (r.key) headers['Idempotency-Key'] = r.key;
    if (r.version !== undefined) headers['If-Match'] = String(r.version);
  }
  if (r?.body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(`/api/v1${path}`, {
    method: r?.method ?? 'GET',
    signal: r?.signal,
    headers,
    credentials: 'same-origin',
    cache: 'no-store',
    body: r?.body === undefined ? undefined : JSON.stringify(r.body),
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

type FarmerFinanceTab = 'lending' | 'valuations' | 'insurance';
type InsuranceSubFilter = 'all' | 'SUBMITTED' | 'ACTIVE' | 'claims';
type BankFinanceTab =
  | 'all'
  | 'SUBMITTED'
  | 'ACTIVE'
  | 'SETTLED'
  | 'requests'
  | 'valuations';
type InsurerFinanceTab = 'all' | 'SUBMITTED' | 'ACTIVE' | 'claims';
type AdminFinanceTab = 'lending' | 'insurance' | 'reconcile';

export default function FinancePage() {
  const session = useWorkspaceSession();
  const [view, setView] = useState<FinanceView>(financeInitialView);
  const [lastWalletDisplay, setLastWalletDisplay] = useState<string | null>(null);
  const [workspace] = useState(
    () =>
      new FinanceWorkspace(
        transport,
        () => crypto.randomUUID(),
        (v) => {
          setView(v);
          const match = v.cards
            .find((card) => card.id === 'wallet-summary')
            ?.title.match(/BDT\s+[0-9.,]+/)?.[0];
          if (match) setLastWalletDisplay(match);
        },
      ),
  );

  // Persistent tab state & cached KPI metrics (so KPI cards NEVER vanish when opening an empty sub-tab!)
  const [farmerTab, setFarmerTab] = useState<FarmerFinanceTab>('lending');
  const [insuranceSub, setInsuranceSub] = useState<InsuranceSubFilter>('all');
  const [bankTab, setBankTab] = useState<BankFinanceTab>('all');
  const [insurerTab, setInsurerTab] = useState<InsurerFinanceTab>('all');
  const [adminTab, setAdminTab] = useState<AdminFinanceTab>('lending');
  const [pickerMode, setPickerMode] = useState<FinancePickerMode | null>(null);
  const [dismissedNotice, setDismissedNotice] = useState('');

  const preview = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (view.evidence) preview.current?.focus();
  }, [view.evidence]);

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
      if (document.visibilityState === 'visible')
        void workspace.act(() => workspace.open());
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
    const visibility = () =>
      document.visibilityState === 'hidden' ? clear() : load();
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', clear);
    window.addEventListener('pageshow', load);
    window.addEventListener('focus', refresh);
    window.addEventListener('offline', offline);
    window.addEventListener('online', reconnect);
    load();
    schedule();
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', load);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', reconnect);
      window.clearTimeout(timer);
      clear();
    };
  }, [workspace]);

  // Keep workspace synced when user switches language in persistent top bar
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

  const activeProfile = view.profile ?? session.profile;
  const locale = activeProfile
    ? normalizeLocale(activeProfile.locale)
    : session.locale;
  const roleMeta = resolveLiveRoleMeta(activeProfile);
  const controlsDisabled =
    view.busy || !!view.paused || !!view.form || !!view.evidence;

  const isFarmer = roleMeta.key === 'farmer';
  const isBank = roleMeta.key === 'bank';
  const isInsurer = roleMeta.key === 'insurer';
  const isVet = roleMeta.key === 'vet';
  const isAdmin = roleMeta.key === 'admin';

  // Live role-scoped KPI summary derived from loaded server records
  const pendingCount = view.cards.filter((card) =>
    /\b(SUBMITTED|PENDING|UNDER_REVIEW|REFERRED_TO_VET|APPROVED_AWAITING_PREMIUM)\b/i.test(
      `${card.title} ${card.lines.join(' ')}`,
    ),
  ).length;
  const activeCount = view.cards.filter((card) =>
    /\b(ACTIVE|APPROVED|SETTLED|PAID)\b/i.test(card.title),
  ).length;
  const pendingPaymentsCount = view.cards.filter(
    (card) =>
      card.id.startsWith('intent-') || card.id.startsWith('premium-intent-'),
  ).length;

  const hasVoice = isFarmer && !view.paused && !!activeProfile?.features?.voice;
  const financeVoiceGuide = getFarmerPageVoiceGuide(
    farmerTab === 'valuations'
      ? 'finance:valuations'
      : farmerTab === 'insurance'
        ? 'finance:insurance'
        : 'finance:lending',
  );

  // Consistent unified title per stakeholder (never jolts to a completely foreign screen!)
  const pageTitle = useMemo(() => {
    if (!view.profile) return t(locale, 'আর্থিক সেবা', 'Financial Services');
    if (isBank) return t(locale, 'ব্যাংক ঋণ ও মূল্যায়ন ডেস্ক', 'Bank Credit & Underwriting Desk');
    if (isInsurer) return t(locale, 'বীমা পলিসি ও দাবি ডেস্ক', 'Insurer Policy & Claims Desk');
    if (isVet) return t(locale, 'বীমা দাবি ক্লিনিক্যাল পর্যালোচনা', 'Vet Claim Clinical Reviews');
    if (isAdmin) return t(locale, 'আর্থিক লেজার ও সমন্বয়', 'Financial Ledger & Reconciliation');
    return t(locale, 'কৃষি ঋণ ও ওয়ালেট', 'Agri-Credit & Wallet');
  }, [view.profile, isBank, isInsurer, isVet, isAdmin, locale]);

  // Detect drill-down detail views (Installments, Loan Settlements, Collateral & Risk)
  const isDetailSubView =
    /Installments|Loan settlements|Collateral & risk/i.test(view.title);

  // Avoid duplicate empty notice banners when EmptyWorkspaceState is shown
  const suppressRedundantNotice =
    !view.busy &&
    view.profile &&
    !view.cards.length &&
    /No requests are waiting|No valuations recorded|No insurance settlements/i.test(
      view.notice,
    );

  // Persistent Role-Tailored Tabs
  const tabItems = useMemo(() => {
    if (!view.profile) return [];

    if (isFarmer) {
      return [
        {
          key: 'lending',
          label: t(locale, 'ওয়ালেট ও ঋণ', 'Wallet & Loans'),
          icon: 'wallet' as const,
          active: farmerTab === 'lending' && !isDetailSubView,
          onSelect: () => {
            setFarmerTab('lending');
            void workspace.act(() => workspace.home());
          },
        },
        {
          key: 'valuations',
          label: t(locale, 'মূল্যায়নের অনুরোধ', 'Valuation Requests'),
          icon: 'file-check' as const,
          active: farmerTab === 'valuations' && !isDetailSubView,
          onSelect: () => {
            setFarmerTab('valuations');
            void workspace.act(() => workspace.openValuationRequests());
          },
        },
        {
          key: 'insurance',
          label: t(locale, 'বীমা ও দাবি', 'Insurance & Claims'),
          icon: 'shield-check' as const,
          active: farmerTab === 'insurance' && !isDetailSubView,
          onSelect: () => {
            setFarmerTab('insurance');
            setInsuranceSub('all');
            void workspace.act(() => workspace.insuranceHome('all'));
          },
        },
      ];
    }

    if (isBank) {
      return [
        {
          key: 'all',
          label: t(locale, 'সব ঋণ', 'All Loans'),
          icon: 'landmark' as const,
          active: bankTab === 'all' && !isDetailSubView,
          onSelect: () => {
            setBankTab('all');
            void workspace.act(() => workspace.home('all'));
          },
        },
        {
          key: 'SUBMITTED',
          label: t(locale, 'ঋণ আবেদন', 'Loan Applications'),
          icon: 'clock' as const,
          active: bankTab === 'SUBMITTED' && !isDetailSubView,
          onSelect: () => {
            setBankTab('SUBMITTED');
            void workspace.act(() => workspace.home('SUBMITTED'));
          },
        },
        {
          key: 'ACTIVE',
          label: t(locale, 'সক্রিয় ঋণ', 'Active Loans'),
          icon: 'check' as const,
          active: bankTab === 'ACTIVE' && !isDetailSubView,
          onSelect: () => {
            setBankTab('ACTIVE');
            void workspace.act(() => workspace.home('ACTIVE'));
          },
        },
        {
          key: 'SETTLED',
          label: t(locale, 'নিষ্পত্তি ঋণ', 'Settled Loans'),
          icon: 'shield-check' as const,
          active: bankTab === 'SETTLED' && !isDetailSubView,
          onSelect: () => {
            setBankTab('SETTLED');
            void workspace.act(() => workspace.home('SETTLED'));
          },
        },
        {
          key: 'requests',
          label: t(locale, 'মূল্যায়নের অনুরোধ', 'Valuation Requests'),
          icon: 'file-check' as const,
          active: bankTab === 'requests' && !isDetailSubView,
          onSelect: () => {
            setBankTab('requests');
            void workspace.act(() => workspace.openValuationRequests());
          },
        },
        {
          key: 'valuations',
          label: t(locale, 'মূল্যায়ন ও ঝুঁকি', 'Valuations & Risk'),
          icon: 'bar-chart-3' as const,
          active: bankTab === 'valuations' && !isDetailSubView,
          onSelect: () => {
            setBankTab('valuations');
            void workspace.act(() => workspace.openBankValuations());
          },
        },
      ];
    }

    if (isInsurer) {
      return [
        {
          key: 'all',
          label: t(locale, 'বীমা সারাংশ', 'Overview'),
          icon: 'shield-check' as const,
          active: insurerTab === 'all',
          onSelect: () => {
            setInsurerTab('all');
            void workspace.act(() => workspace.insuranceHome('all'));
          },
        },
        {
          key: 'SUBMITTED',
          label: t(locale, 'পলিসি আবেদন', 'Policy Applications'),
          icon: 'clock' as const,
          active: insurerTab === 'SUBMITTED',
          onSelect: () => {
            setInsurerTab('SUBMITTED');
            void workspace.act(() => workspace.insuranceHome('SUBMITTED'));
          },
        },
        {
          key: 'ACTIVE',
          label: t(locale, 'সক্রিয় পলিসি', 'Active Policies'),
          icon: 'check' as const,
          active: insurerTab === 'ACTIVE',
          onSelect: () => {
            setInsurerTab('ACTIVE');
            void workspace.act(() => workspace.insuranceHome('ACTIVE'));
          },
        },
        {
          key: 'claims',
          label: t(locale, 'বীমা দাবি', 'Claims & Settlements'),
          icon: 'file-check' as const,
          active: insurerTab === 'claims',
          onSelect: () => {
            setInsurerTab('claims');
            void workspace.act(() => workspace.insuranceHome('claims'));
          },
        },
      ];
    }

    if (isAdmin) {
      return [
        {
          key: 'lending',
          label: t(locale, 'ঋণ ও লেজার', 'Loans & Ledger'),
          icon: 'landmark' as const,
          active: adminTab === 'lending',
          onSelect: () => {
            setAdminTab('lending');
            void workspace.act(() => workspace.home());
          },
        },
        {
          key: 'insurance',
          label: t(locale, 'বীমা ও দাবি', 'Insurance & Claims'),
          icon: 'shield-check' as const,
          active: adminTab === 'insurance',
          onSelect: () => {
            setAdminTab('insurance');
            void workspace.act(() => workspace.insuranceHome('all'));
          },
        },
        {
          key: 'reconcile',
          label: t(locale, 'লেজার সমন্বয় যাচাই', 'Ledger Reconciliation'),
          icon: 'bar-chart-3' as const,
          active: adminTab === 'reconcile',
          onSelect: () => {
            setAdminTab('reconcile');
            void workspace.act(() => workspace.openReconcile());
          },
        },
      ];
    }

    return [];
  }, [
    view.profile,
    isFarmer,
    isBank,
    isInsurer,
    isAdmin,
    farmerTab,
    bankTab,
    insurerTab,
    adminTab,
    isDetailSubView,
    locale,
    workspace,
  ]);

  const displayedWallet = lastWalletDisplay
    ? localizeText(lastWalletDisplay, locale)
    : t(locale, '৳০.০০', 'BDT 0.00');

  return (
    <WorkspaceLayout
      area="finance"
      profile={activeProfile}
      title={pageTitle}
      busy={controlsDisabled}
      paused={!!view.paused}
      headerActions={
        <>
          {isFarmer && view.profile && (
            <>
              <Button
                variant="primary"
                icon="landmark"
                className="min-h-11"
                disabled={controlsDisabled}
                onClick={() => setPickerMode('collateral')}
              >
                {t(locale, 'জামানত ও ঋণ কোট', 'Collateral & Quote')}
              </Button>
              <Button
                variant="secondary"
                icon="shield-check"
                className="min-h-11 bg-white"
                disabled={controlsDisabled}
                onClick={() => setPickerMode('policy')}
              >
                {t(locale, 'নতুন বীমা আবেদন', 'Apply for Policy')}
              </Button>
            </>
          )}
          {hasVoice && (
            <VoiceSpeakButton
              id={`guide-finance-${farmerTab}`}
              textBn={financeVoiceGuide.bn}
              textEn={financeVoiceGuide.en}
              locale={locale}
              variant="guide"
            />
          )}
        </>
      }
      refresh={{
        label: t(locale, 'তথ্য হালনাগাদ', 'Refresh'),
        run: () => void workspace.refresh(),
      }}
    >
      {view.paused && !view.form && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-[14px] border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm font-semibold text-[#92400E]"
        >
          <WebIcon name="alert" className="h-5 w-5 shrink-0" />
          <span>{localizeText(SYNC_PAUSED, locale)}</span>
        </div>
      )}

      {/* Consistent Financial KPI Strip (ALWAYS visible when signed into Finance — never vanishes on empty tabs!) */}
      {view.profile && (
        <section
          aria-label={t(locale, 'আর্থিক সারসংক্ষেপ', 'Financial summary')}
          className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {isFarmer ? (
            <KpiCard
              label={t(locale, 'ওয়ালেট ব্যালেন্স', 'Ledger Balance')}
              value={displayedWallet}
              icon="wallet"
              tone="brand"
            />
          ) : (
            <KpiCard
              label={
                isBank
                  ? t(locale, 'ব্যাংক রেকর্ড', 'Bank Records')
                  : isInsurer
                    ? t(locale, 'বীমা রেকর্ড', 'Insurance Records')
                    : isVet
                      ? t(locale, 'রেফার্ড দাবি', 'Referred Claims')
                      : t(locale, 'মোট রেকর্ড', 'Total Records')
              }
              value={formatLocaleNumber(view.cards.length, locale)}
              icon="landmark"
              tone="brand"
            />
          )}
          <KpiCard
            label={
              isBank
                ? t(locale, 'আন্ডাররাইটিং বাকি', 'Pending Review')
                : isInsurer
                  ? t(locale, 'সিদ্ধান্ত বাকি', 'Pending Review')
                  : isVet
                    ? t(locale, 'মতামত বাকি', 'Awaiting Opinion')
                    : t(locale, 'চলমান আবেদন', 'Pending Items')
            }
            value={formatLocaleNumber(pendingCount, locale)}
            icon="clock"
            tone={pendingCount > 0 ? 'warning' : 'neutral'}
          />
          <KpiCard
            label={
              isInsurer
                ? t(locale, 'সক্রিয় ও নিষ্পত্তি', 'Active / Settled')
                : t(locale, 'অনুমোদিত ও সক্রিয়', 'Active / Approved')
            }
            value={formatLocaleNumber(activeCount, locale)}
            icon="shield-check"
            tone="success"
          />
          <KpiCard
            label={
              pendingPaymentsCount > 0
                ? t(locale, 'অপেক্ষমাণ পেমেন্ট', 'Pending Payments')
                : t(locale, 'মোট প্রদর্শিত', 'Visible Records')
            }
            value={formatLocaleNumber(
              pendingPaymentsCount > 0 ? pendingPaymentsCount : view.cards.length,
              locale,
            )}
            icon={pendingPaymentsCount > 0 ? 'alert' : 'file-check'}
            tone={pendingPaymentsCount > 0 ? 'warning' : 'info'}
          />
        </section>
      )}

      {/* Persistent Unified Financial Tabs (Zero disappearing tabs / zero [Back to ...] tab-bar hacks!) */}
      {view.profile && tabItems.length > 0 && (
        <WorkspaceTabs
          label={t(locale, 'আর্থিক বিভাগসমূহ', 'Financial queues')}
          busy={controlsDisabled}
          items={tabItems}
          rightSlot={
            isFarmer && farmerTab === 'valuations' ? (
              <Button
                variant="primary"
                size="sm"
                icon="plus"
                className="min-h-11"
                disabled={controlsDisabled}
                onClick={() => setPickerMode('valuation')}
              >
                {t(locale, 'ব্যাংক মূল্যায়নের অনুরোধ', 'Request Bank Valuation')}
              </Button>
            ) : isFarmer && farmerTab === 'insurance' ? (
              <Button
                variant="primary"
                size="sm"
                icon="plus"
                className="min-h-11"
                disabled={controlsDisabled}
                onClick={() => setPickerMode('policy')}
              >
                {t(locale, 'নতুন বীমা আবেদন', 'Apply for Policy')}
              </Button>
            ) : undefined
          }
        />
      )}

      {/* Sub-Filter Bar inside Farmer Insurance Tab (Clean pill bar matching Care filters!) */}
      {view.profile && isFarmer && farmerTab === 'insurance' && !isDetailSubView && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white p-3.5 shadow-2xs">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                ['all', t(locale, 'সব বীমা ও দাবি', 'All Insurance & Claims')],
                ['SUBMITTED', t(locale, 'পলিসি আবেদন', 'Policy Applications')],
                ['ACTIVE', t(locale, 'সক্রিয় পলিসি', 'Active Policies')],
                ['claims', t(locale, 'বীমা দাবি', 'Claims')],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                aria-pressed={insuranceSub === val}
                disabled={controlsDisabled}
                onClick={() => {
                  setInsuranceSub(val);
                  void workspace.act(() => workspace.insuranceHome(val));
                }}
                className={`min-h-11 rounded-[10px] border px-3 py-1.5 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                  insuranceSub === val
                    ? 'border-[#15803D] bg-[#15803D] text-white'
                    : 'border-[#E2E8F0] bg-[#F8FAFC] text-[#475569] hover:bg-[#EBF4EE]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Breadcrumb Bar when inside a Detail Sub-View (Installments, Settlements, Collateral & Risk) */}
      {isDetailSubView && view.profile && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white px-4 py-3 shadow-2xs">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon="chevron-right"
              className="min-h-11"
              disabled={controlsDisabled}
              onClick={() => {
                if (isBank && bankTab === 'valuations') {
                  void workspace.act(() => workspace.openBankValuations());
                } else {
                  void workspace.act(() => workspace.home());
                }
              }}
            >
              {t(locale, 'তালিকায় ফিরে যান', 'Back to list')}
            </Button>
            <span className="text-sm font-bold text-[#1F2937]">
              {localizeText(view.title, locale)}
            </span>
          </div>
        </div>
      )}

      {/* Full-Width 12-Column Primary Records & Status */}
      <div className="space-y-5">
        {(view.busy || (!!view.notice && !suppressRedundantNotice)) && (
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-[14px] border border-[#E2E8F0] bg-white px-4 py-3 text-sm font-medium text-[#1F2937] shadow-2xs"
          >
            <WebIcon
              name={view.busy ? 'clock' : 'landmark'}
              className="h-4 w-4 shrink-0 text-[#15803D]"
            />
            <span className="min-w-0 break-words">
              {view.busy
                ? t(locale, 'অপেক্ষা করুন…', 'Please wait…')
                : localizeText(view.notice, locale)}
            </span>
          </div>
        )}

        {view.profile && !view.busy && !view.cards.length && !view.form && (
          <EmptyWorkspaceState
            title={
              isFarmer && farmerTab === 'valuations'
                ? t(locale, 'কোনো চলমান মূল্যায়ন অনুরোধ নেই', 'No open valuation requests')
                : isFarmer && farmerTab === 'insurance'
                  ? t(locale, 'কোনো বীমা পলিসি বা দাবি নেই', 'No insurance policies or claims yet')
                  : t(locale, 'কোনো রেকর্ড পাওয়া যায়নি', 'No records to show')
            }
            description={
              isFarmer && farmerTab === 'valuations'
                ? t(
                    locale,
                    'ঋণ কোট পাওয়ার আগে ব্যাংকের মাধ্যমে আপনার পশুর মূল্যায়নের অনুরোধ পাঠান।',
                    'Request an independent bank assessment for one of your active animals to unlock loan quotes.',
                  )
                : isFarmer && farmerTab === 'insurance'
                  ? t(
                      locale,
                      'আপনার সক্রিয় পশুর সুরক্ষার জন্য নতুন বীমা পলিসির আবেদন করুন।',
                      'Apply for a new livestock insurance policy to protect your active animals.',
                    )
                  : t(
                      locale,
                      'উপরের বিভাগ পরিবর্তন করুন অথবা নতুন আবেদন শুরু করুন।',
                      'Switch tabs above or start a new financial workflow.',
                    )
            }
            action={
              isFarmer && farmerTab === 'valuations' ? (
                <Button
                  variant="primary"
                  icon="plus"
                  className="min-h-11"
                  onClick={() => setPickerMode('valuation')}
                >
                  {t(locale, 'ব্যাংক মূল্যায়নের অনুরোধ পাঠান', 'Request Bank Valuation')}
                </Button>
              ) : isFarmer && farmerTab === 'insurance' ? (
                <Button
                  variant="primary"
                  icon="shield-check"
                  className="min-h-11"
                  onClick={() => setPickerMode('policy')}
                >
                  {t(locale, 'নতুন বীমা আবেদন করুন', 'Apply for Policy')}
                </Button>
              ) : isFarmer ? (
                <Button
                  variant="primary"
                  icon="landmark"
                  className="min-h-11"
                  onClick={() => setPickerMode('collateral')}
                >
                  {t(locale, 'জামানত যাচাই ও ঋণ কোট দেখুন', 'Check Collateral & Loan Quote')}
                </Button>
              ) : undefined
            }
          />
        )}

        <WorkspaceRecords
          cards={view.cards}
          busy={controlsDisabled}
          locale={locale}
        />
      </div>

      {/* Modal Popup for All Financial Forms */}
      {view.form && (
        <WorkbenchForm
          key={view.form.id}
          form={view.form}
          profile={view.profile}
          busy={view.busy || !!view.paused}
          submitting={view.busy}
          paused={!!view.paused}
          submitLabel={t(locale, 'জমা দিন', 'Submit')}
          accent="amber"
          modal
          onSubmit={(values, formId) => void workspace.submit(values, formId)}
          onDismiss={() => workspace.dismiss()}
        />
      )}

      {/* Modal Popup for Claim Evidence Preview */}
      {view.evidence && (
        <ModalDialog
          open
          onClose={() => workspace.dismiss()}
          title={localizeText(view.evidence.title, locale)}
          maxWidth="max-w-2xl"
        >
          <div className="space-y-4">
            <h2 ref={preview} tabIndex={-1} className="sr-only">
              {localizeText(view.evidence.title, locale)}
            </h2>
            <Image
              unoptimized
              alt={t(locale, 'বীমা দাবির প্রমাণ ছবি', 'Private claim evidence')}
              src={view.evidence.image}
              width={768}
              height={768}
              className="h-auto max-h-[65vh] w-full rounded-[12px] border border-[#E2E8F0] object-contain"
            />
            <div className="flex justify-end">
              <Button
                variant="outline"
                icon="close"
                className="min-h-11"
                type="button"
                onClick={() => workspace.dismiss()}
              >
                {t(locale, 'প্রমাণ বন্ধ করুন', 'Close evidence')}
              </Button>
            </div>
          </div>
        </ModalDialog>
      )}

      {/* Interactive Animal Picker Modal for Policy, Valuation, and Collateral/Quote */}
      {isFarmer && (
        <FinanceSelectionModal
          mode={pickerMode}
          locale={locale}
          onClose={() => setPickerMode(null)}
          onRequestValuation={(animal) => {
            void workspace.act(() => workspace.openRequestValuation(animal));
          }}
          onRequestQuote={(animal, valuationId, maxCapMinor) => {
            workspace.openLoanQuoteForm(animal, valuationId, maxCapMinor);
          }}
          onApplyPolicy={(animal) => {
            void workspace.act(() => workspace.openApplyPolicyForm(animal));
          }}
        />
      )}
      {view.disclosure && (
        <p
          role="note"
          className="border-t border-[#E2E8F0] pt-3 text-xs text-[#64748B]"
        >
          {localizeText(view.disclosure, locale)}
        </p>
      )}

      {/* Floating viewport toast so financial actions always give immediate visible feedback */}
      {!view.busy &&
        !!view.notice &&
        !suppressRedundantNotice &&
        view.notice !== dismissedNotice && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 right-5 z-40 flex max-w-md items-start gap-3 rounded-[14px] border border-[#15803D]/25 bg-[#0A401E] px-4 py-3 text-sm font-medium text-white shadow-lg"
          >
            <WebIcon name="landmark" className="mt-0.5 h-4 w-4 shrink-0 text-[#86EFAC]" />
            <span className="min-w-0 flex-1 break-words">
              {localizeText(view.notice, locale)}
            </span>
            {hasVoice && (
              <VoiceSpeakButton
                id={`finance-toast-${view.notice}`}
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
