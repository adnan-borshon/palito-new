import { useState } from "react";
import { Link } from "expo-router";
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { IdentityAction } from "./identity-action";
import { getAuth, verifyPhoneNumber, PhoneAuthProvider, updatePhoneNumber, signOut } from "@react-native-firebase/auth";
import { AccountJourney, accountControls, accountLabels, accountView, type AccountProvider } from "@palito/shared/account-security";
import { colors, radii, spacing } from "@/theme";

const mark = require("@/assets/palito/images/palito-mark.png");

function accountProvider(): AccountProvider {
  const uid = getAuth().currentUser?.uid;
  function current() {
    const user = getAuth().currentUser;
    if (!user || user.uid !== uid) throw new Error("Sign in");
    return user;
  }
  async function post(path: string, body: object = {}, proof = true) {
    const origin = process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
    if (!origin || !origin.startsWith("https://") || new URL(origin).origin !== origin) throw new Error("Configure HTTPS API");
    const idToken = await current().getIdToken(true);
    const response = await fetch(`${origin}/api/v1${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${idToken}` },
      body: JSON.stringify(proof ? { ...body, idToken } : body),
    });
    if (!response.ok) throw Object.assign(new Error("Request failed"), { status: response.status });
    current();
  }
  return {
    check: newPhone => post("/me/contact-check", { newPhone }),
    async begin(phone) {
      current();
      const snapshot = await verifyPhoneNumber(getAuth(), phone);
      current();
      return async code => {
        await updatePhoneNumber(current(), PhoneAuthProvider.credential(snapshot.verificationId, code));
      };
    },
    sync: () => post("/me/verified-contact"),
    revoke: () => post("/sessions/revoke-all"),
    recover: () => post("/me/recovery-requests", { kind: "PHONE_CHANGE" }, false),
    async clear() {
      if (getAuth().currentUser?.uid === uid) await signOut(getAuth());
    },
  };
}

export default function AccountSecurity() {
  const [view, setView] = useState(accountView);
  const [journey] = useState(() => new AccountJourney(accountProvider(), setView));
  const { step, busy } = view;
  const { field, otp, prompt, submit } = accountControls(view);
  return (
    <ScrollView key={step} contentContainerStyle={styles.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <View style={styles.heroCard}>
        <View style={styles.brandRow}>
          <View style={styles.markWrap}>
            <Image source={mark} style={styles.mark} resizeMode="contain" accessible={false} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>অ্যাকাউন্ট নিরাপত্তা · Account Security</Text>
            <Text style={styles.heroSub}>Phone updates &amp; device session controls</Text>
          </View>
        </View>
      </View>

      <View style={styles.surfaceCard}>
      {step === "home" && !busy && <Link href="/identity" replace style={styles.link}>পালিতো · Back to account</Link>}
      <Text accessibilityRole="header" style={styles.title}>{accountLabels[step]}</Text>
      {step === "home" && <>
        <Text style={styles.copy}>Sign in recently to change your phone. Staff must use password and MFA for sensitive actions.</Text>
        <IdentityAction title="Change phone number" disabled={busy} onPress={() => journey.choose("phone")} />
        <IdentityAction title="Sign out all devices" disabled={busy} onPress={() => journey.choose("revoke")} />
        <IdentityAction title="Request assisted recovery" disabled={busy} onPress={() => journey.choose("recover")} />
      </>}
      {prompt ? <Text style={styles.copy}>{prompt}</Text> : null}
      {(busy || !!view.message) && (
        <Text accessibilityRole="alert" style={styles.statusBox}>
          {busy ? "অপেক্ষা করুন · Please wait…" : view.message}
        </Text>
      )}
      {field && <>
        <Text style={styles.copy}>{field}</Text>
        <TextInput key={step} style={styles.input} editable={!busy} accessibilityLabel={field}
          value={view.input} onChangeText={value => journey.input(value)}
          keyboardType={otp ? "number-pad" : "phone-pad"} maxLength={otp ? 6 : 24} />
      </>}
      {submit && <IdentityAction primary title={submit} disabled={busy} onPress={() => void journey.submit()} />}
      {!["home", "done", "sync"].includes(step) &&
        <IdentityAction title="Cancel" disabled={busy} onPress={() => void journey.cancel()} />}
      {step === "done" && <Link replace href="/identity" style={styles.link}>Back to sign-in</Link>}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { flexGrow: 1, padding: 20, gap: 16, backgroundColor: colors.background },
  heroCard: { backgroundColor: colors.brandDeep, borderRadius: radii.lg, padding: spacing.lg },
  brandRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  markWrap: { width: 40, height: 40, borderRadius: radii.md, backgroundColor: colors.surface, padding: 5, alignItems: "center", justifyContent: "center" },
  mark: { width: 30, height: 30 },
  heroTitle: { fontSize: 19, fontWeight: "700", color: colors.surface },
  heroSub: { fontSize: 12, color: "#D8E9DE", marginTop: 2 },
  surfaceCard: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, gap: 14 },
  title: { fontSize: 22, fontWeight: "700", color: colors.brandDeep },
  copy: { fontSize: 15, color: colors.text },
  statusBox: { fontSize: 14, color: colors.brandDeep, backgroundColor: colors.brandPale, borderRadius: radii.md, padding: 10 },
  input: { minHeight: 48, padding: 12, fontSize: 16, color: colors.text, backgroundColor: colors.background, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md },
  link: { minHeight: 48, padding: 12, borderRadius: radii.md, backgroundColor: colors.brandPale, fontSize: 15, fontWeight: "600", color: colors.brandDeep },
});
