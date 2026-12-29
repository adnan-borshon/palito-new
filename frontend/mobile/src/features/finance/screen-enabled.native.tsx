import { lazy, Suspense, useCallback, useRef, useState } from "react";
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
import { useFocusEffect } from "expo-router";
import { getAuth, onAuthStateChanged } from "@react-native-firebase/auth";
import { randomUUID } from "expo-crypto";
import {
  WORKSPACE_SYNC_MS,
  SYNC_PAUSED,
  CareFailure,
  type CareForm,
  type CareRequest,
  type CareTransport,
} from "@palito/shared/care";
import {
  FinanceWorkspace,
  financeInitialView,
  type FinanceView,
} from "@palito/shared/finance-workspace";

import { Button as UiButton, Card } from "@/components/ui";
import { WorkspaceActions, WorkspaceHeader, WorkspaceRecords } from "../workspace-layout.native";
import { colors, radii } from "@/theme";

const VoicePanel = lazy(() => import("../care/voice.native"));
const DictationButton = lazy(() =>
  import("../care/voice.native").then((m) => ({ default: m.DictationButton })),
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
  ) {
    throw new Error("Configure HTTPS API");
  }
  const user = getAuth().currentUser;
  if (!user) throw new CareFailure(401);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${await user.getIdToken()}`,
  };
  if (r.body !== undefined) headers["Content-Type"] = "application/json";
  if (r.key) headers["Idempotency-Key"] = r.key;
  if (r.version !== undefined) headers["If-Match"] = String(r.version);
  const response = await fetch(`${origin}/api/v1${path}`, {
    method: r.method ?? "GET",
    signal: r.signal,
    headers,
    body: r.body === undefined ? undefined : JSON.stringify(r.body),
  });
  if (getAuth().currentUser?.uid !== user.uid) throw new CareFailure(401);
  if (!response.ok) throw new CareFailure(response.status);
  return (r.binary ? await response.arrayBuffer() : await response.json()) as T;
};

const styles = StyleSheet.create({
  page: { padding: 20, gap: 16, backgroundColor: colors.background },
  card: {
    padding: 16,
    gap: 12,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  disclosure: {
    padding: 14,
    backgroundColor: colors.warningPale,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: "#FDE68A",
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
  statusBox: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    fontSize: 14,
    color: colors.text,
  },
});

function EntryForm({
  form,
  workspace,
  busy,
}: {
  form: CareForm;
  workspace: FinanceWorkspace;
  busy: boolean;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(form.fields.map((f) => [f.key, f.value])),
  );
  return (
    <View style={styles.card}>
      <Text accessibilityRole="header" style={styles.title}>
        {form.title}
      </Text>
      {form.fields.map((field) => (
        <View key={field.key} style={{ gap: 8 }}>
          {field.type !== "check" && <Text style={styles.text}>{field.label}</Text>}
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
            <Pressable
              accessibilityRole="checkbox"
              accessibilityLabel={field.label}
              accessibilityState={{ checked: values[field.key] === "true", disabled: busy }}
              disabled={busy}
              style={styles.input}
              onPress={() => setValues({ ...values, [field.key]: String(values[field.key] !== "true") })}
            >
              <Text style={styles.text}>{values[field.key] === "true" ? "☑ " : "☐ "}{field.label}</Text>
            </Pressable>
          ) : field.type === "select" ? (
            <View style={{ gap: 6 }}>
              {field.options?.filter(option => field.optional || option.value).map((option) => (
                <Pressable
                  key={option.value}
                  accessibilityRole="radio"
                  accessibilityState={{ checked: values[field.key] === option.value, disabled: busy }}
                  style={[styles.input, values[field.key] === option.value && { backgroundColor: "#d7f3e2" }]}
                  accessibilityLabel={`${field.label}: ${option.label}`}
                  disabled={busy}
                  onPress={() =>
                    setValues({ ...values, [field.key]: option.value })
                  }
                >
                  <Text style={styles.text}>{values[field.key] === option.value ? "✓ " : ""}{option.label}</Text>
                </Pressable>
              ))}
            </View>
          ) : (
            <TextInput
              style={styles.input}
              accessibilityLabel={field.label}
              value={values[field.key] ?? ""}
              onChangeText={(v) => setValues({ ...values, [field.key]: v })}
              editable={!busy}
              multiline={field.type === "multiline"}
              keyboardType={field.type === "number" ? "number-pad" : "default"}
              autoCapitalize="none"
              maxLength={4000}
            />
          )}
        </View>
      ))}
      <UiButton
        variant="primary"
        icon="checkmark-circle-outline"
        title="সংরক্ষণ · Submit"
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

export default function FinanceScreen() {
  const scroll = useRef<ScrollViewInstance>(null);
  const [view, setView] = useState<FinanceView>(financeInitialView);
  const [workspace] = useState(
    () => new FinanceWorkspace(transport, randomUUID, (v) => setView(v)),
  );
  useFocusEffect(
    useCallback(() => {
      const active = () =>
        AppState.currentState !== "background" &&
        AppState.currentState !== "inactive";
      const load = () => {
        if (active() && getAuth().currentUser)
          void workspace.act(() => workspace.open());
      };
      const unsubscribe = onAuthStateChanged(getAuth(), () => {
        workspace.clear();
        load();
      });
      const listener = AppState.addEventListener("change", (state) => {
        if (state === "active") load();
        else workspace.clear();
      });
      const interval = setInterval(() => {
        if (active()) void workspace.sync();
      }, WORKSPACE_SYNC_MS);
      return () => {
        unsubscribe();
        listener.remove();
        clearInterval(interval);
        workspace.clear();
      };
    }, [workspace]),
  );

  return (
    <ScrollView
      ref={scroll}
      contentContainerStyle={styles.page}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      <WorkspaceHeader area="finance" profile={view.profile} title={view.title} busy={view.busy || !!view.paused || !!view.form || !!view.evidence}
        refresh={{ label: "তথ্য আনুন · Refresh financial services", run: () => void workspace.refresh() }}
      />
      {view.disclosure ? (
        <View style={styles.disclosure}>
          <Text style={styles.text}>{view.disclosure}</Text>
        </View>
      ) : null}
      {view.paused && <Text accessibilityRole="alert" style={styles.text}>{SYNC_PAUSED}</Text>}
      {!view.paused && view.profile?.features?.voice && (
        <Suspense fallback={null}>
          <VoicePanel view={view} operations />
        </Suspense>
      )}
      <Text accessibilityRole="alert" style={styles.statusBox}>
        {view.busy ? "অপেক্ষা করুন · Please wait…" : view.notice}
      </Text>
      {view.evidence && (
        <View style={styles.card} onLayout={e => scroll.current?.scrollTo({ y: e.nativeEvent.layout.y, animated: false })}>
          <Text accessibilityRole="header" style={styles.title}>{view.evidence.title}</Text>
          <Image source={{ uri: view.evidence.image }} resizeMode="contain" style={{ height: 320, width: "100%", borderRadius: radii.md }}
            accessibilityLabel="Private claim evidence" />
          <UiButton variant="secondary" title="Close evidence" onPress={() => workspace.dismiss()} />
        </View>
      )}
      <WorkspaceActions actions={view.actions} busy={view.busy || !!view.paused || !!view.form || !!view.evidence} />
      {view.form && (
        <View key={view.form.id} onLayout={e => scroll.current?.scrollTo({ y: e.nativeEvent.layout.y, animated: false })}>
          <EntryForm form={view.form} workspace={workspace} busy={view.busy || !!view.paused} />
        </View>
      )}
      {view.profile && !view.busy && !view.cards.length && !view.form && (
        <Card>
          <Text style={styles.text}>কোনো রেকর্ড নেই · No records to show.</Text>
        </Card>
      )}
      <WorkspaceRecords cards={view.cards} busy={view.busy || !!view.paused || !!view.form || !!view.evidence} />
    </ScrollView>
  );
}
