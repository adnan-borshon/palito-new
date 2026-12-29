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
import { getAuth, onAuthStateChanged } from "@react-native-firebase/auth";
import * as ImagePicker from "expo-image-picker";
import { File } from "expo-file-system";
import { randomUUID } from "expo-crypto";
import {
  WORKSPACE_SYNC_MS,
  SYNC_PAUSED,
  CareFailure,
  careDisplayGroups,
  careSections,
  CareWorkspace,
  careInitialView,
  careMedicineFields,
  type CareForm,
  type CareRequest,
  type CareTransport,
  type CareView,
} from "@palito/shared/care";
import { AdminWorkspace } from "@palito/shared/admin-workspace";
import { Button as UiButton, Card } from "@/components/ui";
import { colors, radii, spacing } from "@/theme";
import { WorkspaceActions, WorkspaceHeader, WorkspaceOverview, WorkspaceRecords } from "../workspace-layout.native";
const PushDevice = lazy(() => import("./push.native"));
const PushRefresh = lazy(() => import("./push.native").then((module) => ({ default: module.PushRefresh })));
const ConsultationVideo = lazy(() => import("./consultation-video.native"));
const VoicePanel = lazy(() => import("./voice.native"));
const DictationButton = lazy(() =>
  import("./voice.native").then((m) => ({ default: m.DictationButton })),
);
const transport: CareTransport = async <T,>(
  path: string,
  r: CareRequest = {},
) => {
  const origin = process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
  if (
    !origin ||
    !origin.startsWith("https://") ||
    new URL(origin).origin !== origin
  )
    throw new Error("Configure HTTPS API");
  const user = getAuth().currentUser;
  if (!user) throw new CareFailure(401);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${await user.getIdToken()}`,
  };
  if (r.body !== undefined) headers["Content-Type"] = "application/json";
  if (r.contentType) headers["Content-Type"] = r.contentType;
  if (r.key) headers["Idempotency-Key"] = r.key;
  if (r.version !== undefined) headers["If-Match"] = String(r.version);
  const response = await fetch(`${origin}/api/v1${path}`, {
    method: r.method ?? "GET",
    signal: r.signal,
    headers,
    body: r.raw ?? (r.body === undefined ? undefined : JSON.stringify(r.body)),
  });
  if (getAuth().currentUser?.uid !== user.uid) throw new CareFailure(401);
  if (!response.ok) throw new CareFailure(response.status);
  return (r.binary ? await response.arrayBuffer() : await response.json()) as T;
};
const styles = StyleSheet.create({
  page: { padding: 20, gap: 16, backgroundColor: colors.background },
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
  alertBox: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.brandPale,
    borderWidth: 1,
    borderColor: "#D8E9DE",
    color: colors.brandDeep,
    fontSize: 14,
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
  const fields = [
    ...form.fields,
    ...(form.medicines ? careMedicineFields(count) : []),
  ];
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {form.title}
      </Text>
      {fields.map((field) => (
        <View key={field.key} style={{ gap: 8 }}>
          <Text style={styles.text}>{field.label}</Text>
          {!busy && workspace.view.profile?.features?.voice &&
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
            <Switch
              disabled={busy}
              accessibilityLabel={field.label}
              value={values[field.key] === "true"}
              onValueChange={(v) =>
                setValues({ ...values, [field.key]: String(v) })
              }
            />
          ) : field.type === "select" ? (
            <View style={{ gap: 6 }}>
              {field.options?.map((option) => (
                <UiButton
                  key={option.value}
                  variant={
                    (values[field.key] ?? field.value) === option.value
                      ? "primary"
                      : "secondary"
                  }
                  title={`${(values[field.key] ?? field.value) === option.value ? "✓ " : ""}${option.label}`}
                  accessibilityLabel={`${field.label}: ${option.label}`}
                  disabled={busy}
                  onPress={() =>
                    setValues({ ...values, [field.key]: option.value })
                  }
                />
              ))}
            </View>
          ) : (
            <TextInput
              style={styles.input}
              accessibilityLabel={field.label}
              value={values[field.key] ?? ""}
              onChangeText={(v) => setValues({ ...values, [field.key]: v })}
              editable={!busy}
              secureTextEntry={field.type === "secret"}
              multiline={field.type === "multiline"}
              keyboardType={field.type === "number" ? "decimal-pad" : "default"}
              autoCapitalize="none"
              maxLength={field.maxLength ?? 4000}
            />
          )}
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
  const [view, setView] = useState<CareView>(() => careInitialView(inboxOnly));
  const scroll = useRef<ScrollViewInstance>(null);
  const [workspace] = useState(
    () =>
      new (operations ? AdminWorkspace : CareWorkspace)(
        transport,
        randomUUID,
        (v) => setView(v),
        inboxOnly,
      ),
  );
  const picking = useRef(false);
  useFocusEffect(
    useCallback(() => {
      const active = () =>
        AppState.currentState !== "background" &&
        AppState.currentState !== "inactive";
      const load = () => {
        if (active() && !picking.current && !workspace.view.videoCall && getAuth().currentUser)
          void workspace.act(() => workspace.home());
      };
      const unsubscribe = onAuthStateChanged(getAuth(), () => {
        workspace.clear();
        load();
      });
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") load();
        else if (state === "background" || !workspace.view.videoCall) workspace.clear();
      });
      const interval = setInterval(() => {
        if (active() && !picking.current) void workspace.sync();
      }, WORKSPACE_SYNC_MS);
      return () => {
        unsubscribe();
        listener.remove();
        clearInterval(interval);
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
      uid = getAuth().currentUser?.uid;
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
    if (selected.canceled) {
      if (getAuth().currentUser?.uid === uid)
        await workspace.act(() => workspace.passport(id));
      return;
    }
    const asset = selected.assets[0];
    if (!asset || getAuth().currentUser?.uid !== uid) return;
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
  if (call) return (
    <Suspense fallback={<UiButton variant="secondary" title="Cancel video connection" onPress={() => leaveVideo()} />}>
      <ConsultationVideo call={call} leave={leaveVideo} />
    </Suspense>
  );
  return (
    <ScrollView
      ref={scroll}
      contentContainerStyle={styles.page}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      <WorkspaceHeader area={operations ? "operations" : inboxOnly ? "inbox" : "care"} profile={view.profile} title={view.title} busy={controlsDisabled}
        refresh={{
          label: operations ? "তথ্য আনুন · Refresh administration" :
            inboxOnly ? "তথ্য আনুন · Refresh inbox" : "তথ্য আনুন · Load / refresh care",
          run: () => void workspace.refresh(),
        }}
      />
      {view.paused && <Text accessibilityRole="alert" style={styles.text}>{SYNC_PAUSED}</Text>}
      <WorkspaceActions actions={urgentActions} busy={controlsDisabled} />
      {view.profile && !operations && !inboxOnly && (
        <View accessibilityRole="tablist" style={styles.sections}>
          {careSections.map((section) => {
            const selected = view.section === section.id;
            return (
              <Pressable
                key={section.id}
                accessibilityRole="tab"
                accessibilityState={{ selected, disabled: view.busy || !!view.paused || !!view.form }}
                disabled={controlsDisabled}
                style={[styles.section, selected && styles.selected]}
                onPress={() =>
                  void workspace.act(() => workspace.home(section.id))
                }
              >
                <Text
                  style={{
                    color: selected ? colors.surface : colors.brandDark,
                  }}
                >
                  {section.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      {urgentCards.length > 0 && <WorkspaceRecords cards={urgentCards} busy={controlsDisabled} />}
      {view.section === "home" && !operations && !view.form && view.overview && (
        <WorkspaceOverview metrics={view.overview} />
      )}
      {operations && view.privateCode && (
        <View style={styles.card} onLayout={event => scroll.current?.scrollTo({ y: event.nativeEvent.layout.y, animated: false })}>
          <Text style={styles.text} accessibilityRole="header">{view.privateCode.label}</Text>
          <Text style={styles.text}>This code is shown once and will be hidden in two minutes. Expires {view.privateCode.expiresAt}.</Text>
          <Text style={styles.input} selectable>{view.privateCode.value}</Text>
          <UiButton variant="secondary" title="Hide code" onPress={() => workspace.hidePrivateCode()} />
        </View>
      )}
      {!view.paused && !view.privateCode && view.profile?.features?.voice && (
        <Suspense fallback={null}>
          <VoicePanel
            view={view}
            workspace={workspace}
            operations={operations || inboxOnly}
          />
        </Suspense>
      )}
      {(view.busy || view.notice) && (
        <Text accessibilityRole="alert" style={styles.alertBox}>
          {view.busy ? "অপেক্ষা করুন · Please wait…" : view.notice}
        </Text>
      )}
      {view.section && !view.busy && !view.notice && !view.cards.length && (
        <Card>
          <Text style={styles.text}>এই তালিকা খালি · No records to show.</Text>
        </Card>
      )}
      <WorkspaceActions actions={otherActions} busy={controlsDisabled} />
      {!operations && view.profile?.features?.push && (
        <Suspense fallback={null}><PushRefresh workspace={workspace} userId={view.profile.userId} /></Suspense>
      )}
      {!view.paused && view.profile?.features?.push &&
        view.form?.fields.some((f) => f.key === "pushEnabled") && (
          <Suspense fallback={null}>
            <PushDevice workspace={workspace} />
          </Suspense>
        )}
      {view.form && (
        <View key={view.form.id} onLayout={e => scroll.current?.scrollTo({ y: e.nativeEvent.layout.y, animated: false })}>
          <EntryForm form={view.form} workspace={workspace} busy={view.busy || !!view.paused} />
        </View>
      )}
      {view.uploadAnimalId && !view.form && (
        <Card>
          {view.uploadOwner && (
            <UiButton variant="secondary" icon="add-circle-outline" title="পশুর ছবি · Upload animal photo" disabled={view.busy || !!view.paused} onPress={() => selectUpload(false)} />
          )}
          <UiButton variant="secondary" icon="document-text-outline" title="Upload clinical evidence" disabled={view.busy || !!view.paused} onPress={() => selectUpload(true)} />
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
          <UiButton variant="secondary" title="Close image" onPress={() => workspace.dismiss()} />
        </Card>
      )}
      <WorkspaceRecords cards={otherCards} busy={controlsDisabled} />
    </ScrollView>
  );
}
