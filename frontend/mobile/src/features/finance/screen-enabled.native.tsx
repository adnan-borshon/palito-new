import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AppState,
  Image,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import * as ExpoRouter from "expo-router";
import { useFocusEffect } from "expo-router";
import { randomUUID } from "expo-crypto";
import {
  banglaDigits,
  getFarmerPageVoiceGuide,
} from "@palito/shared/bangla-voice";
import { SYNC_PAUSED, type CareCard } from "@palito/shared/care";
import {
  FinanceWorkspace,
  financeInitialView,
  type FinanceView,
} from "@palito/shared/finance-workspace";
import {
  formatLocaleNumber,
  localizeText,
  normalizeLocale,
  t,
  toBanglaDigits,
  type UiLocale,
} from "@palito/shared/i18n";
import {
  partitionWorkspaceActions,
  resolveLiveRoleMeta,
} from "@palito/shared/workspace-presentation";

import { AppText, Badge, Button as UiButton, Card } from "@/components/ui";
import {
  isNativeFirebaseEnabled,
  mobileCareTransport,
  resolveMobileBearer,
  subscribeMobileToken,
} from "@/lib/mobile-session";
import {
  clearMobileViewCache,
  readCachedFinanceView,
  writeCachedFinanceView,
} from "@/lib/mobile-view-cache";
import { useMobileSession } from "../mobile-session-provider";
import { NativeWorkbenchForm } from "../workbench-form.native";
import {
  WorkspaceActions,
  WorkspaceBottomNav,
  WorkspaceHeader,
  WorkspaceRecords,
  WorkspaceTabs,
} from "../workspace-layout.native";
import {
  FinanceSelectionModal,
  type MobileFinancePickerMode,
} from "./finance-selection-modal.native";
import { colors, radii } from "@/theme";
import { NativeVoiceSpeakButton } from "../care/voice-speak.native";

const useOptionalSearchParams =
  typeof ExpoRouter.useLocalSearchParams === "function"
    ? ExpoRouter.useLocalSearchParams
    : () => ({});

interface NativeFirebaseAuthModule {
  getAuth: () => { currentUser: { uid: string } | null };
  onAuthStateChanged: (auth: unknown, cb: () => void) => () => void;
}

function tryNativeFirebaseAuth(): NativeFirebaseAuthModule | null {
  if (!isNativeFirebaseEnabled()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("@react-native-firebase/auth") as NativeFirebaseAuthModule;
  } catch {
    return null;
  }
}

type FarmerFinanceTab = "wallet" | "loans" | "valuations" | "insurance";
type LedgerDirectionFilter = "all" | "CREDIT" | "DEBIT";
type FarmerLoanStatusFilter =
  | "all"
  | "SUBMITTED"
  | "APPROVED"
  | "ACTIVE"
  | "SETTLED";
type InsuranceSubFilter = "all" | "SUBMITTED" | "ACTIVE" | "claims";
type BankFinanceTab =
  | "all"
  | "SUBMITTED"
  | "ACTIVE"
  | "SETTLED"
  | "requests"
  | "valuations";
type InsurerFinanceTab = "all" | "SUBMITTED" | "ACTIVE" | "claims";
type AdminFinanceTab = "lending" | "insurance" | "reconcile";

function formatBdtWithCommas(rawBdt: string, locale: UiLocale): string {
  const numMatch = /([0-9][0-9,]*(?:\.[0-9]{1,2})?)/.exec(rawBdt);
  if (!numMatch) return localizeText(rawBdt, locale);
  const clean = numMatch[1]!.replace(/,/g, "");
  const [wholeRaw, frac] = clean.split(".");
  const withCommas = (wholeRaw ?? "0").replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const formatted = frac !== undefined ? `${withCommas}.${frac}` : withCommas;
  return locale === "bn" ? `৳${toBanglaDigits(formatted)}` : `BDT ${formatted}`;
}

function formatBdtForSpeech(rawBdt: string, locale: UiLocale): string {
  const numMatch = /([0-9][0-9,]*(?:\.[0-9]{1,2})?)/.exec(rawBdt);
  if (!numMatch) return localizeText(rawBdt, locale);
  const clean = numMatch[1]!.replace(/,/g, "");
  const [wholeRaw, frac] = clean.split(".");
  const whole = wholeRaw ?? "0";
  const spokenAmount = frac && frac !== "00" ? `${whole}.${frac}` : whole;
  return locale === "bn"
    ? `${banglaDigits(spokenAmount)} টাকা`
    : `BDT ${spokenAmount}`;
}

function isLedgerCard(card: CareCard): boolean {
  return (
    /Recent ledger entries|সাম্প্রতিক লেজার/i.test(card.group ?? "") ||
    /^লেজার এন্ট্রি/i.test(card.title)
  );
}

function isLoanCard(card: CareCard): boolean {
  return (
    /ঋণসমূহ|Loans/i.test(card.group ?? "") || /^ঋণ · Loan/i.test(card.title)
  );
}

function isPendingIntentCard(card: CareCard): boolean {
  return card.id.startsWith("intent-") || card.id.startsWith("premium-intent-");
}

function matchesSearch(
  card: CareCard,
  query: string,
  locale: UiLocale,
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  const haystack = [
    card.title,
    localizeText(card.title, locale),
    ...card.lines,
    ...card.lines.map((l) => localizeText(l, locale)),
  ]
    .join(" ")
    .toLowerCase();
  return haystack.includes(q);
}

interface ParsedLedgerRow {
  card: CareCard;
  direction: "CREDIT" | "DEBIT";
  rawAmount: string;
  timestamp: string;
  description: string;
}

function parseLedgerCard(card: CareCard): ParsedLedgerRow {
  const direction: "CREDIT" | "DEBIT" = /\bDEBIT\b/i.test(card.title)
    ? "DEBIT"
    : "CREDIT";
  const amountMatch = /BDT\s+[0-9][0-9,]*(?:\.[0-9]{1,2})?/i.exec(card.title);
  const rawAmount = amountMatch?.[0] ?? "BDT 0.00";
  const timestamp = card.lines[0] ?? "";
  const description = card.lines[1] ?? "Balanced double-entry leg";
  return { card, direction, rawAmount, timestamp, description };
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  page: { padding: 16, gap: 14, backgroundColor: colors.background },
  card: {
    padding: 16,
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  title: { fontSize: 20, fontWeight: "700", color: colors.brandDeep },
  text: { fontSize: 15, color: colors.text },
  statusBox: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
    color: colors.text,
  },
  kpiStrip: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  kpiTile: {
    flexGrow: 1,
    flexBasis: 130,
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 2,
  },
  walletStrip: {
    padding: 14,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: "#CCE0DB",
    backgroundColor: colors.brandPale,
    gap: 8,
  },
  rowBetween: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  filterBox: {
    padding: 12,
    gap: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 12,
    borderRadius: radii.md,
    minHeight: 46,
    fontSize: 15,
    color: colors.text,
  },
  filterRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  filterChip: {
    minHeight: 38,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    justifyContent: "center",
  },
  filterChipActive: {
    borderColor: colors.brand,
    backgroundColor: colors.brand,
  },
  filterChipText: {
    fontSize: 12,
    fontWeight: "600",
    color: colors.text,
  },
  filterChipTextActive: {
    color: colors.surface,
  },
  ledgerRow: {
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 6,
  },
  intentCard: {
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "#F2DCA8",
    backgroundColor: colors.warningPale,
    gap: 8,
  },
});

export default function FinanceScreen() {
  const session = useMobileSession();
  const routeParams = useOptionalSearchParams() as { tab?: string };
  const requestedTab =
    typeof routeParams.tab === "string" ? routeParams.tab : null;
  const requestedTabRef = useRef(requestedTab);
  useEffect(() => {
    requestedTabRef.current = requestedTab;
  }, [requestedTab]);
  const scroll = useRef<ScrollViewInstance>(null);
  const initialFinanceCacheKey = `finance:${requestedTab ?? "default"}`;
  const [view, setView] = useState<FinanceView>(
    () =>
      readCachedFinanceView(
        session.profile?.userId,
        session.locale,
        initialFinanceCacheKey,
      ) ?? financeInitialView(),
  );
  const [lastWalletDisplay, setLastWalletDisplay] = useState<string | null>(
    null,
  );
  const [pickerMode, setPickerMode] = useState<MobileFinancePickerMode | null>(
    null,
  );
  const [dismissedNotice, setDismissedNotice] = useState("");
  const [farmerTab, setFarmerTab] = useState<FarmerFinanceTab>("wallet");
  const [ledgerDirection, setLedgerDirection] =
    useState<LedgerDirectionFilter>("all");
  const [farmerLoanFilter, setFarmerLoanFilter] =
    useState<FarmerLoanStatusFilter>("all");
  const [insuranceSub, setInsuranceSub] = useState<InsuranceSubFilter>("all");
  const [bankTab, setBankTab] = useState<BankFinanceTab>("all");
  const [insurerTab, setInsurerTab] = useState<InsurerFinanceTab>("all");
  const [adminTab, setAdminTab] = useState<AdminFinanceTab>("lending");
  const [searchQuery, setSearchQuery] = useState("");

  const [workspace] = useState(
    () =>
      new FinanceWorkspace(mobileCareTransport, randomUUID, (v) => {
        setView(v);
        const match = v.cards
          .find((card) => card.id === "wallet-summary")
          ?.title.match(/BDT\s+[0-9.,]+/)?.[0];
        if (match) setLastWalletDisplay(match);
      }),
  );

  const { profile: sessionProfile, refreshProfile: refreshSessionProfile } =
    session;
  const sessionUserIdRef = useRef<string | undefined>(sessionProfile?.userId);
  const sessionLocaleRef = useRef(session.locale);
  useEffect(() => {
    sessionUserIdRef.current = sessionProfile?.userId;
    sessionLocaleRef.current = session.locale;
  }, [sessionProfile?.userId, session.locale]);
  const syncedProfileUserRef = useRef<string | null>(null);

  useEffect(() => {
    const viewUserId = view.profile?.userId ?? null;
    if (!viewUserId) {
      syncedProfileUserRef.current = null;
      return;
    }
    if (
      viewUserId !== sessionProfile?.userId &&
      syncedProfileUserRef.current !== viewUserId
    ) {
      syncedProfileUserRef.current = viewUserId;
      void refreshSessionProfile();
    }
  }, [view.profile?.userId, sessionProfile?.userId, refreshSessionProfile]);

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

  const applyTabState = useCallback((tab: string | null) => {
    if (!tab) return;
    if (
      tab === "wallet" ||
      tab === "loans" ||
      tab === "valuations" ||
      tab === "insurance"
    ) {
      setFarmerTab(tab);
    }
    if (
      tab === "all" ||
      tab === "SUBMITTED" ||
      tab === "ACTIVE" ||
      tab === "SETTLED" ||
      tab === "requests" ||
      tab === "valuations"
    ) {
      setBankTab(tab);
    }
    if (
      tab === "all" ||
      tab === "SUBMITTED" ||
      tab === "ACTIVE" ||
      tab === "claims"
    ) {
      setInsurerTab(tab);
    }
    if (tab === "lending" || tab === "insurance" || tab === "reconcile") {
      setAdminTab(tab);
    }
  }, []);

  const focusedRef = useRef(false);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      focusedRef.current = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const active = () =>
        AppState.currentState !== "background" &&
        AppState.currentState !== "inactive";
      const load = () => {
        if (!active()) return;
        void resolveMobileBearer(false).then((cred) => {
          if (alive && cred && active()) {
            const tab = requestedTabRef.current;
            applyTabState(tab);
            const cached = readCachedFinanceView(
              sessionUserIdRef.current,
              sessionLocaleRef.current,
              `finance:${tab ?? "default"}`,
            );
            if (cached) setView(cached);
            void workspace.act(
              () => (tab ? workspace.openTab(tab) : workspace.open()),
              !!cached,
            );
          }
        });
      };
      const fb = tryNativeFirebaseAuth();
      const unsubscribeFb = fb
        ? fb.onAuthStateChanged(fb.getAuth(), () => {
            workspace.clear();
            load();
          })
        : undefined;
      const unsubscribeToken = subscribeMobileToken(() => {
        workspace.clear();
        load();
      });
      if (!fb) load();
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") load();
        else if (state === "background") {
          clearMobileViewCache();
          workspace.clear();
        }
      });
      const schedule = () => {
        if (!alive) return;
        timer = setTimeout(() => {
          if (!alive) return;
          const run = active()
            ? Promise.resolve(workspace.sync())
            : Promise.resolve();
          void run.finally(schedule);
        }, workspace.syncIntervalMs());
      };
      schedule();
      return () => {
        alive = false;
        focusedRef.current = false;
        unsubscribeFb?.();
        unsubscribeToken();
        listener.remove();
        if (timer) clearTimeout(timer);
        workspace.clear();
      };
    }, [workspace, applyTabState]),
  );

  useEffect(() => {
    if (!sessionProfile?.userId || !view.profile) return;
    writeCachedFinanceView(
      sessionProfile.userId,
      session.locale,
      `finance:${requestedTab ?? "default"}`,
      view,
    );
  }, [requestedTab, session.locale, sessionProfile?.userId, view]);

  const lastMobileTabRef = useRef<string | null>(requestedTab);
  useEffect(() => {
    if (!focusedRef.current) return;
    if (lastMobileTabRef.current === requestedTab) return;
    lastMobileTabRef.current = requestedTab;
    setSearchQuery("");
    setLedgerDirection("all");
    setFarmerLoanFilter("all");
    setInsuranceSub("all");
    applyTabState(requestedTab);
    void workspace.act(() =>
      requestedTab ? workspace.openTab(requestedTab) : workspace.open(),
    );
  }, [requestedTab, applyTabState, workspace]);

  const activeProfile = view.profile ?? session.profile;
  const locale = activeProfile?.locale
    ? normalizeLocale(activeProfile.locale)
    : session.locale;
  const roleMeta = resolveLiveRoleMeta(activeProfile);
  const isFarmer = roleMeta.key === "farmer";
  const isBank = roleMeta.key === "bank";
  const isInsurer = roleMeta.key === "insurer";
  const isAdmin = roleMeta.key === "admin";
  const controlsDisabled =
    view.busy || !!view.paused || !!view.form || !!view.evidence;

  const isDetailSubView =
    /Installments|Loan settlements|Collateral & risk/i.test(view.title);

  const isHomePayloadLoaded = useMemo(
    () =>
      !isDetailSubView &&
      (view.cards.some((c) => c.id === "wallet-summary") ||
        /Lending & ledger sandbox|স্যান্ডবক্স ঋণ ও লেজার/i.test(view.title)),
    [view.cards, view.title, isDetailSubView],
  );

  const walletSummaryCard = useMemo(
    () => view.cards.find((card) => card.id === "wallet-summary") ?? null,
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
  const loanCards = useMemo(() => view.cards.filter(isLoanCard), [view.cards]);

  const filteredLedgerRows = useMemo(
    () =>
      ledgerRows.filter((row) => {
        if (ledgerDirection !== "all" && row.direction !== ledgerDirection)
          return false;
        return matchesSearch(row.card, searchQuery, locale);
      }),
    [ledgerRows, ledgerDirection, searchQuery, locale],
  );

  const filteredFarmerLoans = useMemo(
    () =>
      loanCards.filter((card) => {
        if (
          farmerLoanFilter !== "all" &&
          !new RegExp(`\\b${farmerLoanFilter}\\b`, "i").test(card.title)
        ) {
          return false;
        }
        return matchesSearch(card, searchQuery, locale);
      }),
    [loanCards, farmerLoanFilter, searchQuery, locale],
  );

  const filteredGenericCards = useMemo(
    () => view.cards.filter((card) => matchesSearch(card, searchQuery, locale)),
    [view.cards, searchQuery, locale],
  );

  const pendingCount = view.cards.filter((card) =>
    /\b(SUBMITTED|PENDING|UNDER_REVIEW|REFERRED_TO_VET|APPROVED_AWAITING_PREMIUM)\b/i.test(
      `${card.title} ${card.lines.join(" ")}`,
    ),
  ).length;
  const activeCount = view.cards.filter((card) =>
    /\b(ACTIVE|APPROVED|SETTLED|PAID)\b/i.test(card.title),
  ).length;

  const hasFarmerVoice =
    !!view.profile &&
    isFarmer &&
    !view.paused &&
    !!view.profile.features?.voice;
  const financeGuideKey =
    farmerTab === "valuations"
      ? "finance:valuations"
      : farmerTab === "insurance"
        ? "finance:insurance"
        : farmerTab === "loans"
          ? "finance:loans"
          : "finance:wallet";
  const financeVoiceGuide = hasFarmerVoice
    ? {
        id: `mobile-guide-${financeGuideKey}`,
        ...getFarmerPageVoiceGuide(financeGuideKey),
      }
    : null;

  const rawWalletBdt = lastWalletDisplay ?? "BDT 0.00";
  const displayedWallet = formatBdtWithCommas(rawWalletBdt, locale);
  const walletAccountCode = useMemo(() => {
    const line0 = walletSummaryCard?.lines[0] ?? "";
    const m = /USER_WALLET:([a-z0-9-]+)/i.exec(line0);
    return m ? `#${m[1]!.slice(-8)}` : "#00000001";
  }, [walletSummaryCard]);

  const walletOnlySpeech = useMemo(
    () => ({
      bn: `পালিতো ওয়ালেট। বর্তমান ব্যালেন্স ${formatBdtForSpeech(rawWalletBdt, "bn")}। অ্যাকাউন্ট নম্বর ${banglaDigits(walletAccountCode.replace("#", ""))}।`,
      en: `Palito Wallet. Current balance ${formatBdtForSpeech(rawWalletBdt, "en")}. Account ${walletAccountCode}.`,
    }),
    [rawWalletBdt, walletAccountCode],
  );

  // Persistent Role-Tailored Tabs matching Web FinancePage
  const tabItems = useMemo(() => {
    if (!view.profile) return [];

    if (isFarmer) {
      return [
        {
          key: "wallet",
          label: t(locale, "ওয়ালেট ও লেজার", "Wallet & Ledger"),
          icon: "wallet" as const,
          count: isHomePayloadLoaded
            ? ledgerRows.length + pendingIntentCards.length
            : undefined,
          active: farmerTab === "wallet" && !isDetailSubView,
          onSelect: () => {
            setFarmerTab("wallet");
            setSearchQuery("");
            setLedgerDirection("all");
            if (!isHomePayloadLoaded) void workspace.act(() => workspace.home());
          },
        },
        {
          key: "loans",
          label: t(locale, "কৃষি ঋণ", "Loans"),
          icon: "landmark" as const,
          count: isHomePayloadLoaded ? loanCards.length : undefined,
          active: farmerTab === "loans" && !isDetailSubView,
          onSelect: () => {
            setFarmerTab("loans");
            setSearchQuery("");
            setFarmerLoanFilter("all");
            if (!isHomePayloadLoaded) void workspace.act(() => workspace.home());
          },
        },
        {
          key: "valuations",
          label: t(locale, "মূল্যায়নের অনুরোধ", "Valuations"),
          icon: "file-check" as const,
          active: farmerTab === "valuations" && !isDetailSubView,
          onSelect: () => {
            setFarmerTab("valuations");
            setSearchQuery("");
            void workspace.act(() => workspace.openValuationRequests());
          },
        },
        {
          key: "insurance",
          label: t(locale, "বীমা ও দাবি", "Insurance & Claims"),
          icon: "shield-check" as const,
          active: farmerTab === "insurance" && !isDetailSubView,
          onSelect: () => {
            setFarmerTab("insurance");
            setSearchQuery("");
            setInsuranceSub("all");
            void workspace.act(() => workspace.insuranceHome("all"));
          },
        },
      ];
    }

    if (isBank) {
      return [
        {
          key: "all",
          label: t(locale, "সব ঋণ", "All Loans"),
          icon: "landmark" as const,
          active: bankTab === "all" && !isDetailSubView,
          onSelect: () => {
            setBankTab("all");
            setSearchQuery("");
            void workspace.act(() => workspace.home("all"));
          },
        },
        {
          key: "SUBMITTED",
          label: t(locale, "ঋণ আবেদন", "Applications"),
          icon: "clock" as const,
          active: bankTab === "SUBMITTED" && !isDetailSubView,
          onSelect: () => {
            setBankTab("SUBMITTED");
            setSearchQuery("");
            void workspace.act(() => workspace.home("SUBMITTED"));
          },
        },
        {
          key: "ACTIVE",
          label: t(locale, "সক্রিয় ঋণ", "Active"),
          icon: "check" as const,
          active: bankTab === "ACTIVE" && !isDetailSubView,
          onSelect: () => {
            setBankTab("ACTIVE");
            setSearchQuery("");
            void workspace.act(() => workspace.home("ACTIVE"));
          },
        },
        {
          key: "SETTLED",
          label: t(locale, "নিষ্পত্তি ঋণ", "Settled"),
          icon: "shield-check" as const,
          active: bankTab === "SETTLED" && !isDetailSubView,
          onSelect: () => {
            setBankTab("SETTLED");
            setSearchQuery("");
            void workspace.act(() => workspace.home("SETTLED"));
          },
        },
        {
          key: "requests",
          label: t(locale, "মূল্যায়নের অনুরোধ", "Valuation Requests"),
          icon: "file-check" as const,
          active: bankTab === "requests" && !isDetailSubView,
          onSelect: () => {
            setBankTab("requests");
            setSearchQuery("");
            void workspace.act(() => workspace.openValuationRequests());
          },
        },
        {
          key: "valuations",
          label: t(locale, "মূল্যায়ন ও ঝুঁকি", "Valuations & Risk"),
          icon: "bar-chart-3" as const,
          active: bankTab === "valuations" && !isDetailSubView,
          onSelect: () => {
            setBankTab("valuations");
            setSearchQuery("");
            void workspace.act(() => workspace.openBankValuations());
          },
        },
      ];
    }

    if (isInsurer) {
      return [
        {
          key: "all",
          label: t(locale, "বীমা সারাংশ", "Overview"),
          icon: "shield-check" as const,
          active: insurerTab === "all",
          onSelect: () => {
            setInsurerTab("all");
            setSearchQuery("");
            void workspace.act(() => workspace.insuranceHome("all"));
          },
        },
        {
          key: "SUBMITTED",
          label: t(locale, "পলিসি আবেদন", "Policy Applications"),
          icon: "clock" as const,
          active: insurerTab === "SUBMITTED",
          onSelect: () => {
            setInsurerTab("SUBMITTED");
            setSearchQuery("");
            void workspace.act(() => workspace.insuranceHome("SUBMITTED"));
          },
        },
        {
          key: "ACTIVE",
          label: t(locale, "সক্রিয় পলিসি", "Active Policies"),
          icon: "check" as const,
          active: insurerTab === "ACTIVE",
          onSelect: () => {
            setInsurerTab("ACTIVE");
            setSearchQuery("");
            void workspace.act(() => workspace.insuranceHome("ACTIVE"));
          },
        },
        {
          key: "claims",
          label: t(locale, "দাবি", "Claims"),
          icon: "file-check" as const,
          active: insurerTab === "claims",
          onSelect: () => {
            setInsurerTab("claims");
            setSearchQuery("");
            void workspace.act(() => workspace.insuranceHome("claims"));
          },
        },
      ];
    }

    if (isAdmin) {
      return [
        {
          key: "lending",
          label: t(locale, "ঋণ ও লেজার", "Loans & Ledger"),
          icon: "landmark" as const,
          active: adminTab === "lending",
          onSelect: () => {
            setAdminTab("lending");
            setSearchQuery("");
            void workspace.act(() => workspace.home());
          },
        },
        {
          key: "insurance",
          label: t(locale, "বীমা ও দাবি", "Insurance & Claims"),
          icon: "shield-check" as const,
          active: adminTab === "insurance",
          onSelect: () => {
            setAdminTab("insurance");
            setSearchQuery("");
            void workspace.act(() => workspace.insuranceHome("all"));
          },
        },
        {
          key: "reconcile",
          label: t(locale, "লেজার সমন্বয় যাচাই", "Ledger Reconciliation"),
          icon: "bar-chart-3" as const,
          active: adminTab === "reconcile",
          onSelect: () => {
            setAdminTab("reconcile");
            setSearchQuery("");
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

  const showFarmerWalletView =
    !!view.profile && isFarmer && farmerTab === "wallet" && !isDetailSubView;
  const showFarmerLoansView =
    !!view.profile && isFarmer && farmerTab === "loans" && !isDetailSubView;
  const showGenericView =
    !!view.profile && !showFarmerWalletView && !showFarmerLoansView;
  const { otherActions: rawFinanceContextActions } = partitionWorkspaceActions(
    "finance",
    view.actions,
  );
  const financeContextActions = isAdmin
    ? rawFinanceContextActions.filter(
        (action) => !/^Back to finance/i.test(action.label.trim()),
      )
    : rawFinanceContextActions;

  return (
    <View style={styles.shell}>
      <ScrollView
        ref={scroll}
        style={styles.scroll}
        contentContainerStyle={styles.page}
        automaticallyAdjustKeyboardInsets
        keyboardShouldPersistTaps="handled"
      >
        <WorkspaceHeader
          area="finance"
          profile={view.profile}
          title={view.title}
          busy={controlsDisabled}
          voiceGuide={financeVoiceGuide}
          activeView={
            isBank
              ? bankTab
              : isInsurer
                ? insurerTab
                : isAdmin
                  ? adminTab
                  : farmerTab
          }
          refresh={{
            label: t(locale, "তথ্য হালনাগাদ", "Refresh financial services"),
            run: () => void workspace.refresh(),
          }}
        />
        {view.paused && (
          <Text accessibilityRole="alert" style={styles.statusBox}>
            {localizeText(SYNC_PAUSED, locale)}
          </Text>
        )}

        {/* Financial KPI Summary Strip (includes Wallet Balance for Farmers!) */}
        {view.profile && !view.form && !view.evidence && (
          <View style={styles.kpiStrip} accessibilityLabel="Financial summary">
            {isFarmer && (
              <View style={styles.kpiTile}>
                <AppText variant="caption" color={colors.muted}>
                  {t(locale, "ওয়ালেট ব্যালেন্স", "Wallet Balance")}
                </AppText>
                <AppText variant="title" color={colors.brandDeep}>
                  {displayedWallet}
                </AppText>
              </View>
            )}
            <View style={styles.kpiTile}>
              <AppText variant="caption" color={colors.muted}>
                {t(locale, "চলমান / বাকি", "Pending")}
              </AppText>
              <AppText variant="title" color={colors.warning}>
                {formatLocaleNumber(pendingCount, locale)}
              </AppText>
            </View>
            <View style={styles.kpiTile}>
              <AppText variant="caption" color={colors.muted}>
                {t(locale, "সক্রিয় / অনুমোদিত", "Active")}
              </AppText>
              <AppText variant="title" color={colors.brandDeep}>
                {formatLocaleNumber(activeCount, locale)}
              </AppText>
            </View>
          </View>
        )}

        {/* Farmer Quick Action Pickers */}
        {!!view.profile && isFarmer && !view.form && !view.evidence && (
          <View style={styles.kpiStrip} accessibilityLabel="Quick animal selectors">
            <UiButton
              variant="secondary"
              icon="wallet-outline"
              title={t(locale, "জামানত ও কোট বাছাই", "Collateral & Quote")}
              disabled={controlsDisabled}
              onPress={() => setPickerMode("collateral")}
            />
            <UiButton
              variant="secondary"
              icon="document-text-outline"
              title={t(locale, "মূল্যায়ন বাছাই", "Request Valuation")}
              disabled={controlsDisabled}
              onPress={() => setPickerMode("valuation")}
            />
            <UiButton
              variant="secondary"
              icon="shield-checkmark-outline"
              title={t(locale, "নতুন বীমা আবেদন", "Apply for Policy")}
              disabled={controlsDisabled}
              onPress={() => setPickerMode("policy")}
            />
          </View>
        )}

        {view.profile && tabItems.length > 0 && (
          <WorkspaceTabs
            label={t(locale, "আর্থিক বিভাগসমূহ", "Financial sections")}
            busy={controlsDisabled}
            locale={locale}
            items={tabItems}
          />
        )}

        {/* Drill-down Back Breadcrumb (Installments, Settlements, Collateral & Risk) */}
        {isDetailSubView && view.profile && !view.form && (
          <UiButton
            variant="secondary"
            icon="arrow-back-outline"
            title={t(locale, "তালিকায় ফিরে যান", "Back to list")}
            disabled={controlsDisabled}
            onPress={() => {
              if (isBank && bankTab === "valuations") {
                void workspace.act(() => workspace.openBankValuations());
              } else {
                void workspace.act(() => workspace.home());
              }
            }}
          />
        )}

        {view.busy && (
          <Text accessibilityRole="alert" style={styles.statusBox}>
            {t(locale, "অপেক্ষা করুন…", "Please wait…")}
          </Text>
        )}

        {view.evidence && (
          <View
            style={styles.card}
            onLayout={(e) =>
              scroll.current?.scrollTo({
                y: e.nativeEvent.layout.y,
                animated: false,
              })
            }
          >
            <Text accessibilityRole="header" style={styles.title}>
              {localizeText(view.evidence.title, locale)}
            </Text>
            <Image
              source={{ uri: view.evidence.image }}
              resizeMode="contain"
              style={{ height: 320, width: "100%", borderRadius: radii.md }}
              accessibilityLabel="Private claim evidence"
            />
            <UiButton
              variant="secondary"
              title={t(locale, "প্রমাণ বন্ধ করুন", "Close evidence")}
              onPress={() => workspace.dismiss()}
            />
          </View>
        )}

        {view.form && (
          <View
            key={view.form.id}
            onLayout={(e) =>
              scroll.current?.scrollTo({
                y: e.nativeEvent.layout.y,
                animated: false,
              })
            }
          >
            <NativeWorkbenchForm
              form={view.form}
              profile={view.profile}
              busy={view.busy || !!view.paused}
              submitting={view.busy}
              submitLabel={t(locale, "জমা দিন", "Submit")}
              checkStyle="checkbox"
              onSubmit={(values, formId) => void workspace.submit(values, formId)}
              onDismiss={() => workspace.dismiss()}
            />
          </View>
        )}

        {/* TAB 1 (FARMER): WALLET & LEDGER */}
        {!view.form && !view.evidence && showFarmerWalletView && (
          <>
            <View style={styles.walletStrip}>
              <View style={styles.rowBetween}>
                <View style={{ flex: 1, gap: 2 }}>
                  <AppText variant="label" color={colors.brandDeep}>
                    {t(locale, "পালিতো ওয়ালেট", "Palito Wallet")}
                  </AppText>
                  <AppText variant="caption" color={colors.muted}>
                    {t(locale, "অ্যাকাউন্ট:", "Account:")} {walletAccountCode} ·{" "}
                    {t(locale, "লেনদেন:", "Entries:")}{" "}
                    {formatLocaleNumber(ledgerRows.length, locale)}
                  </AppText>
                </View>
                {hasFarmerVoice && (
                  <NativeVoiceSpeakButton
                    id="mobile-finance-wallet-summary"
                    textBn={walletOnlySpeech.bn}
                    textEn={walletOnlySpeech.en}
                    locale={locale}
                    variant="icon"
                  />
                )}
              </View>
              <AppText variant="title" color={colors.brandDeep}>
                {displayedWallet}
              </AppText>
            </View>

            {pendingIntentCards.map((intent) => (
              <View key={intent.id} style={styles.intentCard}>
                <AppText variant="label" color={colors.warning}>
                  {localizeText(intent.title, locale)}
                </AppText>
                <AppText variant="small" color={colors.text}>
                  {intent.lines.map((l) => localizeText(l, locale)).join(" · ")}
                </AppText>
                {intent.actions.map((action) => (
                  <UiButton
                    key={action.label}
                    variant="primary"
                    title={localizeText(action.label, locale)}
                    disabled={controlsDisabled}
                    onPress={action.run}
                  />
                ))}
              </View>
            ))}

            <View style={styles.filterBox}>
              <TextInput
                style={styles.input}
                accessibilityLabel={t(locale, "লেনদেন খুঁজুন", "Search ledger transactions")}
                placeholder={t(locale, "বিবরণ, তারিখ বা পরিমাণ দিয়ে খুঁজুন…", "Search by description, date, or amount…")}
                placeholderTextColor={colors.muted}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              <View style={styles.filterRow}>
                {(
                  [
                    ["all", t(locale, "সব লেনদেন", "All")],
                    ["CREDIT", t(locale, "জমা (Credit)", "Credit")],
                    ["DEBIT", t(locale, "ব্যয় (Debit)", "Debit")],
                  ] as const
                ).map(([val, label]) => (
                  <Pressable
                    key={val}
                    accessibilityRole="button"
                    accessibilityState={{ selected: ledgerDirection === val }}
                    onPress={() => setLedgerDirection(val)}
                    style={[
                      styles.filterChip,
                      ledgerDirection === val && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        ledgerDirection === val && styles.filterChipTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>

            <Card>
              {filteredLedgerRows.length === 0 ? (
                <Text style={styles.text}>
                  {t(
                    locale,
                    "এখনো কোনো লেজার লেনদেন পাওয়া যায়নি।",
                    "No ledger transactions found.",
                  )}
                </Text>
              ) : (
                filteredLedgerRows.map((row) => {
                  const isCredit = row.direction === "CREDIT";
                  const formattedAmount = formatBdtWithCommas(
                    row.rawAmount,
                    locale,
                  );
                  return (
                    <View key={row.card.id} style={styles.ledgerRow}>
                      <View style={styles.rowBetween}>
                        <Badge tone={isCredit ? "success" : "danger"}>
                          {isCredit
                            ? t(locale, "জমা", "Credit")
                            : t(locale, "ব্যয়", "Debit")}
                        </Badge>
                        <AppText
                          variant="label"
                          color={isCredit ? colors.brand : colors.danger}
                        >
                          {isCredit ? "+" : "-"}
                          {formattedAmount}
                        </AppText>
                      </View>
                      <AppText variant="body" color={colors.text}>
                        {localizeText(row.description, locale)}
                      </AppText>
                      <View style={styles.rowBetween}>
                        <AppText variant="caption" color={colors.muted}>
                          {localizeText(row.timestamp, locale)}
                        </AppText>
                        {hasFarmerVoice && (
                          <NativeVoiceSpeakButton
                            id={`mobile-ledger-${row.card.id}`}
                            textBn={`${isCredit ? "জমা" : "ব্যয়"} ${formatBdtForSpeech(row.rawAmount, "bn")}। ${localizeText(row.description, "bn")}।`}
                            textEn={`${isCredit ? "Credit" : "Debit"} ${formatBdtForSpeech(row.rawAmount, "en")}. ${localizeText(row.description, "en")}.`}
                            locale={locale}
                            variant="icon"
                          />
                        )}
                      </View>
                    </View>
                  );
                })
              )}
            </Card>
          </>
        )}

        {/* TAB 2 (FARMER): LOANS */}
        {!view.form && !view.evidence && showFarmerLoansView && (
          <>
            <View style={styles.filterBox}>
              <TextInput
                style={styles.input}
                accessibilityLabel={t(locale, "কৃষি ঋণ খুঁজুন", "Search loans")}
                placeholder={t(locale, "পশু, ব্যাংক বা উদ্দেশ্য দিয়ে খুঁজুন…", "Search by animal, bank, or purpose…")}
                placeholderTextColor={colors.muted}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              <View style={styles.filterRow}>
                {(
                  [
                    ["all", t(locale, "সব ঋণ", "All")],
                    ["SUBMITTED", t(locale, "আবেদনকৃত", "Submitted")],
                    ["APPROVED", t(locale, "অনুমোদিত", "Approved")],
                    ["ACTIVE", t(locale, "সক্রিয়", "Active")],
                    ["SETTLED", t(locale, "নিষ্পত্তি", "Settled")],
                  ] as const
                ).map(([val, label]) => (
                  <Pressable
                    key={val}
                    accessibilityRole="button"
                    accessibilityState={{ selected: farmerLoanFilter === val }}
                    onPress={() => setFarmerLoanFilter(val)}
                    style={[
                      styles.filterChip,
                      farmerLoanFilter === val && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        farmerLoanFilter === val && styles.filterChipTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
            </View>
            {!view.busy && filteredFarmerLoans.length === 0 ? (
              <Card>
                <Text style={styles.text}>
                  {t(locale, "কোনো কৃষি ঋণ পাওয়া যায়নি।", "No loans found.")}
                </Text>
              </Card>
            ) : (
              <WorkspaceRecords
                cards={filteredFarmerLoans}
                busy={controlsDisabled}
                locale={locale}
              />
            )}
          </>
        )}

        {/* GENERIC TABS (Valuations, Insurance, Detail Views, Bank/Insurer/Vet/Admin) */}
        {!view.form && !view.evidence && showGenericView && (
          <>
            {financeContextActions.length > 0 && (
              <WorkspaceActions
                actions={financeContextActions}
                busy={controlsDisabled}
                locale={locale}
              />
            )}
            {!isDetailSubView && !(isAdmin && adminTab === "reconcile") && (
              <View style={styles.filterBox}>
                <TextInput
                  style={styles.input}
                  accessibilityLabel={t(locale, "আর্থিক রেকর্ড খুঁজুন", "Search financial records")}
                  placeholder={t(locale, "পশু, ট্যাগ, প্রতিষ্ঠান বা অবস্থা খুঁজুন…", "Search by animal, tag, institution, or status…")}
                  placeholderTextColor={colors.muted}
                  value={searchQuery}
                  onChangeText={setSearchQuery}
                />
                {isFarmer && farmerTab === "insurance" && (
                  <View style={styles.filterRow}>
                    {(
                      [
                        ["all", t(locale, "সব বীমা ও দাবি", "All")],
                        ["SUBMITTED", t(locale, "পলিসি আবেদন", "Applications")],
                        ["ACTIVE", t(locale, "সক্রিয় পলিসি", "Active")],
                        ["claims", t(locale, "বীমা দাবি", "Claims")],
                      ] as const
                    ).map(([val, label]) => (
                      <Pressable
                        key={val}
                        accessibilityRole="button"
                        accessibilityState={{ selected: insuranceSub === val }}
                        disabled={controlsDisabled}
                        onPress={() => {
                          setInsuranceSub(val);
                          void workspace.act(() => workspace.insuranceHome(val));
                        }}
                        style={[
                          styles.filterChip,
                          insuranceSub === val && styles.filterChipActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.filterChipText,
                            insuranceSub === val && styles.filterChipTextActive,
                          ]}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
            )}
            {view.profile && !view.busy && !filteredGenericCards.length && (
              <Card>
                <Text style={styles.text}>
                  {t(locale, "কোনো রেকর্ড পাওয়া যায়নি।", "No records to show.")}
                </Text>
              </Card>
            )}
            <WorkspaceRecords
              cards={filteredGenericCards}
              busy={controlsDisabled}
              locale={locale}
            />
          </>
        )}

        {view.disclosure ? (
          <Text style={{ fontSize: 12, color: colors.muted, paddingTop: 4 }}>
            {localizeText(view.disclosure, locale)}
          </Text>
        ) : null}
      </ScrollView>

      {!view.busy && !!view.notice && view.notice !== dismissedNotice && (
        <View
          accessibilityLiveRegion="polite"
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            backgroundColor: colors.brandDeep,
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
        >
          <Text
            accessibilityRole="alert"
            style={{
              flex: 1,
              color: colors.surface,
              fontSize: 13,
              fontWeight: "600",
            }}
          >
            {localizeText(view.notice, locale)}
          </Text>
          {hasFarmerVoice && (
            <NativeVoiceSpeakButton
              id={`mobile-finance-toast-${view.notice}`}
              textBn={localizeText(view.notice, "bn")}
              textEn={localizeText(view.notice, "en")}
              locale={locale}
              variant="icon"
              dark
            />
          )}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss notice"
            onPress={() => setDismissedNotice(view.notice)}
            style={{ paddingHorizontal: 8, paddingVertical: 4 }}
          >
            <Text style={{ color: "#CCE0DB", fontWeight: "700", fontSize: 14 }}>
              ✕
            </Text>
          </Pressable>
        </View>
      )}
      <WorkspaceBottomNav area="finance" profile={view.profile} />
      <FinanceSelectionModal
        mode={pickerMode}
        locale={locale}
        onClose={() => setPickerMode(null)}
        onRequestValuation={(animal) =>
          void workspace.openValuationForAnimal(animal)
        }
        onRequestQuote={(animal, valuationId, maxCapMinor) =>
          void workspace.openQuoteForAnimal(animal, valuationId, maxCapMinor)
        }
        onApplyPolicy={(animal) => void workspace.openPolicyForAnimal(animal)}
      />
    </View>
  );
}
