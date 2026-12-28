import { useState } from "react";
import { useRouter } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { colors } from "@/theme";

import {
  createUserWithEmailAndPassword, signInWithEmailAndPassword, sendEmailVerification,
  sendPasswordResetEmail, reload, multiFactor, getMultiFactorResolver, PhoneAuthProvider,
  PhoneMultiFactorGenerator, signOut, getAuth,
} from "@react-native-firebase/auth";
import {
  StaffJourney, initialStaffView, staffFields, staffLayout, staffSteps, type StaffProvider,
} from "@palito/shared/staff-access";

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
  return (
    <ScrollView key={step} contentContainerStyle={styles.page} keyboardShouldPersistTaps="handled">
      <Text accessibilityRole="header" style={styles.heading}>{staffSteps[step]}</Text>
      {step !== "login" && step !== "create" && step !== "recover" && <Text style={styles.copy}>{form.email}</Text>}
      <Text style={styles.copy}>{help}</Text>
      <Text accessibilityRole="alert" style={styles.copy}>{busy ? "অপেক্ষা করুন · Please wait…" : message}</Text>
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
      <Pressable accessibilityRole="button" disabled={busy} style={[styles.button, styles.primary, busy && styles.disabled]}
        onPress={() => void journey.run(primary.action)}>
        <Text style={styles.primaryText}>{primary.label}</Text>
      </Pressable>
      {choices.map(choice => (
        <Pressable accessibilityRole="button" key={choice.label} disabled={busy}
          style={[styles.button, busy && styles.disabled]}
          onPress={() => "next" in choice ? journey.navigate(choice.next) : void journey.run(choice.action)}>
          <Text style={styles.secondaryText}>{choice.label}</Text>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  page: { padding: 24, gap: 16, backgroundColor: colors.background, flexGrow: 1 },
  heading: { fontSize: 24, fontWeight: "700", color: colors.brandDark },
  copy: { fontSize: 16, color: "#182e21" },
  input: { backgroundColor: "#fff", minHeight: 48, borderColor: "#557567", borderWidth: 1, borderRadius: 10, padding: 12, color: "#182e21", fontSize: 16 },
  group: { gap: 6 },
  button: { minHeight: 48, justifyContent: "center", padding: 12, borderRadius: 10, borderColor: colors.brandDark, borderWidth: 1 },
  primary: { backgroundColor: colors.brandDark },
  primaryText: { color: "#fff", textAlign: "center", fontWeight: "600", fontSize: 16 },
  secondaryText: { color: colors.brandDark, textAlign: "center", fontWeight: "600", fontSize: 16 },
  disabled: { opacity: 0.55 },
});
