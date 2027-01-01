'use client';

import Image from 'next/image';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  SYNC_PAUSED,
  CareFailure,
  type CareCard,
  type CareTransport,
} from '@palito/shared/care';
import {
  FinanceWorkspace,
  financeInitialView,
  type FinanceView,
} from '@palito/shared/finance-workspace';
import { resolveLiveRoleMeta } from '@palito/shared/workspace-presentation';
import {
  banglaDigits,
  getFarmerPageVoiceGuide,
} from '@palito/shared/bangla-voice';
import {
  formatLocaleNumber,
  localizeText,
  normalizeLocale,
  t,
  toBanglaDigits,
  type UiLocale,
} from '@palito/shared/i18n';
import { csrf } from '@/lib/csrf';
import {
  Badge,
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
        (Array.isArray(payload?.message) ? payload?.message[0] : payload?.message);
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

type FarmerFinanceTab = 'wallet' | 'loans' | 'valuations' | 'insurance';
type LedgerDirectionFilter = 'all' | 'CREDIT' | 'DEBIT';
type FarmerLoanStatusFilter = 'all' | 'SUBMITTED' | 'APPROVED' | 'ACTIVE' | 'SETTLED';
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

function formatBdtWithCommas(rawBdt: string, locale: UiLocale): string {
  const numMatch = /([0-9][0-9,]*(?:\.[0-9]{1,2})?)/.exec(rawBdt);
  if (!numMatch) return localizeText(rawBdt, locale);
  const clean = numMatch[1]!.replace(/,/g, '');
  const [wholeRaw, frac] = clean.split('.');
  const withCommas = (wholeRaw ?? '0').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const formatted = frac !== undefined ? `${withCommas}.${frac}` : withCommas;
  return locale === 'bn' ? `৳${toBanglaDigits(formatted)}` : `BDT ${formatted}`;
}

function formatBdtForSpeech(rawBdt: string, locale: UiLocale): string {
  const numMatch = /([0-9][0-9,]*(?:\.[0-9]{1,2})?)/.exec(rawBdt);
  if (!numMatch) return localizeText(rawBdt, locale);
  const clean = numMatch[1]!.replace(/,/g, '');
  const [wholeRaw, frac] = clean.split('.');
  const whole = wholeRaw ?? '0';
  const spokenAmount = frac && frac !== '00' ? `${whole}.${frac}` : whole;
  return locale === 'bn'
    ? `${banglaDigits(spokenAmount)} টাকা`
    : `BDT ${spokenAmount}`;
}

function isLedgerCard(card: CareCard): boolean {
  return (
    /Recent ledger entries|সাম্প্রতিক লেজার/i.test(card.group ?? '') ||
    /^লেজার এন্ট্রি/i.test(card.title)
  );
}

function isLoanCard(card: CareCard): boolean {
  return (
    /ঋণসমূহ|Loans/i.test(card.group ?? '') ||
    /^ঋণ · Loan/i.test(card.title)
  );
}

function isPendingIntentCard(card: CareCard): boolean {
  return card.id.startsWith('intent-') || card.id.startsWith('premium-intent-');
}

function matchesSearch(card: CareCard, query: string, locale: UiLocale): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    card.title,
    localizeText(card.title, locale),
    ...card.lines,
    ...card.lines.map((l) => localizeText(l, locale)),
  ]
    .join(' ')
    .toLowerCase();
  return haystack.includes(q);
}

interface ParsedLedgerRow {
  card: CareCard;
  direction: 'CREDIT' | 'DEBIT';
  rawAmount: string;
  timestamp: string;
  description: string;
}

function parseLedgerCard(card: CareCard): ParsedLedgerRow {
  const direction: 'CREDIT' | 'DEBIT' = /\bDEBIT\b/i.test(card.title)
    ? 'DEBIT'
    : 'CREDIT';
  const amountMatch = /BDT\s+[0-9][0-9,]*(?:\.[0-9]{1,2})?/i.exec(card.title);
  const rawAmount = amountMatch?.[0] ?? 'BDT 0.00';
  const timestamp = card.lines[0] ?? '';
  const description = card.lines[1] ?? 'Balanced double-entry leg';
  return { card, direction, rawAmount, timestamp, description };
}

export default function FinancePage() {
  return (
    <Suspense fallback={null}>
      <FinancePageInner />
    </Suspense>
  );
}

function FinancePageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const requestedTab = searchParams.get('tab');
  const requestedTabRef = useRef(requestedTab);
  requestedTabRef.current = requestedTab;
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

  // Persistent tab state & client-side search/filter controls
  const [farmerTab, setFarmerTab] = useState<FarmerFinanceTab>('wallet');
  const [ledgerDirection, setLedgerDirection] =
    useState<LedgerDirectionFilter>('all');
  const [farmerLoanFilter, setFarmerLoanFilter] =
    useState<FarmerLoanStatusFilter>('all');
  const [insuranceSub, setInsuranceSub] = useState<InsuranceSubFilter>('all');
  const [bankTab, setBankTab] = useState<BankFinanceTab>('all');
  const [insurerTab, setInsurerTab] = useState<InsurerFinanceTab>('all');
  const [adminTab, setAdminTab] = useState<AdminFinanceTab>('lending');
  const [searchQuery, setSearchQuery] = useState('');
  const [pickerMode, setPickerMode] = useState<FinancePickerMode | null>(null);
  const [dismissedNotice, setDismissedNotice] = useState('');

  const preview = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (view.evidence) preview.current?.focus();
  }, [view.evidence]);

  const applyTabState = useCallback((tab: string | null) => {
    if (!tab) return;
    if (
      tab === 'wallet' ||
      tab === 'loans' ||
      tab === 'valuations' ||
      tab === 'insurance'
    ) {
      setFarmerTab(tab);
    }
    if (
      tab === 'all' ||
      tab === 'SUBMITTED' ||
      tab === 'ACTIVE' ||
      tab === 'SETTLED' ||
      tab === 'requests' ||
      tab === 'valuations'
    ) {
      setBankTab(tab);
    }
    if (
      tab === 'all' ||
      tab === 'SUBMITTED' ||
      tab === 'ACTIVE' ||
      tab === 'claims'
    ) {
      setInsurerTab(tab);
    }
    if (tab === 'lending' || tab === 'insurance' || tab === 'reconcile') {
      setAdminTab(tab);
    }
  }, []);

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
      if (document.visibilityState === 'visible') {
        const tab = requestedTabRef.current;
        applyTabState(tab);
        void workspace.act(() =>
          tab ? workspace.openTab(tab) : workspace.open(),
        );
      }
    };
    const refresh = () => {
      if (document.visibilityState === 'visible') {
        void Promise.resolve(workspace.sync()).finally(schedule);
      }
    };
    const offline = () => workspace.disconnect();
    const reconnect = () => {
      if (document.visibilityState !== 'visible') return;
      if (workspace.view.profile)
        void Promise.resolve(workspace.sync(true)).finally(schedule);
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
    mountedRef.current = true;
    schedule();
    return () => {
      active = false;
      mountedRef.current = false;
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', clear);
      window.removeEventListener('pageshow', load);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', reconnect);
      window.clearTimeout(timer);
      clear();
    };
  }, [workspace, applyTabState]);

  const lastNavigatedTabRef = useRef<string | null>(requestedTab);
  useEffect(() => {
    if (!mountedRef.current) return;
    if (lastNavigatedTabRef.current === requestedTab) return;
    lastNavigatedTabRef.current = requestedTab;
    setSearchQuery('');
    setLedgerDirection('all');
    setFarmerLoanFilter('all');
    setInsuranceSub('all');
    applyTabState(requestedTab);
    void workspace.act(() =>
      requestedTab ? workspace.openTab(requestedTab) : workspace.open(),
    );
  }, [requestedTab, applyTabState, workspace]);

  const syncFinanceUrl = useCallback(
    (tab: string) => {
      lastNavigatedTabRef.current = tab;
      router.replace(`/finance?tab=${tab}`, { scroll: false });
    },
    [router],
  );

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

  // Detect drill-down detail views (Installments, Loan Settlements, Collateral & Risk)
  const isDetailSubView =
    /Installments|Loan settlements|Collateral & risk/i.test(view.title);

  const isHomePayloadLoaded = useMemo(
    () =>
      !isDetailSubView &&
      (view.cards.some((c) => c.id === 'wallet-summary') ||
        /Lending & ledger sandbox|স্যান্ডবক্স ঋণ ও লেজার/i.test(view.title)),
    [view.cards, view.title, isDetailSubView],
  );

  // Partition Farmer's home cards cleanly into Wallet, Pending Payments, Ledger, and Loans
  const walletSummaryCard = useMemo(
    () => view.cards.find((card) => card.id === 'wallet-summary') ?? null,
    [view.cards],
  );
  const pendingIntentCards = useMemo(
    () => view.cards.filter(isPendingIntentCard),
    [view.cards],
  );
  const ledgerRows = useMemo(
    () => view.cards.filter(isLedgerCard).map(parseLedgerCard),
    [view.cards],
  );
  const loanCards = useMemo(
    () => view.cards.filter(isLoanCard),
    [view.cards],
  );

  // Filtered ledger rows (Farmer Wallet & Ledger tab)
  const filteredLedgerRows = useMemo(() => {
    return ledgerRows.filter((row) => {
      if (ledgerDirection !== 'all' && row.direction !== ledgerDirection) {
        return false;
      }
      return matchesSearch(row.card, searchQuery, locale);
    });
  }, [ledgerRows, ledgerDirection, searchQuery, locale]);

  // Filtered farmer loan cards (Farmer Loans tab)
  const filteredFarmerLoans = useMemo(() => {
    return loanCards.filter((card) => {
      if (
        farmerLoanFilter !== 'all' &&
        !new RegExp(`\\b${farmerLoanFilter}\\b`, 'i').test(card.title)
      ) {
        return false;
      }
      return matchesSearch(card, searchQuery, locale);
    });
  }, [loanCards, farmerLoanFilter, searchQuery, locale]);

  // Filtered generic cards (Valuations, Insurance, Detail subviews, and Staff desks)
  const filteredGenericCards = useMemo(
    () => view.cards.filter((card) => matchesSearch(card, searchQuery, locale)),
    [view.cards, searchQuery, locale],
  );

  // Live role-scoped KPI summary derived from loaded server records
  const pendingCount = view.cards.filter((card) =>
    /\b(SUBMITTED|PENDING|UNDER_REVIEW|REFERRED_TO_VET|APPROVED_AWAITING_PREMIUM)\b/i.test(
      `${card.title} ${card.lines.join(' ')}`,
    ),
  ).length;
  const activeCount = view.cards.filter((card) =>
    /\b(ACTIVE|APPROVED|SETTLED|PAID)\b/i.test(card.title),
  ).length;
  const pendingPaymentsCount = pendingIntentCards.length;

  const hasVoice = isFarmer && !view.paused && !!activeProfile?.features?.voice;
  const financeVoiceGuide = getFarmerPageVoiceGuide(
    farmerTab === 'valuations'
      ? 'finance:valuations'
      : farmerTab === 'insurance'
        ? 'finance:insurance'
        : farmerTab === 'loans'
          ? 'finance:loans'
          : 'finance:wallet',
  );

  const pageTitle = useMemo(() => {
    if (!view.profile) return t(locale, 'আর্থিক সেবা', 'Financial Services');
    if (isBank)
      return t(locale, 'ব্যাংক ঋণ ও মূল্যায়ন ডেস্ক', 'Bank Credit & Underwriting Desk');
    if (isInsurer)
      return t(locale, 'বীমা পলিসি ও দাবি ডেস্ক', 'Insurer Policy & Claims Desk');
    if (isVet)
      return t(locale, 'বীমা দাবি ক্লিনিক্যাল পর্যালোচনা', 'Vet Claim Clinical Reviews');
    if (isAdmin)
      return t(locale, 'আর্থিক লেজার ও সমন্বয়', 'Financial Ledger & Reconciliation');
    return t(locale, 'কৃষি ঋণ ও ওয়ালেট', 'Agri-Credit & Wallet');
  }, [view.profile, isBank, isInsurer, isVet, isAdmin, locale]);

  const suppressRedundantNotice =
    !view.busy &&
    view.profile &&
    !view.cards.length &&
    /No requests are waiting|No valuations recorded|No insurance settlements/i.test(
      view.notice,
    );

  // Persistent Role-Tailored Tabs (Farmer splits Wallet & Ledger vs Loans cleanly!)
  const tabItems = useMemo(() => {
    if (!view.profile) return [];

    if (isFarmer) {
      return [
        {
          key: 'wallet',
          label: t(locale, 'ওয়ালেট ও লেজার', 'Wallet & Ledger'),
          icon: 'wallet' as const,
          count: isHomePayloadLoaded
            ? ledgerRows.length + pendingIntentCards.length
            : undefined,
          active: farmerTab === 'wallet' && !isDetailSubView,
          onSelect: () => {
            setFarmerTab('wallet');
            setSearchQuery('');
            setLedgerDirection('all');
            if (!isHomePayloadLoaded) {
              void workspace.act(() => workspace.home());
            }
          },
        },
        {
          key: 'loans',
          label: t(locale, 'কৃষি ঋণ', 'Loans'),
          icon: 'landmark' as const,
          count: isHomePayloadLoaded ? loanCards.length : undefined,
          active: farmerTab === 'loans' && !isDetailSubView,
          onSelect: () => {
            setFarmerTab('loans');
            setSearchQuery('');
            setFarmerLoanFilter('all');
            if (!isHomePayloadLoaded) {
              void workspace.act(() => workspace.home());
            }
          },
        },
        {
          key: 'valuations',
          label: t(locale, 'মূল্যায়নের অনুরোধ', 'Valuations'),
          icon: 'file-check' as const,
          active: farmerTab === 'valuations' && !isDetailSubView,
          onSelect: () => {
            setFarmerTab('valuations');
            setSearchQuery('');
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
            setSearchQuery('');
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
            setSearchQuery('');
            void workspace.act(() => workspace.home('all'));
          },
        },
        {
          key: 'SUBMITTED',
          label: t(locale, 'ঋণ আবেদন', 'Applications'),
          icon: 'clock' as const,
          active: bankTab === 'SUBMITTED' && !isDetailSubView,
          onSelect: () => {
            setBankTab('SUBMITTED');
            setSearchQuery('');
            void workspace.act(() => workspace.home('SUBMITTED'));
          },
        },
        {
          key: 'ACTIVE',
          label: t(locale, 'সক্রিয় ঋণ', 'Active'),
          icon: 'check' as const,
          active: bankTab === 'ACTIVE' && !isDetailSubView,
          onSelect: () => {
            setBankTab('ACTIVE');
            setSearchQuery('');
            void workspace.act(() => workspace.home('ACTIVE'));
          },
        },
        {
          key: 'SETTLED',
          label: t(locale, 'নিষ্পত্তি ঋণ', 'Settled'),
          icon: 'shield-check' as const,
          active: bankTab === 'SETTLED' && !isDetailSubView,
          onSelect: () => {
            setBankTab('SETTLED');
            setSearchQuery('');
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
            setSearchQuery('');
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
            setSearchQuery('');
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
            setSearchQuery('');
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
            setSearchQuery('');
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
            setSearchQuery('');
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
            setSearchQuery('');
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
            setSearchQuery('');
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
            setSearchQuery('');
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
            setSearchQuery('');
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
    isHomePayloadLoaded,
    ledgerRows.length,
    pendingIntentCards.length,
    loanCards.length,
    locale,
    workspace,
  ]);

  const rawWalletBdt = lastWalletDisplay ?? 'BDT 0.00';
  const displayedWallet = formatBdtWithCommas(rawWalletBdt, locale);

  // Extract clean wallet account short code from walletSummaryCard
  const walletAccountCode = useMemo(() => {
    const line0 = walletSummaryCard?.lines[0] ?? '';
    const m = /USER_WALLET:([a-z0-9-]+)/i.exec(line0);
    return m ? `#${m[1]!.slice(-8)}` : '#00000001';
  }, [walletSummaryCard]);

  // Focused, strictly scoped voiceover for ONLY the Wallet Summary Strip
  const walletOnlySpeech = useMemo(() => {
    const bn = `পালিতো ওয়ালেট। বর্তমান ব্যালেন্স ${formatBdtForSpeech(rawWalletBdt, 'bn')}। অ্যাকাউন্ট নম্বর ${banglaDigits(walletAccountCode.replace('#', ''))}। সমন্বিত লেজার অ্যাকাউন্ট।`;
    const en = `Palito Wallet. Current balance ${formatBdtForSpeech(rawWalletBdt, 'en')}. Account ${walletAccountCode}. Integrated ledger account.`;
    return { bn, en };
  }, [rawWalletBdt, walletAccountCode]);

  const showFarmerWalletView =
    !!view.profile && isFarmer && farmerTab === 'wallet' && !isDetailSubView;
  const showFarmerLoansView =
    !!view.profile && isFarmer && farmerTab === 'loans' && !isDetailSubView;
  const showGenericView =
    !!view.profile && !showFarmerWalletView && !showFarmerLoansView;

  const hasActiveFilter =
    searchQuery.trim().length > 0 ||
    (showFarmerWalletView && ledgerDirection !== 'all') ||
    (showFarmerLoansView && farmerLoanFilter !== 'all');

  const clearFilters = () => {
    setSearchQuery('');
    setLedgerDirection('all');
    setFarmerLoanFilter('all');
  };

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
          className="flex items-center gap-3 rounded-[14px] border border-[#F2DCA8] bg-[#FEF9EE] p-3.5 text-sm font-semibold text-[#9A5B13]"
        >
          <WebIcon name="alert" className="h-5 w-5 shrink-0" />
          <span>{localizeText(SYNC_PAUSED, locale)}</span>
        </div>
      )}

      {/* Compact Financial KPI Strip */}
      {view.profile && (
        <section
          aria-label={t(locale, 'আর্থিক সারসংক্ষেপ', 'Financial summary')}
          className="grid grid-cols-2 lg:grid-cols-4 gap-2.5"
        >
          {isFarmer ? (
            <KpiCard
              label={t(locale, 'ওয়ালেট ব্যালেন্স', 'Wallet Balance')}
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
                : isFarmer && isHomePayloadLoaded
                  ? t(locale, 'মোট লেনদেন', 'Ledger Entries')
                  : t(locale, 'মোট প্রদর্শিত', 'Visible Records')
            }
            value={formatLocaleNumber(
              pendingPaymentsCount > 0
                ? pendingPaymentsCount
                : isFarmer && isHomePayloadLoaded
                  ? ledgerRows.length
                  : view.cards.length,
              locale,
            )}
            icon={pendingPaymentsCount > 0 ? 'alert' : 'file-check'}
            tone={pendingPaymentsCount > 0 ? 'warning' : 'info'}
          />
        </section>
      )}

      {/* Persistent Unified Financial Tabs (Sidebar handles desktop navigation; keep horizontal tabs on < lg and CTA slot on all sizes) */}
      {view.profile && tabItems.length > 0 && (
        <WorkspaceTabs
          label={t(locale, 'আর্থিক বিভাগসমূহ', 'Financial sections')}
          busy={controlsDisabled}
          hideTabsOnDesktop
          items={tabItems.map((item) => ({
            ...item,
            onSelect: () => {
              syncFinanceUrl(item.key);
              item.onSelect();
            },
          }))}
          rightSlot={
            isFarmer && farmerTab === 'loans' ? (
              <Button
                variant="primary"
                size="sm"
                icon="plus"
                className="min-h-10"
                disabled={controlsDisabled}
                onClick={() => setPickerMode('collateral')}
              >
                {t(locale, 'নতুন ঋণ কোট', 'New Loan Quote')}
              </Button>
            ) : isFarmer && farmerTab === 'valuations' ? (
              <Button
                variant="primary"
                size="sm"
                icon="plus"
                className="min-h-10"
                disabled={controlsDisabled}
                onClick={() => setPickerMode('valuation')}
              >
                {t(locale, 'ব্যাংক মূল্যায়নের অনুরোধ', 'Request Valuation')}
              </Button>
            ) : isFarmer && farmerTab === 'insurance' ? (
              <Button
                variant="primary"
                size="sm"
                icon="plus"
                className="min-h-10"
                disabled={controlsDisabled}
                onClick={() => setPickerMode('policy')}
              >
                {t(locale, 'নতুন বীমা আবেদন', 'Apply for Policy')}
              </Button>
            ) : undefined
          }
        />
      )}

      {/* Breadcrumb Bar when inside a Detail Sub-View (Installments, Settlements, Collateral & Risk) */}
      {isDetailSubView && view.profile && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#DDE3E1] bg-white px-4 py-2.5 shadow-2xs">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              icon="chevron-right"
              className="min-h-10"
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
            <span className="text-sm font-bold text-[#17211F]">
              {localizeText(view.title, locale)}
            </span>
          </div>
        </div>
      )}

      {/* Loading / Status Banner */}
      {(view.busy || (!!view.notice && !suppressRedundantNotice)) && (
        <div
          role="status"
          className="flex items-center gap-2.5 rounded-[12px] border border-[#DDE3E1] bg-white px-3.5 py-2.5 text-sm font-medium text-[#17211F] shadow-2xs"
        >
          <WebIcon
            name={view.busy ? 'clock' : 'landmark'}
            className="h-4 w-4 shrink-0 text-[#1B5E52]"
          />
          <span className="min-w-0 break-words">
            {view.busy
              ? t(locale, 'অপেক্ষা করুন…', 'Please wait…')
              : localizeText(view.notice, locale)}
          </span>
        </div>
      )}

      {/* ===================================================================
          TAB 1 (FARMER): WALLET & LEDGER — Cleanly Separated from Loans
         =================================================================== */}
      {showFarmerWalletView && (
        <div
          role="tabpanel"
          aria-labelledby="tab-wallet"
          className="space-y-4"
        >
          {/* Compact Wallet Account Strip (replaces oversized full-width card) */}
          <section
            aria-label={t(locale, 'পালিতো ওয়ালেট তথ্য', 'Palito Wallet summary')}
            className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#CCE0DB] bg-gradient-to-r from-[#F0FDF4] via-white to-white px-4 py-3 shadow-2xs"
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                aria-hidden="true"
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[#CCE0DB] bg-[#EDF5F3] text-[#1B5E52]"
              >
                <WebIcon name="wallet" className="h-5 w-5" />
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-sm sm:text-base font-bold text-[#0C302A]">
                    {t(locale, 'পালিতো ওয়ালেট', 'Palito Wallet')}
                  </h2>
                  <Badge tone="brand">
                    {t(locale, 'সমন্বিত লেজার অ্যাকাউন্ট', 'Integrated Ledger')}
                  </Badge>
                </div>
                <p className="mt-0.5 text-xs text-[#465451] tabular-nums">
                  {t(locale, 'অ্যাকাউন্ট:', 'Account:')}{' '}
                  <span className="font-semibold text-[#17211F]">
                    {walletAccountCode}
                  </span>
                  {' · '}
                  {t(locale, 'লেনদেন:', 'Entries:')}{' '}
                  <span className="font-semibold text-[#17211F]">
                    {formatLocaleNumber(ledgerRows.length, locale)}
                  </span>
                  {' · '}
                  {t(locale, 'অপেক্ষমাণ পেমেন্ট:', 'Pending:')}{' '}
                  <span className="font-semibold text-[#17211F]">
                    {formatLocaleNumber(pendingIntentCards.length, locale)}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3">
              <div className="text-right">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#61706D]">
                  {t(locale, 'বর্তমান ব্যালেন্স', 'Available Balance')}
                </p>
                <p className="text-lg sm:text-xl font-extrabold text-[#0C302A] tabular-nums">
                  {displayedWallet}
                </p>
              </div>
              {hasVoice && (
                <VoiceSpeakButton
                  id="finance-wallet-summary"
                  textBn={walletOnlySpeech.bn}
                  textEn={walletOnlySpeech.en}
                  locale={locale}
                  variant="icon"
                  label={t(
                    locale,
                    'ওয়ালেট ব্যালেন্স শুনুন',
                    'Listen to wallet balance',
                  )}
                />
              )}
            </div>
          </section>

          {/* Pending Payment Intents (Compact action rows when present) */}
          {pendingIntentCards.length > 0 && (
            <section
              aria-label={t(locale, 'অপেক্ষমাণ পেমেন্ট', 'Pending payments')}
              className="space-y-2"
            >
              <div className="flex items-center justify-between">
                <h2 className="text-xs sm:text-sm font-bold text-[#9A5B13]">
                  {t(locale, 'অপেক্ষমাণ পেমেন্ট', 'Pending Payments')}
                </h2>
                <Badge tone="warning" className="tabular-nums">
                  {formatLocaleNumber(pendingIntentCards.length, locale)}
                </Badge>
              </div>
              <div className="space-y-2">
                {pendingIntentCards.map((intent) => {
                  const amountMatch = /BDT\s+[0-9][0-9,]*(?:\.[0-9]{1,2})?/i.exec(
                    intent.title,
                  );
                  const intentAmount = amountMatch?.[0] ?? '';
                  const intentVoiceBn = `অপেক্ষমাণ পেমেন্ট। পরিমাণ ${formatBdtForSpeech(intentAmount, 'bn')}। ${localizeText(intent.lines[0] ?? '', 'bn')}।`;
                  const intentVoiceEn = `Pending payment of ${formatBdtForSpeech(intentAmount, 'en')}. ${localizeText(intent.lines[0] ?? '', 'en')}.`;
                  return (
                    <div
                      key={intent.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] border border-[#F2DCA8] bg-[#FEF9EE]/80 px-3.5 py-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#9A5B13]">
                          {localizeText(intent.title, locale)}
                        </p>
                        <p className="text-xs text-[#7A460E] tabular-nums">
                          {intent.lines
                            .map((l) => localizeText(l, locale))
                            .join(' · ')}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {hasVoice && (
                          <VoiceSpeakButton
                            id={`finance-intent-${intent.id}`}
                            textBn={intentVoiceBn}
                            textEn={intentVoiceEn}
                            locale={locale}
                            variant="icon"
                          />
                        )}
                        {intent.actions.map((action) => (
                          <Button
                            key={action.label}
                            variant="primary"
                            size="sm"
                            className="min-h-10"
                            disabled={controlsDisabled}
                            onClick={action.run}
                          >
                            {localizeText(action.label, locale)}
                          </Button>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Ledger Search & Filter Toolbar + Responsive Semantic Table */}
          <section
            aria-label={t(locale, 'লেনদেন লেজার', 'Transaction ledger')}
            className="rounded-[14px] border border-[#DDE3E1] bg-white shadow-2xs overflow-hidden"
          >
            {/* Toolbar: Search + Direction Filter Pills */}
            <div className="flex flex-col gap-2.5 border-b border-[#DDE3E1] bg-[#F6F7F6]/70 p-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="relative flex-1 min-w-0 max-w-md">
                <label htmlFor="finance-ledger-search" className="sr-only">
                  {t(locale, 'লেনদেন খুঁজুন', 'Search ledger transactions')}
                </label>
                <WebIcon
                  name="search"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61706D]"
                />
                <input
                  id="finance-ledger-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t(
                    locale,
                    'বিবরণ, তারিখ বা পরিমাণ দিয়ে লেনদেন খুঁজুন…',
                    'Search by description, date, or amount…',
                  )}
                  className="min-h-10 w-full rounded-[10px] border border-[#C5CECB] bg-white pl-9 pr-8 text-sm text-[#17211F] focus:border-[#1B5E52]"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label={t(locale, 'সার্চ মুছুন', 'Clear search')}
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#61706D] hover:bg-[#EFF2F1] hover:text-[#17211F] cursor-pointer"
                  >
                    <WebIcon name="close" className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    ['all', t(locale, 'সব লেনদেন', 'All')],
                    ['CREDIT', t(locale, 'জমা (Credit)', 'Credit')],
                    ['DEBIT', t(locale, 'ব্যয় (Debit)', 'Debit')],
                  ] as const
                ).map(([val, label]) => (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={ledgerDirection === val}
                    onClick={() => setLedgerDirection(val)}
                    className={`min-h-10 rounded-[8px] border px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                      ledgerDirection === val
                        ? 'border-[#1B5E52] bg-[#1B5E52] text-white'
                        : 'border-[#DDE3E1] bg-white text-[#465451] hover:bg-[#EDF5F3]'
                    }`}
                  >
                    {label}
                  </button>
                ))}
                <span className="ml-1 text-xs font-semibold text-[#61706D] tabular-nums">
                  {formatLocaleNumber(filteredLedgerRows.length, locale)}/
                  {formatLocaleNumber(ledgerRows.length, locale)}
                </span>
              </div>
            </div>

            {/* Empty Ledger or Empty Search State */}
            {filteredLedgerRows.length === 0 ? (
              <div className="p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-[#17211F]">
                  {hasActiveFilter
                    ? t(
                        locale,
                        'এই ফিল্টার বা সার্চে কোনো লেনদেন পাওয়া যায়নি',
                        'No transactions match your search or filter',
                      )
                    : t(
                        locale,
                        'এখনো কোনো লেজার লেনদেন নথিভুক্ত হয়নি',
                        'No ledger transactions recorded yet',
                      )}
                </p>
                {hasActiveFilter && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={clearFilters}
                    className="min-h-10"
                  >
                    {t(locale, 'ফিল্টার মুছুন', 'Clear filters')}
                  </Button>
                )}
              </div>
            ) : (
              <>
                {/* Desktop / Tablet Semantic Table (Modern Web Guidance: responsive-table) */}
                <div
                  tabIndex={0}
                  role="region"
                  aria-labelledby="finance-ledger-caption"
                  className="hidden sm:block overflow-x-auto max-h-[520px] overflow-y-auto"
                >
                  <table className="w-full border-collapse text-left text-sm">
                    <caption id="finance-ledger-caption" className="sr-only">
                      {t(
                        locale,
                        'পালিতো ওয়ালেট লেনদেনের তালিকা',
                        'Palito Wallet transaction ledger',
                      )}
                    </caption>
                    <thead className="sticky top-0 z-10 bg-[#F6F7F6] border-b border-[#DDE3E1] text-xs font-bold text-[#465451]">
                      <tr>
                        <th scope="col" className="px-4 py-2.5 whitespace-nowrap">
                          {t(locale, 'তারিখ ও সময়', 'Date & Time')}
                        </th>
                        <th scope="col" className="px-4 py-2.5 whitespace-nowrap">
                          {t(locale, 'ধরন', 'Type')}
                        </th>
                        <th scope="col" className="px-4 py-2.5">
                          {t(locale, 'বিবরণ', 'Description')}
                        </th>
                        <th
                          scope="col"
                          className="px-4 py-2.5 text-right whitespace-nowrap"
                        >
                          {t(locale, 'পরিমাণ', 'Amount')}
                        </th>
                        {hasVoice && (
                          <th
                            scope="col"
                            className="px-3 py-2.5 text-right whitespace-nowrap"
                          >
                            {t(locale, 'শুনুন', 'Listen')}
                          </th>
                        )}
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EFF2F1]">
                      {filteredLedgerRows.map((row) => {
                        const isCredit = row.direction === 'CREDIT';
                        const formattedAmount = formatBdtWithCommas(
                          row.rawAmount,
                          locale,
                        );
                        const localizedDesc = localizeText(
                          row.description,
                          locale,
                        );
                        const localizedTime = localizeText(
                          row.timestamp,
                          locale,
                        );
                        const rowVoiceBn = `${isCredit ? 'জমা' : 'ব্যয়'} ${formatBdtForSpeech(row.rawAmount, 'bn')}। বিবরণ: ${localizeText(row.description, 'bn')}।`;
                        const rowVoiceEn = `${isCredit ? 'Credit' : 'Debit'} ${formatBdtForSpeech(row.rawAmount, 'en')}. ${localizeText(row.description, 'en')}.`;

                        return (
                          <tr
                            key={row.card.id}
                            className="hover:bg-[#F6F7F6]/90 transition-colors"
                          >
                            <td className="px-4 py-2.5 text-xs text-[#465451] whitespace-nowrap tabular-nums">
                              {localizedTime}
                            </td>
                            <td className="px-4 py-2.5 whitespace-nowrap">
                              <Badge tone={isCredit ? 'success' : 'danger'}>
                                {isCredit
                                  ? t(locale, 'জমা', 'Credit')
                                  : t(locale, 'ব্যয়', 'Debit')}
                              </Badge>
                            </td>
                            <td className="px-4 py-2.5 font-medium text-[#17211F]">
                              {localizedDesc}
                            </td>
                            <td
                              className={`px-4 py-2.5 text-right font-bold whitespace-nowrap tabular-nums ${
                                isCredit ? 'text-[#1B5E52]' : 'text-[#B42336]'
                              }`}
                            >
                              {isCredit ? '+' : '-'}
                              {formattedAmount}
                            </td>
                            {hasVoice && (
                              <td className="px-3 py-2 text-right">
                                <VoiceSpeakButton
                                  id={`ledger-row-${row.card.id}`}
                                  textBn={rowVoiceBn}
                                  textEn={rowVoiceEn}
                                  locale={locale}
                                  variant="icon"
                                  label={t(
                                    locale,
                                    'এই লেনদেনটি শুনুন',
                                    'Listen to this transaction',
                                  )}
                                />
                              </td>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile Compact Stacked Ledger Rows (< 640px) */}
                <ul className="divide-y divide-[#EFF2F1] sm:hidden">
                  {filteredLedgerRows.map((row) => {
                    const isCredit = row.direction === 'CREDIT';
                    const formattedAmount = formatBdtWithCommas(
                      row.rawAmount,
                      locale,
                    );
                    const rowVoiceBn = `${isCredit ? 'জমা' : 'ব্যয়'} ${formatBdtForSpeech(row.rawAmount, 'bn')}। বিবরণ: ${localizeText(row.description, 'bn')}।`;
                    const rowVoiceEn = `${isCredit ? 'Credit' : 'Debit'} ${formatBdtForSpeech(row.rawAmount, 'en')}. ${localizeText(row.description, 'en')}.`;

                    return (
                      <li
                        key={row.card.id}
                        className="flex items-start justify-between gap-3 px-3.5 py-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2">
                            <Badge tone={isCredit ? 'success' : 'danger'}>
                              {isCredit
                                ? t(locale, 'জমা', 'Credit')
                                : t(locale, 'ব্যয়', 'Debit')}
                            </Badge>
                            <span className="text-[11px] text-[#61706D] tabular-nums">
                              {localizeText(row.timestamp, locale)}
                            </span>
                          </div>
                          <p className="text-xs font-medium text-[#17211F] break-words">
                            {localizeText(row.description, locale)}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2">
                          <span
                            className={`text-sm font-bold tabular-nums ${
                              isCredit ? 'text-[#1B5E52]' : 'text-[#B42336]'
                            }`}
                          >
                            {isCredit ? '+' : '-'}
                            {formattedAmount}
                          </span>
                          {hasVoice && (
                            <VoiceSpeakButton
                              id={`ledger-mob-${row.card.id}`}
                              textBn={rowVoiceBn}
                              textEn={rowVoiceEn}
                              locale={locale}
                              variant="icon"
                            />
                          )}
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </>
            )}
          </section>
        </div>
      )}

      {/* ===================================================================
          TAB 2 (FARMER): LOANS — Dedicated Searchable & Filterable Loans View
         =================================================================== */}
      {showFarmerLoansView && (
        <div role="tabpanel" aria-labelledby="tab-loans" className="space-y-3.5">
          {/* Loan Search & Status Filter Toolbar */}
          <div className="flex flex-col gap-2.5 rounded-[14px] border border-[#DDE3E1] bg-white p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
            <div className="relative flex-1 min-w-0 max-w-md">
              <label htmlFor="finance-loans-search" className="sr-only">
                {t(locale, 'কৃষি ঋণ খুঁজুন', 'Search loans')}
              </label>
              <WebIcon
                name="search"
                className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61706D]"
              />
              <input
                id="finance-loans-search"
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder={t(
                  locale,
                  'পশু, ব্যাংক, উদ্দেশ্য বা ঋণ নম্বর খুঁজুন…',
                  'Search by animal, bank, purpose, or ID…',
                )}
                className="min-h-10 w-full rounded-[10px] border border-[#C5CECB] bg-[#F6F7F6] pl-9 pr-8 text-sm text-[#17211F] focus:border-[#1B5E52] focus:bg-white"
              />
              {searchQuery && (
                <button
                  type="button"
                  aria-label={t(locale, 'সার্চ মুছুন', 'Clear search')}
                  onClick={() => setSearchQuery('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#61706D] hover:bg-[#EFF2F1] hover:text-[#17211F] cursor-pointer"
                >
                  <WebIcon name="close" className="h-3.5 w-3.5" />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  ['all', t(locale, 'সব ঋণ', 'All')],
                  ['SUBMITTED', t(locale, 'আবেদনকৃত', 'Submitted')],
                  ['APPROVED', t(locale, 'অনুমোদিত', 'Approved')],
                  ['ACTIVE', t(locale, 'সক্রিয়', 'Active')],
                  ['SETTLED', t(locale, 'নিষ্পত্তি', 'Settled')],
                ] as const
              ).map(([val, label]) => (
                <button
                  key={val}
                  type="button"
                  aria-pressed={farmerLoanFilter === val}
                  onClick={() => setFarmerLoanFilter(val)}
                  className={`min-h-10 rounded-[8px] border px-3 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                    farmerLoanFilter === val
                      ? 'border-[#1B5E52] bg-[#1B5E52] text-white'
                      : 'border-[#DDE3E1] bg-[#F6F7F6] text-[#465451] hover:bg-[#EDF5F3]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {!view.busy && filteredFarmerLoans.length === 0 ? (
            <EmptyWorkspaceState
              title={
                hasActiveFilter
                  ? t(
                      locale,
                      'এই ফিল্টারে কোনো ঋণ পাওয়া যায়নি',
                      'No loans match your search or filter',
                    )
                  : t(locale, 'এখনো কোনো কৃষি ঋণ নেই', 'No agricultural loans yet')
              }
              description={
                hasActiveFilter
                  ? t(
                      locale,
                      'সব ঋণ দেখতে সার্চ বা অবস্থা ফিল্টার পরিবর্তন করুন।',
                      'Adjust or clear your search and status filters to view all loans.',
                    )
                  : t(
                      locale,
                      'আপনার পশুর ব্যাংক মূল্যায়ন সম্পন্ন হলে জামানত যাচাই করে সহজ শর্তে ঋণ কোট নিন।',
                      'Once your animal has an approved bank valuation, check collateral eligibility and request a loan quote.',
                    )
              }
              action={
                hasActiveFilter ? (
                  <Button
                    variant="outline"
                    className="min-h-11"
                    onClick={clearFilters}
                  >
                    {t(locale, 'ফিল্টার মুছুন', 'Clear filters')}
                  </Button>
                ) : (
                  <Button
                    variant="primary"
                    icon="landmark"
                    className="min-h-11"
                    onClick={() => setPickerMode('collateral')}
                  >
                    {t(
                      locale,
                      'জামানত যাচাই ও ঋণ কোট দেখুন',
                      'Check Collateral & Loan Quote',
                    )}
                  </Button>
                )
              }
            />
          ) : (
            <WorkspaceRecords
              cards={filteredFarmerLoans}
              busy={controlsDisabled}
              locale={locale}
              compact
              hideGroupHeadings
            />
          )}
        </div>
      )}

      {/* ===================================================================
          GENERIC TABS (Valuations, Insurance, Detail Views, Bank/Insurer/Vet/Admin)
         =================================================================== */}
      {showGenericView && (
        <div className="space-y-3.5">
          {/* Unified Search + Contextual Sub-Filter Toolbar */}
          {!isDetailSubView && !(isAdmin && adminTab === 'reconcile') && (
            <div className="flex flex-col gap-2.5 rounded-[14px] border border-[#DDE3E1] bg-white p-3 shadow-2xs lg:flex-row lg:items-center lg:justify-between">
              <div className="relative flex-1 min-w-0 max-w-md">
                <label htmlFor="finance-records-search" className="sr-only">
                  {t(locale, 'আর্থিক রেকর্ড খুঁজুন', 'Search financial records')}
                </label>
                <WebIcon
                  name="search"
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[#61706D]"
                />
                <input
                  id="finance-records-search"
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder={t(
                    locale,
                    'পশু, ট্যাগ, প্রতিষ্ঠান বা অবস্থা দিয়ে খুঁজুন…',
                    'Search by animal, tag, institution, or status…',
                  )}
                  className="min-h-10 w-full rounded-[10px] border border-[#C5CECB] bg-[#F6F7F6] pl-9 pr-8 text-sm text-[#17211F] focus:border-[#1B5E52] focus:bg-white"
                />
                {searchQuery && (
                  <button
                    type="button"
                    aria-label={t(locale, 'সার্চ মুছুন', 'Clear search')}
                    onClick={() => setSearchQuery('')}
                    className="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1 text-[#61706D] hover:bg-[#EFF2F1] hover:text-[#17211F] cursor-pointer"
                  >
                    <WebIcon name="close" className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>

              {isFarmer && farmerTab === 'insurance' && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['all', t(locale, 'সব বীমা ও দাবি', 'All')],
                      ['SUBMITTED', t(locale, 'পলিসি আবেদন', 'Applications')],
                      ['ACTIVE', t(locale, 'সক্রিয় পলিসি', 'Active')],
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
                      className={`min-h-10 rounded-[8px] border px-3 py-1 text-xs font-semibold cursor-pointer transition-colors disabled:opacity-50 ${
                        insuranceSub === val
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

          {!view.busy && !filteredGenericCards.length && !view.form && (
            <EmptyWorkspaceState
              title={
                searchQuery.trim()
                  ? t(
                      locale,
                      'এই সার্চে কোনো রেকর্ড পাওয়া যায়নি',
                      'No records match your search',
                    )
                  : isFarmer && farmerTab === 'valuations'
                    ? t(
                        locale,
                        'কোনো চলমান মূল্যায়ন অনুরোধ নেই',
                        'No open valuation requests',
                      )
                    : isFarmer && farmerTab === 'insurance'
                      ? t(
                          locale,
                          'কোনো বীমা পলিসি বা দাবি নেই',
                          'No insurance policies or claims yet',
                        )
                      : t(locale, 'কোনো রেকর্ড পাওয়া যায়নি', 'No records to show')
              }
              description={
                searchQuery.trim()
                  ? t(
                      locale,
                      'সব রেকর্ড দেখতে সার্চ শব্দটি মুছুন।',
                      'Clear the search field to see all records in this tab.',
                    )
                  : isFarmer && farmerTab === 'valuations'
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
                searchQuery.trim() ? (
                  <Button
                    variant="outline"
                    className="min-h-11"
                    onClick={() => setSearchQuery('')}
                  >
                    {t(locale, 'সার্চ মুছুন', 'Clear search')}
                  </Button>
                ) : isFarmer && farmerTab === 'valuations' ? (
                  <Button
                    variant="primary"
                    icon="plus"
                    className="min-h-11"
                    onClick={() => setPickerMode('valuation')}
                  >
                    {t(
                      locale,
                      'ব্যাংক মূল্যায়নের অনুরোধ পাঠান',
                      'Request Bank Valuation',
                    )}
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
                ) : undefined
              }
            />
          )}

          <WorkspaceRecords
            cards={filteredGenericCards}
            busy={controlsDisabled}
            locale={locale}
            compact
          />

          {(() => {
            const paginationActions = view.actions.filter((action) =>
              /^(Next |First |পরবর্তী|প্রথম)/i.test(action.label.trim()),
            );
            if (!paginationActions.length) return null;
            return (
              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {paginationActions.map((action) => (
                  <Button
                    key={action.label}
                    variant="outline"
                    size="sm"
                    className="min-h-10"
                    disabled={controlsDisabled}
                    onClick={action.run}
                  >
                    {localizeText(action.label, locale)}
                  </Button>
                ))}
              </div>
            );
          })()}
        </div>
      )}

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
              className="h-auto max-h-[65vh] w-full rounded-[12px] border border-[#DDE3E1] object-contain"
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
          className="border-t border-[#DDE3E1] pt-3 text-xs text-[#61706D]"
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
            className="fixed bottom-5 right-5 z-40 flex max-w-md items-start gap-3 rounded-[14px] border border-[#1B5E52]/25 bg-[#0C302A] px-4 py-3 text-sm font-medium text-white shadow-lg"
          >
            <WebIcon
              name="landmark"
              className="mt-0.5 h-4 w-4 shrink-0 text-[#7DD3C0]"
            />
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
