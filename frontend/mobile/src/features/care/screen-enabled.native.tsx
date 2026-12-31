import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  AppState,
  Image,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from "react-native";
import { useFocusEffect } from "expo-router";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import {
  getFarmerPageVoiceGuide,
  type FarmerVoicePageKey,
} from "@palito/shared/bangla-voice";
import { localizeText } from "@palito/shared/i18n";
import {
  SYNC_PAUSED,
  careDisplayGroups,
  careSections,
  CareWorkspace,
  careInitialView,
  careMedicineFields,
  type CareForm,
  type CareView,
} from "@palito/shared/care";
import { AdminWorkspace } from "@palito/shared/admin-workspace";
import {
  classifyActionPresentation,
  formatDisplayBdt,
  isMinorCurrencyField,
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
import { useMobileSession } from "../mobile-session-provider";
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
const PushDevice = lazy(() => import("./push.native"));
const PushRefresh = lazy(() => import("./push.native").then((module) => ({ default: module.PushRefresh })));
const ConsultationVideo = lazy(() => import("./consultation-video.native"));
const DictationButton = lazy(() =>
  import("./voice.native").then((m) => ({ default: m.DictationButton })),
);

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
const secondaryCareToolPattern =
  /(Notification prefs|Notifications|Set area|Sensor alerts)/i;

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
  title: { fontSize: 20, fontWeight: "700", color: colors.brandDeep },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    padding: 12,
    borderRadius: radii.md,
    minHeight: 48,
    fontSize: 16,
    color: colors.text,
  },
  text: { fontSize: 15, color: colors.text },
  helper: { fontSize: 13, fontWeight: "600", color: colors.brandDark },
  mutedHint: { fontSize: 12, color: colors.muted },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 48,
  },
  switchLabel: { flex: 1, fontSize: 15, color: colors.text },
  chipGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    padding: 8,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  chip: {
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    justifyContent: "center",
  },
  chipSelected: {
    borderColor: colors.brand,
    backgroundColor: colors.brandPale,
  },
  chipText: { fontSize: 14, color: colors.text, fontWeight: "500" },
  chipTextSelected: { color: colors.brandDeep, fontWeight: "700" },
  subCard: {
    padding: 12,
    gap: 10,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "#D8E9DE",
    backgroundColor: colors.background,
  },
  subCardTitle: { fontSize: 13, fontWeight: "700", color: colors.brandDark },
  alertBox: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.brandPale,
    borderWidth: 1,
    borderColor: "#D8E9DE",
    color: colors.brandDeep,
    fontSize: 14,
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
});

function EntryForm({
  form,
  workspace,
  busy,
}: {
  form: CareForm;
  workspace: CareWorkspace;
  busy: boolean;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(form.fields.map((f) => [f.key, f.value])),
  );
  const [count, setCount] = useState(1);
  const medicineFields = form.medicines ? careMedicineFields(count) : [];

  const renderField = (field: CareForm["fields"][number]) => {
    const rawValue = values[field.key] ?? "";
    const bdtPreview =
      isMinorCurrencyField(field.key, field.label) && /^\d+$/.test(rawValue.trim())
        ? formatDisplayBdt(rawValue.trim(), { symbol: "৳", comma: true })
        : "";
    return (
      <View key={field.key} style={{ gap: 6 }}>
        {field.type !== "check" && <Text style={styles.text}>{field.label}</Text>}
        {!busy &&
          (workspace.view.profile?.memberships?.length ?? 0) === 0 &&
          workspace.view.profile?.features?.voice &&
          ["text", "multiline", "number"].includes(field.type ?? "text") && (
            <Suspense fallback={null}>
              <DictationButton
                label={field.label}
                numeric={field.type === "number"}
                onText={(value) =>
                  setValues((previous) => ({
                    ...previous,
                    [field.key]: value,
                  }))
                }
              />
            </Suspense>
          )}
        {field.type === "check" ? (
          <View style={styles.switchRow}>
            <Text style={styles.switchLabel}>{field.label}</Text>
            <Switch
              disabled={busy}
              accessibilityLabel={field.label}
              value={values[field.key] === "true"}
              onValueChange={(v) =>
                setValues({ ...values, [field.key]: String(v) })
              }
            />
          </View>
        ) : field.type === "select" ? (
          <View style={styles.chipGrid}>
            {field.options?.map((option) => {
              const selected = (values[field.key] ?? field.value) === option.value;
              return (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityLabel={`${field.label}: ${option.label}`}
                  accessibilityState={{ checked: selected, disabled: busy }}
                  disabled={busy}
                  onPress={() =>
                    setValues({ ...values, [field.key]: option.value })
                  }
                  style={[styles.chip, selected && styles.chipSelected]}
                >
                  <Text
                    style={[
                      styles.chipText,
                      selected && styles.chipTextSelected,
                    ]}
                  >
                    {selected ? "✓ " : ""}
                    {option.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : (
          <TextInput
            style={styles.input}
            accessibilityLabel={field.label}
            value={rawValue}
            onChangeText={(v) => setValues({ ...values, [field.key]: v })}
            editable={!busy}
            secureTextEntry={field.type === "secret"}
            multiline={field.type === "multiline"}
            keyboardType={field.type === "number" ? "decimal-pad" : "default"}
            autoCapitalize="none"
            maxLength={field.maxLength ?? 4000}
          />
        )}
        {!!bdtPreview && (
          <Text style={styles.helper}>= {bdtPreview} BDT (100 poisha = ৳1.00)</Text>
        )}
        {field.key === "followUpAt" && (
          <Text style={styles.mutedHint}>
            YYYY-MM-DD (09:00 Dhaka) or ISO UTC accepted.
          </Text>
        )}
      </View>
    );
  };

  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {form.title}
      </Text>
      {form.fields.map(renderField)}
      {form.medicines &&
        Array.from({ length: count }, (_, idx) => (
          <View key={idx} style={styles.subCard}>
            <Text style={styles.subCardTitle}>
              ওষুধ #{idx + 1} · Medicine #{idx + 1}
            </Text>
            {medicineFields.slice(idx * 4, idx * 4 + 4).map(renderField)}
          </View>
        ))}
      {form.medicines && (
        <>
          <UiButton
            variant="secondary"
            icon="add-circle-outline"
            title="Add medicine"
            disabled={busy || count >= 20}
            onPress={() => setCount(count + 1)}
          />
          {count > 1 && (
            <UiButton
              variant="ghost"
              title="Remove last medicine"
              disabled={busy}
              onPress={() => {
                setValues(
                  Object.fromEntries(
                    Object.entries(values).filter(
                      ([k]) => !k.startsWith(`medicine${count - 1}`),
                    ),
                  ),
                );
                setCount(count - 1);
              }}
            />
          )}
        </>
      )}
      <UiButton
        variant="primary"
        icon="checkmark-circle-outline"
        title="সংরক্ষণ · Save"
        disabled={busy}
        onPress={() => void workspace.submit(values, form.id)}
      />
      <UiButton
        variant="ghost"
        title="Close form"
        disabled={workspace.view.busy}
        onPress={() => workspace.dismiss()}
      />
    </View>
  );
}
export default function CareScreen({
  operations = false,
  inboxOnly = false,
}: {
  operations?: boolean;
  inboxOnly?: boolean;
}) {
  const session = useMobileSession();
  const [view, setView] = useState<CareView>(() => careInitialView(inboxOnly));
  const [showMoreTools, setShowMoreTools] = useState(false);
  const [urgentModalOpen, setUrgentModalOpen] = useState(false);
  const [dismissedNotice, setDismissedNotice] = useState("");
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
  useEffect(() => {
    if (view.profile && view.profile.userId !== session.profile?.userId) {
      void session.refreshProfile();
    }
  }, [view.profile, session]);
  useFocusEffect(
    useCallback(() => {
      let alive = true;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const active = () =>
        AppState.currentState !== "background" &&
        AppState.currentState !== "inactive";
      const load = () => {
        if (!active() || picking.current || workspace.view.videoCall) return;
        void resolveMobileBearer(false).then((cred) => {
          if (alive && cred && active() && !picking.current && !workspace.view.videoCall) {
            void workspace.act(() => workspace.home());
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
        else if (state === "background" || !workspace.view.videoCall) workspace.clear();
      });
      const schedule = () => {
        if (!alive) return;
        timer = setTimeout(() => {
          if (!alive) return;
          const run = active() && !picking.current
            ? Promise.resolve(workspace.sync())
            : Promise.resolve();
          void run.finally(schedule);
        }, workspace.syncIntervalMs());
      };
      schedule();
      return () => {
        alive = false;
        unsubscribeFb?.();
        unsubscribeToken();
        listener.remove();
        if (timer) clearTimeout(timer);
        workspace.clear();
      };
    }, [workspace]),
  );
  const call = view.videoCall;
  useEffect(() => {
    if (!view.privateCode) return;
    const timer = setTimeout(() => workspace.hidePrivateCode(), 120_000);
    return () => clearTimeout(timer);
  }, [view.privateCode, workspace]);
  const leaveVideo = useCallback((notice?: string) => {
    if (workspace.view.videoCall === call) workspace.leaveVideo(notice);
  }, [workspace, call]);
  useEffect(() => call ? workspace.watchVideoAccess(call) : undefined, [workspace, call]);
  async function image(evidence: boolean) {
    const id = view.uploadAnimalId,
      uid = view.profile?.userId ?? tryNativeFirebaseAuth()?.getAuth()?.currentUser?.uid;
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
      workspace.view.profile?.userId ?? tryNativeFirebaseAuth()?.getAuth()?.currentUser?.uid;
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
  function selectUpload(evidence: boolean) {
    void image(evidence).catch(() =>
      workspace.act(async () => {
        throw new Error("Choose a PNG or JPEG image up to 1 MiB.");
      }),
    );
  }
  const { urgentActions, otherActions, urgentCards, otherCards } = careDisplayGroups(view);
  const controlsDisabled = view.busy || !!view.paused || !!view.form;
  const isVet = !!view.profile?.memberships.some((m) => m.role === "VET");
  const isFarmerAccount =
    !!view.profile && view.profile.memberships.length === 0;
  const hasFarmerVoice =
    isFarmerAccount && !view.paused && !view.privateCode && !!view.profile?.features?.voice;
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
    ? { id: `mobile-guide-${voicePageKey}`, ...getFarmerPageVoiceGuide(voicePageKey) }
    : null;
  const area = operations ? "operations" : inboxOnly ? "inbox" : "care";
  const { tabActions, otherActions: remainingActions } = partitionWorkspaceActions(
    area,
    otherActions,
  );
  const primaryActions =
    area === "care" && view.section === "home"
      ? remainingActions.filter((a) => !secondaryCareToolPattern.test(a.label))
      : remainingActions;
  const secondaryActions =
    area === "care" && view.section === "home"
      ? remainingActions.filter((a) => secondaryCareToolPattern.test(a.label))
      : [];

  const healthCard = operations
    ? view.cards.find((card) => card.id === "health")
    : undefined;
  const adminKpis = healthCard
    ? healthCard.lines
        .map((line) => {
          const match = /^([A-Za-z_ ]+):\s*(\d+)$/.exec(line.trim());
          return match
            ? { label: match[1]!.trim(), value: Number(match[2]) }
            : null;
        })
        .filter((item): item is { label: string; value: number } => item !== null)
        .slice(0, 4)
    : [];
  const displayOtherCards =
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

  if (call) return (
    <Suspense fallback={<UiButton variant="secondary" title="Cancel video connection" onPress={() => leaveVideo()} />}>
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
          refresh={{
            label: operations
              ? "তথ্য আনুন · Refresh administration"
              : inboxOnly
                ? "তথ্য আনুন · Refresh inbox"
                : "তথ্য আনুন · Load / refresh care",
            run: () => void workspace.refresh(),
          }}
        />
        {view.paused && (
          <Text accessibilityRole="alert" style={styles.alertBox}>
            {SYNC_PAUSED}
          </Text>
        )}
        {!operations &&
          !inboxOnly &&
          !isVet &&
          view.profile?.features?.appointmentBooking &&
          !view.form && (
            <UiButton
              variant="danger"
              icon="warning-outline"
              title="দ্রুত জরুরি গাইড · Quick urgent sheet"
              disabled={controlsDisabled}
              onPress={() => setUrgentModalOpen(true)}
            />
          )}
        <WorkspaceActions actions={urgentActions} busy={controlsDisabled} />
        {view.profile && !operations && !inboxOnly && (
          <View accessibilityRole="tablist" style={styles.sections}>
            {careSections.map((section) => {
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
                  onPress={() =>
                    void workspace.act(() => workspace.home(section.id))
                  }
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
        )}
        {view.profile && tabActions.length > 0 && (
          <WorkspaceTabs
            label={operations ? "Administration sections" : "Inbox filters"}
            busy={controlsDisabled}
            items={tabActions.map((action) => ({
              key: action.label,
              label: action.label,
              icon: classifyActionPresentation(action).icon,
              active: isWorkspaceTabActive(
                operations ? "operations" : "inbox",
                view.title,
                action.label,
              ),
              onSelect: action.run,
            }))}
          />
        )}
        {urgentCards.length > 0 && (
          <WorkspaceRecords cards={urgentCards} busy={controlsDisabled} />
        )}
        {view.section === "home" && !operations && !view.form && view.overview && (
          <WorkspaceOverview metrics={view.overview} />
        )}
        {operations && adminKpis.length > 0 && !view.form && (
          <View style={styles.kpiStrip} accessibilityLabel="System health metrics">
            {adminKpis.map((item) => (
              <View key={item.label} style={styles.kpiTile}>
                <AppText variant="caption" color={colors.muted}>
                  {item.label}
                </AppText>
                <AppText variant="title" color={colors.brandDeep}>
                  {item.value}
                </AppText>
              </View>
            ))}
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
              {view.privateCode.label}
            </Text>
            <Text style={styles.text}>
              This code is shown once and will be hidden in two minutes. Expires{" "}
              {view.privateCode.expiresAt}.
            </Text>
            <Text style={styles.input} selectable>
              {view.privateCode.value}
            </Text>
            <UiButton
              variant="secondary"
              title="Hide code"
              onPress={() => workspace.hidePrivateCode()}
            />
          </View>
        )}
        {view.busy && (
          <Text accessibilityRole="alert" style={styles.alertBox}>
            অপেক্ষা করুন · Please wait…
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
            <EntryForm
              form={view.form}
              workspace={workspace}
              busy={view.busy || !!view.paused}
            />
          </View>
        )}
        {view.uploadAnimalId && !view.form && (
          <Card>
            {view.uploadOwner && (
              <UiButton
                variant="secondary"
                icon="add-circle-outline"
                title="পশুর ছবি · Upload animal photo"
                disabled={view.busy || !!view.paused}
                onPress={() => selectUpload(false)}
              />
            )}
            <UiButton
              variant="secondary"
              icon="document-text-outline"
              title="Upload clinical evidence"
              disabled={view.busy || !!view.paused}
              onPress={() => selectUpload(true)}
            />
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
              title="Close image"
              onPress={() => workspace.dismiss()}
            />
          </Card>
        )}
        {!view.form && (
          <>
            <WorkspaceActions actions={primaryActions} busy={controlsDisabled} />
            {view.section &&
              !view.busy &&
              !view.notice &&
              !view.cards.length && (
                <Card>
                  <Text style={styles.text}>
                    এই তালিকা খালি · No records to show.
                  </Text>
                </Card>
              )}
            <WorkspaceRecords
              cards={displayOtherCards}
              busy={controlsDisabled}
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
                    আরও সেটিংস ও টুলস · More tools ({secondaryActions.length})
                  </AppText>
                  <AppText variant="caption" color={colors.brand}>
                    {showMoreTools ? "লুকান · Hide" : "দেখুন · Show"}
                  </AppText>
                </Pressable>
                {showMoreTools && (
                  <WorkspaceActions
                    actions={secondaryActions}
                    busy={controlsDisabled}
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
          <Text accessibilityRole="alert" style={{ flex: 1, color: colors.surface, fontSize: 13, fontWeight: "600" }}>
            {view.notice}
          </Text>
          {hasFarmerVoice && (
            <NativeVoiceSpeakButton
              id={`mobile-toast-${view.notice}`}
              textBn={localizeText(view.notice, "bn")}
              textEn={localizeText(view.notice, "en")}
              locale={session.locale}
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
            <Text style={{ color: "#D8E9DE", fontWeight: "700", fontSize: 14 }}>✕</Text>
          </Pressable>
        </View>
      )}
      <WorkspaceBottomNav area={area} profile={view.profile} />
      <UrgentVisitModal
        visible={urgentModalOpen}
        locale={session.locale}
        onClose={() => setUrgentModalOpen(false)}
        onBooked={() => void workspace.refresh()}
        onBrowseVets={() => void workspace.act(() => workspace.home("visits"))}
      />
    </View>
  );
}
