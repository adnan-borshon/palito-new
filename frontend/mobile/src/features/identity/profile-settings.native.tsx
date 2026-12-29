import { useCallback, useState } from "react";
import { useFocusEffect } from "expo-router";
import { randomUUID } from "expo-crypto";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { initialProfileView, ProfileEditor, profileLabels as labels, type Profile, type ProfileApi } from "@palito/shared/profile";
import { colors } from "@/theme";
import { IdentityAction } from "./identity-action";

export function ProfileSettings({ profile, api, update, busy }: {
  profile: Profile;
  api: ProfileApi;
  update: (value: Profile | null) => void;
  busy: boolean;
}) {
  const [view, setView] = useState(initialProfileView);
  const [editor] = useState(() => new ProfileEditor(profile, api, randomUUID, update, setView));
  useFocusEffect(useCallback(() => {
    if (busy) return;
    const stop = editor.watch();
    if (editor.view.paused) void editor.refresh();
    return () => {
      stop();
      editor.disconnect();
    };
  }, [busy, editor]));
  const disabled = busy || view.paused || view.saving || view.conflict;
  return <View style={styles.group}>
    {view.paused && <Text accessibilityRole="alert" style={styles.copy}>{labels.paused}</Text>}
    {view.notice ? <Text accessibilityRole="alert" style={styles.copy}>{view.notice}</Text> : null}
    {view.draft ? <>
      <Text accessibilityRole="header" style={styles.heading}>{labels.edit}</Text>
      {profile.capabilities.includes("profile:rename") ? <>
        <Text style={styles.copy}>{labels.name}</Text>
        <TextInput style={styles.input} accessibilityLabel={labels.name} editable={!disabled}
          maxLength={120} value={view.draft.displayName} onChangeText={displayName => editor.change({ displayName })} />
      </> : <Text style={styles.copy}>{labels.managed}</Text>}
      <Text style={styles.copy}>{labels.language}</Text>
      <IdentityAction title="বাংলা" selected={view.draft.locale === "bn"} disabled={disabled} onPress={() => editor.change({ locale: "bn" })} />
      <IdentityAction title="English" selected={view.draft.locale === "en"} disabled={disabled} onPress={() => editor.change({ locale: "en" })} />
      {view.conflict ? <>
        <Text accessibilityRole="alert" style={styles.copy}>{labels.conflict}</Text>
        <IdentityAction title={labels.reset} disabled={busy || view.paused} onPress={() => void editor.reload()} />
      </> : <IdentityAction primary title={view.saving ? "Saving…" : labels.save} disabled={disabled} onPress={() => void editor.save()} />}
      <IdentityAction title={labels.cancel} disabled={busy || view.saving} onPress={() => editor.cancel()} />
    </> : <IdentityAction title={labels.edit} disabled={busy || view.paused || view.saving} onPress={() => editor.edit()} />}
  </View>;
}

const styles = StyleSheet.create({
  group: {
    gap: 12,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  heading: { fontSize: 18, fontWeight: "700", color: colors.brandDeep },
  copy: { fontSize: 15, color: colors.text },
  input: {
    minHeight: 48,
    padding: 12,
    fontSize: 16,
    borderRadius: 10,
    borderColor: colors.border,
    borderWidth: 1,
    color: colors.text,
    backgroundColor: colors.surface,
  },
});
