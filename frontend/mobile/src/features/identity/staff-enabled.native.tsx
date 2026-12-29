import { useState } from "react";
import { useRouter } from "expo-router";
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { IdentityAction } from "./identity-action";
import { colors, radii, spacing } from "@/theme";

import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, reload, multiFactor, getMultiFactorResolver, PhoneAuthProvider,
  PhoneMultiFactorGenerator, signOut, getAuth,
} from "@react-native-firebase/auth";
import {
  StaffJourney, initialStaffView, staffFields, staffLayout, staffSteps, type StaffProvider,
} from "@palito/shared/staff-access";

const mark = require("@/assets/palito/images/palito-mark.png");

function staffProvider(opened: () => void): StaffProvider {
  const auth = getAuth;
  function current() {
    const user = auth().currentUser;
    if (!user) throw new Error("Sign in");
    return user;
  }
  const post = async (path: string, payload: object) => {
    await request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  };
  return {
    async login(email, password) {
      const client = auth();
      try {
        await signInWithEmailAndPassword(client, email, password);
        return null;
      } catch (error) {
        if ((error as { code?: string }).code !== "auth/multi-factor-auth-required") throw error;
        const resolver = getMultiFactorResolver(client, error as Parameters<typeof getMultiFactorResolver>[1]);
        const hint = resolver.hints.find(factor => factor.factorId === "phone");
        if (!hint) throw new Error("No SMS factor");
        const id = await new PhoneAuthProvider(client).verifyPhoneNumber({
          multiFactorHint: hint, session: resolver.session,
        });
        return async code => {
          const credential = PhoneAuthProvider.credential(id, code);
          await resolver.resolveSignIn(PhoneMultiFactorGenerator.assertion(credential));
        };
      }
    },
    async create(email, password) {
      const result = await createUserWithEmailAndPassword(auth(), email, password);
      await sendEmailVerification(result.user);
    },
    reset: email => sendPasswordResetEmail(auth(), email),
    async lost(email) {
      await post("/recovery-requests", { email });
    },
    async enroll(phoneNumber) {
      const user = current();
      await reload(user);
      if (!user.emailVerified) return null;
      const factor = multiFactor(user);
      const id = await new PhoneAuthProvider(auth()).verifyPhoneNumber({
        phoneNumber, session: await factor.getSession(),
      });
      return async code => {
        if (current().uid !== user.uid) throw new Error("Session changed");
        await factor.enroll(PhoneMultiFactorGenerator.assertion(PhoneAuthProvider.credential(id, code)), "Palito staff");
      };
    },
    async accept(invitation) {
      await post("/staff/invitations/accept", { ...invitation, idToken: await current().getIdToken(true) });
    },
    async open() {
      const profile = await request("/me");
      if (!profile.memberships?.length) return false;
      opened();
      return true;
    },
    async revoke() {
      await post("/sessions/revoke-all", { idToken: await current().getIdToken(true) });
    },
    clear: () => signOut(auth()),
  };
}

async function request(path: string, init: RequestInit = {}) {
  const origin = process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
  if (!origin || !origin.startsWith("https://") || new URL(origin).origin !== origin)
    throw new Error("Configure HTTPS API");
  const user = getAuth().currentUser;
  const response = await fetch(`${origin}/api/v1${path}`, {
    ...init,
    headers: { ...init.headers, ...(user ? { Authorization: `Bearer ${await user.getIdToken(true)}` } : {}) },
  });
  if (!response.ok || getAuth().currentUser?.uid !== user?.uid) throw new Error("Session or request failed");
  return response.json();
}

export default function StaffScreen() {
  const router = useRouter();
  const [view, setView] = useState(initialStaffView);
  const [journey] = useState(() => new StaffJourney(
    staffProvider(() => router.replace("/identity")), setView,
  ));
  const { step, busy, form, message } = view;
  const { fields, primary, choices, help } = staffLayout[step];
  if (process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED !== "true") return <Text>Native Firebase is not configured.</Text>;
  const stageIndex =
    step === "login" || step === "create" || step === "recover"
      ? 0
      : step === "enroll"
        ? 1
        : step === "code"
          ? 2
          : 3;
  return (
    <ScrollView key={step} contentContainerStyle={styles.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <View style={styles.heroCard}>
        <View style={styles.brandRow}>
          <View style={styles.markWrap}>
            <Image source={mark} style={styles.mark} resizeMode="contain" accessible={false} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroTitle}>পালিতো · Staff Portal</Text>
            <Text style={styles.heroSub}>Vet · Bank · Insurer · Administrator MFA</Text>
          </View>
        </View>
        <View style={styles.stepper}>
          {["1. Auth", "2. Email", "3. MFA", "4. Access"].map((label, idx) => (
            <View key={label} style={[styles.stepPill, idx === stageIndex && styles.stepPillActive]}>
              <Text style={[styles.stepText, idx === stageIndex && styles.stepTextActive]}>{label}</Text>
            </View>
          ))}
        </View>
      </View>

      <View style={styles.surfaceCard}>
      {step === "login" && <IdentityAction title="পালিতো · Back to account" disabled={busy}
        onPress={() => router.replace("/identity")} />}
      <Text accessibilityRole="header" style={styles.heading}>{staffSteps[step]}</Text>
      {step !== "login" && step !== "create" && step !== "recover" && <Text style={styles.emailLine}>{form.email}</Text>}
      <Text style={styles.copy}>{help}</Text>
      {(busy || !!message) && (
        <Text accessibilityRole="alert" style={styles.statusBox}>
          {busy ? "অপেক্ষা করুন · Please wait…" : message}
        </Text>
      )}
      {fields.map(key => (
        <View key={key} style={styles.group}>
          <Text style={styles.copy}>{staffFields[key]}</Text>
          <TextInput
            style={styles.input}
            accessibilityLabel={staffFields[key]}
            value={form[key]}
            editable={!busy}
            onChangeText={value => journey.input(key, value)}
            autoCapitalize={key === "displayName" ? "words" : "none"}
            autoCorrect={false}
            secureTextEntry={key === "password" || key === "invitationToken"}
            keyboardType={key === "email" ? "email-address" : key === "phone" ? "phone-pad" : key === "code" ? "number-pad" : "default"}
            maxLength={key === "displayName" ? 120 : key === "registrationNumber" ? 80 : key === "code" ? 6 : undefined}
          />
        </View>
      ))}
      <IdentityAction primary title={primary.label} disabled={busy} onPress={() => void journey.run(primary.action)} />
      {choices.map(choice => (
        <IdentityAction key={choice.label} title={choice.label} disabled={busy}
          onPress={() => "next" in choice ? journey.navigate(choice.next) : void journey.run(choice.action)} />
      ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 20, gap: 16, backgroundColor: colors.background, flexGrow: 1 },
  heroCard: { backgroundColor: colors.brandDeep, borderRadius: radii.lg, padding: spacing.lg, gap: spacing.md },
  brandRow: { flexDirection: "row", alignItems: "center", gap: spacing.md },
  markWrap: { width: 40, height: 40, borderRadius: radii.md, backgroundColor: colors.surface, padding: 5, alignItems: "center", justifyContent: "center" },
  mark: { width: 30, height: 30 },
  heroTitle: { fontSize: 20, fontWeight: "700", color: colors.surface },
  heroSub: { fontSize: 12, color: "#D8E9DE", marginTop: 2 },
  stepper: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  stepPill: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: radii.pill, backgroundColor: "rgba(255,255,255,0.14)" },
  stepPillActive: { backgroundColor: colors.surface },
  stepText: { fontSize: 12, fontWeight: "600", color: "#D8E9DE" },
  stepTextActive: { color: colors.brandDeep },
  surfaceCard: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.lg, gap: 14 },
  heading: { fontSize: 22, fontWeight: "700", color: colors.brandDeep },
  emailLine: { fontSize: 14, fontWeight: "600", color: colors.brandDark },
  copy: { fontSize: 15, color: colors.text },
  statusBox: { fontSize: 14, color: colors.brandDeep, backgroundColor: colors.brandPale, borderRadius: radii.md, padding: 10 },
  input: { backgroundColor: colors.background, minHeight: 48, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md, padding: 12, color: colors.text, fontSize: 16 },
  group: { gap: 6 },
});
