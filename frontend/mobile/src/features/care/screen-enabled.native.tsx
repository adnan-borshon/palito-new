import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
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
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import {
  getFarmerPageVoiceGuide,
  type FarmerVoicePageKey,
} from "@palito/shared/bangla-voice";
import {
  formatLocaleNumber,
  localizeText,
  normalizeLocale,
  t,
} from "@palito/shared/i18n";
import {
  SYNC_PAUSED,
  careDisplayGroups,
  CareWorkspace,
  careInitialView,
  type CareSection,
  type CareView,
} from "@palito/shared/care";
import { AdminWorkspace } from "@palito/shared/admin-workspace";
import {
  classifyActionPresentation,
  humanizeHealthKey,
  isWorkspaceTabActive,
  partitionWorkspaceActions,
} from "@palito/shared/workspace-presentation";
import { AppText, Button as UiButton, Card } from "@/components/ui";
import {
  isNativeFirebaseEnabled,
  mobileCareTransport,
  resolveMobileBearer,
  subscribeMobileToken,
} from "@/lib/mobile-session";
import {
  clearMobileViewCache,
  readCachedCareView,
  writeCachedCareView,
} from "@/lib/mobile-view-cache";
import { useMobileSession } from "../mobile-session-provider";
import { NativeWorkbenchForm } from "../workbench-form.native";
import { colors, radii, spacing } from "@/theme";
import {
  WorkspaceActions,
  WorkspaceBottomNav,
  WorkspaceHeader,
  WorkspaceOverview,
  WorkspaceRecords,
  WorkspaceTabs,
} from "../workspace-layout.native";
import { UrgentVisitModal } from "./urgent-visit-modal.native";
import { NativeVoiceSpeakButton } from "./voice-speak.native";

const useOptionalSearchParams =
  typeof ExpoRouter.useLocalSearchParams === "function"
    ? ExpoRouter.useLocalSearchParams
    : () => ({});

const PushDevice = lazy(() => import("./push.native"));
const PushRefresh = lazy(() =>
  import("./push.native").then((module) => ({ default: module.PushRefresh })),
);
const ConsultationVideo = lazy(() => import("./consultation-video.native"));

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

const secondaryCareToolPattern = /(Notification prefs|Notifications|Set area)/i;
const sidebarPromotedFeaturePattern =
  /(Find a vet|Vaccine schedule|Disease alerts|Veterinary advisory|Published content|Pharmacy & orders|AI triage)/i;
const mobileBottomNavDuplicatePattern =
  /^(সহায়তা · Help & support|বিজ্ঞপ্তি · Notifications)$/i;
const backActionPattern = /^(Back|ফিরে যান|ফিরুন|সব খামার)/i;

type VetActiveTab = "home" | "visits" | "schedule" | "alerts" | "prescriptions";

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  page: { padding: 16, gap: 14, backgroundColor: colors.background },
  sections: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: spacing.xs,
  },
  section: {
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: "transparent",
    minHeight: 44,
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  selected: { backgroundColor: colors.brand, borderColor: colors.brand },
  card: {
    padding: 16,
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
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
  text: { fontSize: 15, color: colors.text },
  alertBox: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.brandPale,
    borderWidth: 1,
    borderColor: "#CCE0DB",
    color: colors.brandDeep,
    fontSize: 14,
  },
  filterBox: {
    padding: 12,
    gap: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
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
  moreToolsBox: {
    gap: 10,
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  moreToolsToggle: {
    minHeight: 44,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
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
  kpiTileDanger: {
    borderColor: colors.danger,
    backgroundColor: "#FDF2F4",
  },
  subViewHeader: {
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 10,
  },
});

export default function CareScreen({
  operations = false,
  inboxOnly = false,
}: {
  operations?: boolean;
  inboxOnly?: boolean;
}) {
  const session = useMobileSession();
  const routeParams = useOptionalSearchParams() as {
    view?: string;
    section?: string;
  };
  const requestedTarget = operations
    ? typeof routeParams.section === "string"
      ? routeParams.section
      : "overview"
    : inboxOnly
      ? "inbox"
      : typeof routeParams.view === "string"
        ? routeParams.view
        : "home";
  const requestedTargetRef = useRef(requestedTarget);
  useEffect(() => {
    requestedTargetRef.current = requestedTarget;
  }, [requestedTarget]);
  const initialCacheKey = `${operations ? "ops" : inboxOnly ? "inbox" : "care"}:${requestedTarget}`;
  const [view, setView] = useState<CareView>(
    () =>
      readCachedCareView(
        session.profile?.userId,
        session.locale,
        initialCacheKey,
      ) ?? careInitialView(inboxOnly),
  );
  const [showMoreTools, setShowMoreTools] = useState(false);
  const [urgentModalOpen, setUrgentModalOpen] = useState(false);
  const [dismissedNotice, setDismissedNotice] = useState("");
  const [vetTab, setVetTab] = useState<VetActiveTab>("home");
  const [searchQuery, setSearchQuery] = useState("");
  const [speciesFilter, setSpeciesFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");
  const [visitFilter, setVisitFilter] = useState("all");
  const [adminFilter, setAdminFilter] = useState("all");
  const scroll = useRef<ScrollViewInstance>(null);
  const [workspace] = useState(
    () =>
      new (operations ? AdminWorkspace : CareWorkspace)(
        mobileCareTransport,
        randomUUID,
        (v) => setView(v),
        inboxOnly,
      ),
  );
  const picking = useRef(false);

  const resetFilters = () => {
    setSearchQuery("");
    setSpeciesFilter("all");
    setStatusFilter("all");
    setVisitFilter("all");
    setAdminFilter("all");
  };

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

  // Keep workspace synced when user switches language in header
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

  const openRequestedTarget = useCallback(
    (target: string) => {
      const cacheKey = `${operations ? "ops" : inboxOnly ? "inbox" : "care"}:${target}`;
      const cached = readCachedCareView(
        sessionUserIdRef.current,
        sessionLocaleRef.current,
        cacheKey,
      );
      if (cached) {
        setView(cached);
      }
      const silent = !!cached;
      if (operations) {
        return workspace.act(
          () => (workspace as AdminWorkspace).openSection(target),
          silent,
        );
      }
      if (inboxOnly) {
        return workspace.act(() => workspace.home(), silent);
      }
      if (
        target === "home" ||
        target === "visits" ||
        target === "schedule" ||
        target === "alerts" ||
        target === "prescriptions"
      ) {
        setVetTab(target);
      }
      return workspace.act(() => workspace.openCareView(target), silent);
    },
    [inboxOnly, operations, workspace],
  );

  // Persist loaded views into the security-scoped memory cache for instant tab switching
  useEffect(() => {
    if (!sessionProfile?.userId || !view.profile) return;
    const key = operations
      ? `ops:${requestedTarget}`
      : inboxOnly
        ? "inbox:inbox"
        : `care:${view.section ?? requestedTarget}`;
    writeCachedCareView(sessionProfile.userId, session.locale, key, view);
  }, [inboxOnly, operations, requestedTarget, session.locale, sessionProfile?.userId, view]);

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
        if (!active() || picking.current || workspace.view.videoCall) return;
        void resolveMobileBearer(false).then((cred) => {
          if (
            alive &&
            cred &&
            active() &&
            !picking.current &&
            !workspace.view.videoCall
          ) {
            void openRequestedTarget(requestedTargetRef.current);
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
        else if (state === "background" && !picking.current) {
          clearMobileViewCache();
          workspace.clear();
        }
      });
      const schedule = () => {
        if (!alive) return;
        timer = setTimeout(() => {
          if (!alive) return;
          const run =
            active() && !picking.current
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
    }, [workspace, openRequestedTarget]),
  );

  const lastMobileTargetRef = useRef(requestedTarget);
  useEffect(() => {
    if (!focusedRef.current) return;
    if (lastMobileTargetRef.current === requestedTarget) return;
    lastMobileTargetRef.current = requestedTarget;
    resetFilters();
    void openRequestedTarget(requestedTarget);
  }, [requestedTarget, openRequestedTarget]);

  const call = view.videoCall;
  useEffect(() => {
    if (!view.privateCode) return;
    const timer = setTimeout(() => workspace.hidePrivateCode(), 120_000);
    return () => clearTimeout(timer);
  }, [view.privateCode, workspace]);
  const leaveVideo = useCallback(
    (notice?: string) => {
      if (workspace.view.videoCall === call) workspace.leaveVideo(notice);
    },
    [workspace, call],
  );
  useEffect(
    () => (call ? workspace.watchVideoAccess(call) : undefined),
    [workspace, call],
  );

  async function image(evidence: boolean) {
    const id = view.uploadAnimalId,
      uid =
        view.profile?.userId ??
        tryNativeFirebaseAuth()?.getAuth()?.currentUser?.uid;
    if (!id || !uid) return;
    picking.current = true;
    const selected = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      quality: 0.7,
      exif: false,
      allowsMultipleSelection: false,
    }).finally(() => {
      picking.current = false;
    });
    const currentUid = () =>
      workspace.view.profile?.userId ??
      tryNativeFirebaseAuth()?.getAuth()?.currentUser?.uid;
    if (selected.canceled) {
      if (currentUid() === uid)
        await workspace.act(() => workspace.passport(id));
      return;
    }
    const asset = selected.assets[0];
    if (!asset || currentUid() !== uid) return;
    const file = new File(asset.uri);
    if (file.size > 1048576) throw new Error("Choose an image up to 1 MiB.");
    const bytes = await file.bytes();
    await workspace.act(async () => {
      await workspace.passport(id);
      await workspace.upload(
        id,
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ) as ArrayBuffer,
        asset.mimeType ?? file.type,
        evidence,
      );
    });
  }

  function selectAnimalPhoto(source: "library" | "camera") {
    const run = async () => {
      const animalId = view.uploadAnimalId;
      const uid =
        view.profile?.userId ??
        tryNativeFirebaseAuth()?.getAuth()?.currentUser?.uid;
      if (!animalId || !uid) return;
      if (source === "camera") {
        const permission = await ImagePicker.requestCameraPermissionsAsync();
        if (!permission.granted) {
          throw new Error(
            t(
              locale,
              "ক্যামেরা ব্যবহারের অনুমতি প্রয়োজন।",
              "Camera permission is required to take an animal photo.",
            ),
          );
        }
      }
      picking.current = true;
      const selected = await (
        source === "camera"
          ? ImagePicker.launchCameraAsync({
              mediaTypes: ["images"],
              quality: 0.75,
              exif: false,
              allowsMultipleSelection: false,
            })
          : ImagePicker.launchImageLibraryAsync({
              mediaTypes: ["images"],
              quality: 0.75,
              exif: false,
              allowsMultipleSelection: false,
            })
      ).finally(() => {
        picking.current = false;
      });
      const currentUid = () =>
        workspace.view.profile?.userId ??
        tryNativeFirebaseAuth()?.getAuth()?.currentUser?.uid;
      if (selected.canceled) {
        if (currentUid() === uid)
          await workspace.act(() => workspace.passport(animalId));
        return;
      }
      const asset = selected.assets[0];
      if (!asset || currentUid() !== uid) return;
      const file = new File(asset.uri);
      if (file.size > 4194304) {
        throw new Error(
          t(
            locale,
            "সর্বোচ্চ ৪ এমবি ছবি নির্বাচন করুন।",
            "Choose an image up to 4 MB.",
          ),
        );
      }
      const bytes = await file.bytes();
      const mime =
        asset.mimeType &&
        ["image/png", "image/jpeg", "image/webp"].includes(asset.mimeType)
          ? asset.mimeType
          : file.type &&
              ["image/png", "image/jpeg", "image/webp"].includes(file.type)
            ? file.type
            : "image/jpeg";
      await workspace.act(async () => {
        await workspace.uploadAnimalPhoto(
          animalId,
          bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          ) as ArrayBuffer,
          mime,
        );
      });
    };
    void run().catch((err) =>
      workspace.act(async () => {
        throw err instanceof Error
          ? err
          : new Error(
              t(
                locale,
                "সর্বোচ্চ ৪ এমবি PNG, JPEG বা WebP ছবি নির্বাচন করুন।",
                "Choose a PNG, JPEG, or WebP image up to 4 MB.",
              ),
            );
      }),
    );
  }

  function selectUpload(evidence: boolean) {
    void image(evidence).catch(() =>
      workspace.act(async () => {
        throw new Error("Choose a PNG or JPEG image up to 1 MiB.");
      }),
    );
  }

  async function pickFarmPhoto(source: "library" | "camera") {
    const farmId = view.uploadFarmId;
    const uid =
      view.profile?.userId ??
      tryNativeFirebaseAuth()?.getAuth()?.currentUser?.uid;
    if (!farmId || !uid) return;
    if (source === "camera") {
      const permission = await ImagePicker.requestCameraPermissionsAsync();
      if (!permission.granted) {
        throw new Error(
          t(
            locale,
            "ক্যামেরা ব্যবহারের অনুমতি প্রয়োজন।",
            "Camera permission is required to take a farm photo.",
          ),
        );
      }
    }
    picking.current = true;
    const selected = await (
      source === "camera"
        ? ImagePicker.launchCameraAsync({
            mediaTypes: ["images"],
            quality: 0.75,
            exif: false,
            allowsMultipleSelection: false,
          })
        : ImagePicker.launchImageLibraryAsync({
            mediaTypes: ["images"],
            quality: 0.75,
            exif: false,
            allowsMultipleSelection: false,
          })
    ).finally(() => {
      picking.current = false;
    });
    const currentUid = () =>
      workspace.view.profile?.userId ??
      tryNativeFirebaseAuth()?.getAuth()?.currentUser?.uid;
    if (selected.canceled) {
      if (currentUid() === uid)
        await workspace.act(() => workspace.farmDetail(farmId));
      return;
    }
    const asset = selected.assets[0];
    if (!asset || currentUid() !== uid) return;
    const file = new File(asset.uri);
    if (file.size > 4194304) {
      throw new Error(
        t(
          locale,
          "সর্বোচ্চ ৪ এমবি ছবি নির্বাচন করুন।",
          "Choose an image up to 4 MB.",
        ),
      );
    }
    const bytes = await file.bytes();
    const mime =
      asset.mimeType &&
      ["image/png", "image/jpeg", "image/webp"].includes(asset.mimeType)
        ? asset.mimeType
        : file.type &&
            ["image/png", "image/jpeg", "image/webp"].includes(file.type)
          ? file.type
          : "image/jpeg";
    await workspace.act(async () => {
      await workspace.uploadFarmPhoto(
        farmId,
        bytes.buffer.slice(
          bytes.byteOffset,
          bytes.byteOffset + bytes.byteLength,
        ) as ArrayBuffer,
        mime,
      );
    });
  }

  function selectFarmPhoto(source: "library" | "camera") {
    void pickFarmPhoto(source).catch((err) =>
      workspace.act(async () => {
        throw err instanceof Error
          ? err
          : new Error(
              t(
                locale,
                "সর্বোচ্চ ৪ এমবি PNG, JPEG বা WebP ছবি নির্বাচন করুন।",
                "Choose a PNG, JPEG, or WebP image up to 4 MB.",
              ),
            );
      }),
    );
  }

  const activeProfile = view.profile ?? session.profile;
  const locale = activeProfile?.locale
    ? normalizeLocale(activeProfile.locale)
    : session.locale;

  const { urgentActions, otherActions, urgentCards, otherCards } =
    careDisplayGroups(view);
  const controlsDisabled = view.busy || !!view.paused || !!view.form;
  const isVet = !!view.profile?.memberships.some((m) => m.role === "VET");
  const isFarmerAccount =
    !!view.profile && view.profile.memberships.length === 0;
  const isFarmer = !operations && !inboxOnly && !isVet;
  const hasFarmerVoice =
    isFarmerAccount &&
    !view.paused &&
    !view.privateCode &&
    !!view.profile?.features?.voice;

  const voicePageKey: FarmerVoicePageKey = inboxOnly
    ? "inbox"
    : view.section === "animals"
      ? "care:animals"
      : view.section === "visits"
        ? "care:visits"
        : view.section === "prescriptions"
          ? "care:prescriptions"
          : view.section === null
            ? /Passport|পাসপোর্ট/i.test(view.title)
              ? "care:passport"
              : "care:subview"
            : "care:home";
  const pageVoiceGuide = hasFarmerVoice
    ? {
        id: `mobile-guide-${voicePageKey}`,
        ...getFarmerPageVoiceGuide(voicePageKey),
      }
    : null;

  const area = operations ? "operations" : inboxOnly ? "inbox" : "care";
  const { tabActions, otherActions: remainingActions } =
    partitionWorkspaceActions(area, otherActions);

  const filteredRemaining = isVet
    ? remainingActions.filter(
        (a) => !/(My availability|Disease alerts|Professional profile)/i.test(a.label),
      )
    : remainingActions;

  const isAdminSubView = operations && view.section === null;
  const adminBackActions = isAdminSubView
    ? filteredRemaining.filter((a) => backActionPattern.test(a.label))
    : [];
  const adminSubViewActions = isAdminSubView
    ? filteredRemaining.filter((a) => !backActionPattern.test(a.label))
    : [];

  const primaryActions = isAdminSubView
    ? []
    : area === "care" && view.section === "home"
      ? filteredRemaining.filter(
          (a) =>
            !secondaryCareToolPattern.test(a.label) &&
            !sidebarPromotedFeaturePattern.test(a.label) &&
            !mobileBottomNavDuplicatePattern.test(a.label),
        )
      : filteredRemaining;
  const secondaryActions =
    area === "care" && view.section === "home"
      ? filteredRemaining.filter(
          (a) =>
            secondaryCareToolPattern.test(a.label) &&
            !mobileBottomNavDuplicatePattern.test(a.label),
        )
      : [];

  const healthCard = operations
    ? view.cards.find((card) => card.id === "health")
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
    !operations || view.section !== "home"
      ? null
      : /Users & access|ব্যবহারকারী/i.test(view.title)
        ? "users"
        : /Content|শিক্ষামূলক কন্টেন্ট/i.test(view.title)
          ? "content"
          : /Pharmacy & orders|ফার্মেসি ও অর্ডার/i.test(view.title)
            ? "pharmacy"
            : /Audit log|অডিট/i.test(view.title)
              ? "audit"
              : /Support inbox|সহায়তা/i.test(view.title)
                ? "support"
                : /Reports|প্রতিবেদন/i.test(view.title)
                  ? "reports"
                  : "overview";
  const baseOtherCards =
    operations && adminKpis.length > 0
      ? otherCards.map((card) =>
          card.id === "health"
            ? {
                ...card,
                lines: card.lines.filter(
                  (line) => !/^[A-Za-z_ ]+:\s*\d+$/.test(line.trim()),
                ),
              }
            : card,
        )
      : otherCards;

  // Client-side search & filter parity with Web CareDashboard
  const q = searchQuery.trim().toLowerCase();
  const displayOtherCards = baseOtherCards.filter((card) => {
    const haystack = `${card.title} ${card.lines.join(" ")}`.toLowerCase();
    if (q && !haystack.includes(q)) return false;

    if (isFarmer && view.section === "animals") {
      const isFarmCard = card.group?.includes("আমার খামার");
      if (!isFarmCard) {
        if (speciesFilter !== "all" && !haystack.includes(speciesFilter)) {
          return false;
        }
        if (statusFilter !== "all" && !haystack.includes(statusFilter)) {
          return false;
        }
      }
    }

    if (
      (view.section === "visits" || (isVet && vetTab === "visits")) &&
      visitFilter !== "all"
    ) {
      if (visitFilter === "urgent")
        return !!card.urgent || haystack.includes("urgent");
      if (visitFilter === "pending") return haystack.includes("requested");
      if (visitFilter === "active")
        return (
          haystack.includes("accepted") || haystack.includes("in_progress")
        );
      if (visitFilter === "past")
        return (
          haystack.includes("completed") ||
          haystack.includes("cancelled") ||
          haystack.includes("rejected")
        );
    }

    if (operations && adminFilter !== "all") {
      if (adminActiveSection === "users" || adminActiveSection === "content") {
        if (!haystack.includes(adminFilter)) return false;
      } else if (adminActiveSection === "pharmacy") {
        if (adminFilter === "catalog") {
          if (!card.group?.includes("Pharmacy catalog")) return false;
        } else if (!haystack.includes(adminFilter)) {
          return false;
        }
      }
    }

    return true;
  });

  const handleOverviewSelect = (kind: "farm" | "animal" | "visit" | "request") => {
    if (controlsDisabled) return;
    resetFilters();
    if (isVet) {
      void openRequestedTarget(kind === "request" ? "home" : "visits");
    } else {
      const target: CareSection = kind === "visit" ? "visits" : "animals";
      void openRequestedTarget(target);
    }
  };

  const farmerSections: { id: CareSection; label: string }[] = [
    { id: "home", label: t(locale, "প্রধান পাতা", "Overview") },
    { id: "animals", label: t(locale, "খামার ও পশু", "Farms & Herd") },
    { id: "visits", label: t(locale, "ভিজিট", "Visits") },
    { id: "prescriptions", label: t(locale, "প্রেসক্রিপশন", "Prescriptions") },
  ];

  const vetTabItems = [
    {
      key: "home",
      label: t(locale, "ট্রায়াজ ও অনুরোধ", "Triage & Requests"),
      icon: "stethoscope" as const,
      active: vetTab === "home" && view.section === "home",
      onSelect: () => {
        resetFilters();
        void openRequestedTarget("home");
      },
    },
    {
      key: "visits",
      label: t(locale, "ভিজিট ও পরামর্শ", "Consultations"),
      icon: "calendar" as const,
      active: vetTab === "visits" && view.section === "visits",
      onSelect: () => {
        resetFilters();
        void openRequestedTarget("visits");
      },
    },
    {
      key: "schedule",
      label: t(locale, "আমার সময়সূচি", "My Schedule"),
      icon: "clock" as const,
      active: vetTab === "schedule" && view.section === null,
      onSelect: () => {
        resetFilters();
        void openRequestedTarget("schedule");
      },
    },
    ...(view.profile?.features?.alerts
      ? [
          {
            key: "alerts",
            label: t(locale, "রোগের সতর্কতা", "Disease Alerts"),
            icon: "shield-alert" as const,
            active: vetTab === "alerts" && view.section === null,
            onSelect: () => {
              resetFilters();
              void openRequestedTarget("alerts");
            },
          },
        ]
      : []),
    {
      key: "prescriptions",
      label: t(locale, "প্রেসক্রিপশন", "Prescriptions"),
      icon: "file-check" as const,
      active: vetTab === "prescriptions" && view.section === "prescriptions",
      onSelect: () => {
        resetFilters();
        void openRequestedTarget("prescriptions");
      },
    },
  ];

  const showGuidedUrgent =
    isFarmer &&
    !!view.profile?.features?.appointmentBooking &&
    !view.form &&
    (urgentActions.length > 0 ||
      (view.section !== "home" && view.section !== null));

  if (call)
    return (
      <Suspense
        fallback={
          <UiButton
            variant="secondary"
            title={t(locale, "ভিডিও সংযোগ বাতিল", "Cancel video connection")}
            onPress={() => leaveVideo()}
          />
        }
      >
        <ConsultationVideo call={call} leave={leaveVideo} />
      </Suspense>
    );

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
          area={area}
          profile={view.profile}
          title={view.title}
          busy={controlsDisabled}
          voiceGuide={pageVoiceGuide}
          activeView={
            operations
              ? adminActiveSection ?? requestedTarget
              : view.section ?? requestedTarget
          }
          refresh={{
            label: operations
              ? t(locale, "রিফ্রেশ", "Refresh administration")
              : inboxOnly
                ? t(locale, "রিফ্রেশ", "Refresh inbox")
                : t(locale, "তথ্য হালনাগাদ", "Load / refresh care"),
            run: () => void workspace.refresh(),
          }}
        />
        {view.paused && (
          <Text accessibilityRole="alert" style={styles.alertBox}>
            {localizeText(SYNC_PAUSED, locale)}
          </Text>
        )}

        {/* Single unified Urgent Visit button for Farmers (no duplicate button!) */}
        {showGuidedUrgent && (
          <UiButton
            variant="danger"
            icon="warning-outline"
            title={t(locale, "জরুরি ভিজিট", "Urgent Visit")}
            disabled={controlsDisabled}
            onPress={() => setUrgentModalOpen(true)}
          />
        )}
        {!isFarmer && urgentActions.length > 0 && (
          <WorkspaceActions actions={urgentActions} busy={controlsDisabled} locale={locale} />
        )}

        {/* Vet Practice Profile button (parity with Web header) */}
        {isVet && !operations && !inboxOnly && !view.form && (
          <UiButton
            variant="secondary"
            icon="person-outline"
            title={t(locale, "পেশাগত প্রোফাইল", "Practice Profile")}
            disabled={controlsDisabled}
            onPress={() =>
              void workspace.act(() => workspace.openProfessionalProfile())
            }
          />
        )}

        {/* Role-scoped Section Tabs: Dedicated Clinical Desk for Vets vs Care sections for Farmers */}
        {view.profile && !operations && !inboxOnly && (
          isVet ? (
            <WorkspaceTabs
              label={t(locale, "ক্লিনিক্যাল ডেস্ক বিভাগ", "Clinical desk sections")}
              busy={controlsDisabled}
              locale={locale}
              items={vetTabItems}
            />
          ) : (
            <View accessibilityRole="tablist" style={styles.sections}>
              {farmerSections.map((section) => {
                const selected = view.section === section.id;
                return (
                  <Pressable
                    key={section.id}
                    accessibilityRole="tab"
                    accessibilityState={{
                      selected,
                      disabled: view.busy || !!view.paused || !!view.form,
                    }}
                    disabled={controlsDisabled}
                    style={[styles.section, selected && styles.selected]}
                    onPress={() => {
                      resetFilters();
                      void openRequestedTarget(section.id);
                    }}
                  >
                    <Text
                      style={{
                        color: selected ? colors.surface : colors.brandDark,
                        fontWeight: selected ? "700" : "600",
                      }}
                    >
                      {section.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          )
        )}

        {view.profile && tabActions.length > 0 && (
          <WorkspaceTabs
            label={
              operations
                ? t(locale, "প্রশাসন বিভাগ", "Administration sections")
                : t(locale, "ইনবক্স ফিল্টার", "Inbox filters")
            }
            busy={controlsDisabled}
            locale={locale}
            items={tabActions.map((action) => ({
              key: action.label,
              label: action.label,
              icon: classifyActionPresentation(action).icon,
              active: isWorkspaceTabActive(
                operations ? "operations" : "inbox",
                view.title,
                action.label,
              ),
              onSelect: () => {
                resetFilters();
                action.run();
              },
            }))}
          />
        )}

        {urgentCards.length > 0 && (
          <WorkspaceRecords cards={urgentCards} busy={controlsDisabled} locale={locale} />
        )}
        {view.section === "home" && !operations && !view.form && view.overview && (
          <WorkspaceOverview
            metrics={view.overview}
            locale={locale}
            onSelectKind={handleOverviewSelect}
          />
        )}
        {isAdminSubView &&
          !view.form &&
          (adminBackActions.length > 0 || adminSubViewActions.length > 0) && (
            <View style={styles.subViewHeader}>
              {adminBackActions.length > 0 && (
                <UiButton
                  variant="secondary"
                  icon="arrow-back-outline"
                  title={localizeText(adminBackActions[0]!.label, locale)}
                  disabled={controlsDisabled}
                  onPress={() => {
                    resetFilters();
                    adminBackActions[0]!.run();
                  }}
                />
              )}
              {adminSubViewActions.length > 0 && (
                <WorkspaceActions
                  actions={adminSubViewActions}
                  busy={controlsDisabled}
                  locale={locale}
                />
              )}
            </View>
          )}

        {operations && adminKpis.length > 0 && !view.form && (
          <View style={styles.kpiStrip} accessibilityLabel="System health metrics">
            {adminKpis.map((item) => {
              const isDanger = /dead|fail|stale/i.test(item.label) && item.value > 0;
              return (
                <View
                  key={item.label}
                  style={[styles.kpiTile, isDanger && styles.kpiTileDanger]}
                >
                  <AppText variant="caption" color={isDanger ? colors.danger : colors.muted}>
                    {localizeText(item.label, locale)}
                  </AppText>
                  <AppText
                    variant="title"
                    color={isDanger ? colors.danger : colors.brandDeep}
                  >
                    {formatLocaleNumber(item.value, locale)}
                  </AppText>
                </View>
              );
            })}
          </View>
        )}

        {/* Admin Operations Search & Filter Toolbars matching Web CareDashboard */}
        {operations &&
          view.profile &&
          !view.form &&
          adminActiveSection &&
          ["users", "content", "pharmacy", "audit", "support"].includes(
            adminActiveSection,
          ) && (
            <View style={styles.filterBox}>
              <TextInput
                style={styles.input}
                accessibilityLabel={t(locale, "প্রশাসন রেকর্ড খুঁজুন", "Search admin records")}
                placeholder={
                  adminActiveSection === "users"
                    ? t(locale, "নাম, আইডি বা ভূমিকা খুঁজুন…", "Search by name, ID, or role…")
                    : adminActiveSection === "content"
                      ? t(locale, "শিরোনাম, স্লাগ বা বিভাগ খুঁজুন…", "Search by title, slug, or category…")
                      : adminActiveSection === "pharmacy"
                        ? t(locale, "অর্ডার, SKU বা ঠিকানা খুঁজুন…", "Search by order, SKU, or address…")
                        : adminActiveSection === "audit"
                          ? t(locale, "অ্যাকশন, অ্যাক্টর বা টার্গেট খুঁজুন…", "Search by action, actor, or target…")
                          : t(locale, "রেফারেন্স বা বার্তা খুঁজুন…", "Search by reference or message…")
                }
                placeholderTextColor={colors.muted}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
              {adminActiveSection === "users" && (
                <View style={styles.filterRow}>
                  {(
                    [
                      ["all", t(locale, "সবাই", "All")],
                      ["active", t(locale, "সক্রিয়", "Active")],
                      ["suspended", t(locale, "স্থগিত", "Suspended")],
                      ["farmer", t(locale, "খামারি", "Farmer")],
                      ["vet", t(locale, "চিকিৎসক", "Vet")],
                      ["bank_staff", t(locale, "ব্যাংক", "Bank")],
                      ["insurer_staff", t(locale, "বীমা", "Insurer")],
                    ] as const
                  ).map(([val, label]) => (
                    <Pressable
                      key={val}
                      accessibilityRole="button"
                      accessibilityState={{ selected: adminFilter === val }}
                      onPress={() => setAdminFilter(val)}
                      style={[
                        styles.filterChip,
                        adminFilter === val && styles.filterChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          adminFilter === val && styles.filterChipTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {adminActiveSection === "content" && (
                <View style={styles.filterRow}>
                  {(
                    [
                      ["all", t(locale, "সব নিবন্ধ", "All")],
                      ["draft", t(locale, "খসড়া", "Draft")],
                      ["published", t(locale, "প্রকাশিত", "Published")],
                    ] as const
                  ).map(([val, label]) => (
                    <Pressable
                      key={val}
                      accessibilityRole="button"
                      accessibilityState={{ selected: adminFilter === val }}
                      onPress={() => setAdminFilter(val)}
                      style={[
                        styles.filterChip,
                        adminFilter === val && styles.filterChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          adminFilter === val && styles.filterChipTextActive,
                        ]}
                      >
                        {label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              )}
              {adminActiveSection === "pharmacy" && (
                <View style={styles.filterRow}>
                  {(
                    [
                      ["all", t(locale, "সব", "All")],
                      ["paid", t(locale, "পরিশোধিত", "Paid")],
                      ["packed", t(locale, "প্যাকড", "Packed")],
                      ["shipped", t(locale, "পাঠানো হয়েছে", "Shipped")],
                      ["delivered", t(locale, "ডেলিভার্ড", "Delivered")],
                      ["catalog", t(locale, "পণ্য তালিকা", "Catalog")],
                    ] as const
                  ).map(([val, label]) => (
                    <Pressable
                      key={val}
                      accessibilityRole="button"
                      accessibilityState={{ selected: adminFilter === val }}
                      onPress={() => setAdminFilter(val)}
                      style={[
                        styles.filterChip,
                        adminFilter === val && styles.filterChipActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.filterChipText,
                          adminFilter === val && styles.filterChipTextActive,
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

        {/* Search & Filter Toolbars matching Web CareDashboard */}
        {isFarmer && view.section === "animals" && view.profile && !view.form && (
          <View style={styles.filterBox}>
            <TextInput
              style={styles.input}
              accessibilityLabel={t(locale, "খামার বা পশু খুঁজুন", "Search farms or animals")}
              placeholder={t(locale, "নাম, ট্যাগ বা জেলা দিয়ে খুঁজুন…", "Search by name, tag, or district…")}
              placeholderTextColor={colors.muted}
              value={searchQuery}
              onChangeText={setSearchQuery}
            />
            <View style={styles.filterRow}>
              {(
                [
                  ["all", t(locale, "সব প্রজাতি", "All species")],
                  ["cattle", t(locale, "গরু", "Cattle")],
                  ["goat", t(locale, "ছাগল", "Goat")],
                  ["buffalo", t(locale, "মহিষ", "Buffalo")],
                  ["sheep", t(locale, "ভেড়া", "Sheep")],
                ] as const
              ).map(([val, label]) => (
                <Pressable
                  key={val}
                  accessibilityRole="button"
                  accessibilityState={{ selected: speciesFilter === val }}
                  onPress={() => setSpeciesFilter(val)}
                  style={[
                    styles.filterChip,
                    speciesFilter === val && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      speciesFilter === val && styles.filterChipTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View style={styles.filterRow}>
              {(
                [
                  ["all", t(locale, "সব অবস্থা", "All statuses")],
                  ["active", t(locale, "সক্রিয়", "Active")],
                  ["archived", t(locale, "আর্কাইভকৃত", "Archived")],
                ] as const
              ).map(([val, label]) => (
                <Pressable
                  key={val}
                  accessibilityRole="button"
                  accessibilityState={{ selected: statusFilter === val }}
                  onPress={() => setStatusFilter(val)}
                  style={[
                    styles.filterChip,
                    statusFilter === val && styles.filterChipActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      statusFilter === val && styles.filterChipTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>
          </View>
        )}

        {(view.section === "visits" || (isVet && vetTab === "visits")) &&
          view.profile &&
          !operations &&
          !inboxOnly &&
          !view.form && (
            <View style={styles.filterBox}>
              <View style={styles.filterRow}>
                {(
                  [
                    ["all", t(locale, "সব ভিজিট", "All visits")],
                    ["urgent", t(locale, "জরুরি", "Urgent")],
                    ["pending", t(locale, "অপেক্ষমাণ", "Pending")],
                    ["active", t(locale, "সক্রিয়", "Active")],
                    ["past", t(locale, "সম্পন্ন / বাতিল", "Past")],
                  ] as const
                ).map(([val, label]) => (
                  <Pressable
                    key={val}
                    accessibilityRole="button"
                    accessibilityState={{ selected: visitFilter === val }}
                    onPress={() => setVisitFilter(val)}
                    style={[
                      styles.filterChip,
                      visitFilter === val && styles.filterChipActive,
                    ]}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        visitFilter === val && styles.filterChipTextActive,
                      ]}
                    >
                      {label}
                    </Text>
                  </Pressable>
                ))}
              </View>
              {isFarmer && (
                <UiButton
                  variant="secondary"
                  icon="medkit-outline"
                  title={t(locale, "পশুচিকিৎসক খুঁজুন", "Find a Vet")}
                  disabled={controlsDisabled}
                  onPress={() =>
                    void workspace.act(() => workspace.openVetDirectory())
                  }
                />
              )}
            </View>
          )}

        {view.section === "prescriptions" &&
          view.profile &&
          !operations &&
          !inboxOnly &&
          !view.form && (
            <View style={styles.filterBox}>
              <TextInput
                style={styles.input}
                accessibilityLabel={t(locale, "প্রেসক্রিপশন খুঁজুন", "Search prescriptions")}
                placeholder={t(locale, "পশুর নাম বা ট্যাগ দিয়ে খুঁজুন…", "Search by animal name or tag…")}
                placeholderTextColor={colors.muted}
                value={searchQuery}
                onChangeText={setSearchQuery}
              />
            </View>
          )}

        {operations && view.privateCode && (
          <View
            style={styles.card}
            onLayout={(event) =>
              scroll.current?.scrollTo({
                y: event.nativeEvent.layout.y,
                animated: false,
              })
            }
          >
            <Text style={styles.text} accessibilityRole="header">
              {localizeText(view.privateCode.label, locale)}
            </Text>
            <Text style={styles.text}>
              {t(
                locale,
                `এই কোডটি একবার দেখানো হয়েছে এবং ২ মিনিট পর লুকানো হবে। মেয়াদ: ${view.privateCode.expiresAt}`,
                `This code is shown once and will be hidden in two minutes. Expires ${view.privateCode.expiresAt}.`,
              )}
            </Text>
            <Text style={styles.input} selectable>
              {view.privateCode.value}
            </Text>
            <UiButton
              variant="secondary"
              title={t(locale, "কোড লুকান", "Hide code")}
              onPress={() => workspace.hidePrivateCode()}
            />
          </View>
        )}
        {view.busy && (
          <Text accessibilityRole="alert" style={styles.alertBox}>
            {t(locale, "অপেক্ষা করুন…", "Please wait…")}
          </Text>
        )}
        {!operations && view.profile?.features?.push && (
          <Suspense fallback={null}>
            <PushRefresh workspace={workspace} userId={view.profile.userId} />
          </Suspense>
        )}
        {!view.paused &&
          view.profile?.features?.push &&
          view.form?.fields.some((f) => f.key === "pushEnabled") && (
            <Suspense fallback={null}>
              <PushDevice workspace={workspace} />
            </Suspense>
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
              submitLabel={t(locale, "সংরক্ষণ করুন", "Save")}
              checkStyle="switch"
              onSubmit={(values, formId) => void workspace.submit(values, formId)}
              onDismiss={() => workspace.dismiss()}
            />
          </View>
        )}
        {view.uploadFarmId && !view.form && (
          <Card style={{ gap: 12 }}>
            {view.farmPhoto ? (
              <Image
                accessibilityLabel={t(locale, "খামারের ছবি", "Farm photo")}
                source={{ uri: view.farmPhoto }}
                style={{
                  height: 210,
                  width: "100%",
                  borderRadius: radii.md,
                  backgroundColor: colors.background,
                }}
                resizeMode="cover"
              />
            ) : (
              <View
                style={{
                  paddingVertical: 20,
                  paddingHorizontal: 14,
                  borderRadius: radii.md,
                  borderWidth: 1,
                  borderStyle: "dashed",
                  borderColor: "#CCE0DB",
                  backgroundColor: colors.brandPale,
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <AppText variant="label" color={colors.brandDeep}>
                  {t(
                    locale,
                    "খামারের কোনো ছবি এখনো যোগ করা হয়নি",
                    "No farm photo added yet",
                  )}
                </AppText>
                <AppText
                  variant="caption"
                  color={colors.muted}
                  style={{ textAlign: "center" }}
                >
                  {t(
                    locale,
                    "গ্যালারি থেকে ছবি দিন অথবা ক্যামেরায় ছবি তুলুন (সর্বোচ্চ ৪ এমবি)।",
                    "Pick a photo from your gallery or take one with the camera (up to 4 MB).",
                  )}
                </AppText>
              </View>
            )}
            <View style={{ gap: 8 }}>
              <UiButton
                variant="primary"
                icon="add-circle-outline"
                title={
                  view.farmHasPhoto
                    ? t(locale, "গ্যালারি থেকে ছবি পরিবর্তন করুন", "Change photo from gallery")
                    : t(locale, "গ্যালারি থেকে খামারের ছবি দিন", "Upload farm photo")
                }
                disabled={view.busy || !!view.paused}
                onPress={() => selectFarmPhoto("library")}
              />
              <UiButton
                variant="secondary"
                icon="camera-outline"
                title={t(locale, "ক্যামেরায় খামারের ছবি তুলুন", "Take farm photo")}
                disabled={view.busy || !!view.paused}
                onPress={() => selectFarmPhoto("camera")}
              />
              {view.farmHasPhoto && (
                <UiButton
                  variant="secondary"
                  icon="close-outline"
                  title={t(locale, "খামারের ছবি সরান", "Remove farm photo")}
                  disabled={view.busy || !!view.paused}
                  onPress={() => {
                    const farmId = view.uploadFarmId;
                    if (farmId)
                      void workspace.act(() => workspace.deleteFarmPhoto(farmId));
                  }}
                />
              )}
            </View>
          </Card>
        )}
        {view.uploadAnimalId && !view.form && (
          <Card style={{ gap: 12 }}>
            {view.animalPhoto ? (
              <Image
                accessibilityLabel={t(locale, "পশুর ছবি", "Animal photo")}
                source={{ uri: view.animalPhoto }}
                style={{
                  height: 210,
                  width: "100%",
                  borderRadius: radii.md,
                  backgroundColor: colors.background,
                }}
                resizeMode="cover"
              />
            ) : (
              <View
                style={{
                  paddingVertical: 20,
                  paddingHorizontal: 14,
                  borderRadius: radii.md,
                  borderWidth: 1,
                  borderStyle: "dashed",
                  borderColor: "#CCE0DB",
                  backgroundColor: colors.brandPale,
                  alignItems: "center",
                  gap: 6,
                }}
              >
                <AppText variant="label" color={colors.brandDeep}>
                  {t(
                    locale,
                    "পশুর কোনো ছবি এখনো যোগ করা হয়নি",
                    "No animal photo added yet",
                  )}
                </AppText>
                <AppText
                  variant="caption"
                  color={colors.muted}
                  style={{ textAlign: "center" }}
                >
                  {t(
                    locale,
                    "গ্যালারি থেকে ছবি দিন অথবা ক্যামেরায় ছবি তুলুন (সর্বোচ্চ ৪ এমবি)।",
                    "Pick a photo from your gallery or take one with the camera (up to 4 MB).",
                  )}
                </AppText>
              </View>
            )}
            <View style={{ gap: 8 }}>
              {view.uploadOwner && (
                <>
                  <UiButton
                    variant="primary"
                    icon="add-circle-outline"
                    title={
                      view.animalHasPhoto
                        ? t(locale, "গ্যালারি থেকে পশুর ছবি পরিবর্তন করুন", "Change animal photo")
                        : t(locale, "পশুর ছবি আপলোড করুন", "Upload animal photo")
                    }
                    disabled={view.busy || !!view.paused}
                    onPress={() => selectAnimalPhoto("library")}
                  />
                  <UiButton
                    variant="secondary"
                    icon="camera-outline"
                    title={t(locale, "ক্যামেরায় পশুর ছবি তুলুন", "Take animal photo")}
                    disabled={view.busy || !!view.paused}
                    onPress={() => selectAnimalPhoto("camera")}
                  />
                </>
              )}
              <UiButton
                variant="secondary"
                icon="document-text-outline"
                title={t(locale, "চিকিৎসার প্রমাণ আপলোড করুন", "Upload clinical evidence")}
                disabled={view.busy || !!view.paused}
                onPress={() => selectUpload(true)}
              />
            </View>
          </Card>
        )}
        {view.image && (
          <Card>
            <Image
              accessibilityLabel="Authorized private animal image"
              source={{ uri: view.image }}
              style={{ height: 300, width: "100%", borderRadius: radii.md }}
              resizeMode="contain"
            />
            <UiButton
              variant="secondary"
              title={t(locale, "ছবি বন্ধ করুন", "Close image")}
              onPress={() => workspace.dismiss()}
            />
          </Card>
        )}
        {!view.form && (
          <>
            <WorkspaceActions actions={primaryActions} busy={controlsDisabled} locale={locale} />
            {(view.section || (operations && !view.privateCode)) &&
              !view.busy &&
              !view.notice &&
              !displayOtherCards.length && (
                <Card>
                  <Text style={styles.text}>
                    {q ||
                    speciesFilter !== "all" ||
                    statusFilter !== "all" ||
                    visitFilter !== "all" ||
                    adminFilter !== "all"
                      ? t(
                          locale,
                          "ফিল্টার অনুযায়ী কোনো তথ্য পাওয়া যায়নি।",
                          "No matching records found.",
                        )
                      : t(locale, "এই তালিকা খালি।", "No records to show.")}
                  </Text>
                </Card>
              )}
            <WorkspaceRecords
              cards={displayOtherCards}
              busy={controlsDisabled}
              locale={locale}
            />
            {secondaryActions.length > 0 && (
              <View style={styles.moreToolsBox}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: showMoreTools }}
                  style={styles.moreToolsToggle}
                  onPress={() => setShowMoreTools((open) => !open)}
                >
                  <AppText variant="label" color={colors.brandDeep}>
                    {t(
                      locale,
                      `আরও সেটিংস ও টুলস (${formatLocaleNumber(secondaryActions.length, locale)})`,
                      `More tools (${secondaryActions.length})`,
                    )}
                  </AppText>
                  <AppText variant="caption" color={colors.brand}>
                    {showMoreTools
                      ? t(locale, "লুকান", "Hide")
                      : t(locale, "দেখুন", "Show")}
                  </AppText>
                </Pressable>
                {showMoreTools && (
                  <WorkspaceActions
                    actions={secondaryActions}
                    busy={controlsDisabled}
                    locale={locale}
                  />
                )}
              </View>
            )}
          </>
        )}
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
              id={`mobile-toast-${view.notice}`}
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
      <WorkspaceBottomNav area={area} profile={view.profile} />
      <UrgentVisitModal
        visible={urgentModalOpen}
        locale={locale}
        hasAdvisory={!!activeProfile?.features?.vetAdvisory}
        voiceEnabled={!!activeProfile?.features?.voice}
        onClose={() => setUrgentModalOpen(false)}
        onBooked={() => void workspace.act(() => workspace.home("visits"))}
        onBrowseVets={() =>
          void workspace.act(() => workspace.openVetDirectory())
        }
        onOpenAdvisory={() =>
          void workspace.act(() => workspace.openVetAdvisories())
        }
      />
    </View>
  );
}
