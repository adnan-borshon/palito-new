import { useEffect, useState } from "react";
import { useRouter } from "expo-router";
import { Image, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { asciiDigits } from "@palito/shared/farmer-auth";
import {
  StaffJourney, initialStaffView, staffFields, staffLayout, staffSteps, type StaffProvider,
} from "@palito/shared/staff-access";
import { resolveDefaultWorkspaceHref } from "@palito/shared/workspace-navigation";
import type { Profile } from "@palito/shared/profile";
import {
  firebaseRestEmailPasswordSignIn,
  firebaseRestEmailPasswordSignUp,
  isMobileAuthEnabled,
  isNativeFirebaseEnabled,
  mobileAuthedRequest,
  mobilePublicRequest,
  resolveMobileApiOrigin,
  saveMobileSessionToken,
} from "@/lib/mobile-session";
import { useMobileSession } from "@/features/mobile-session-provider";
import { IdentityAction } from "./identity-action";
import { colors, radii, spacing } from "@/theme";

const mark = require("@/assets/palito/images/palito-mark.png");

interface NativeFirebaseStaffAuth {
  getAuth: () => { currentUser: { uid: string; emailVerified?: boolean; getIdToken: (force?: boolean) => Promise<string> } | null };
  createUserWithEmailAndPassword: (auth: unknown, email: string, password: string) => Promise<{ user: unknown }>;
  signInWithEmailAndPassword: (auth: unknown, email: string, password: string) => Promise<unknown>;
  sendEmailVerification: (user: unknown) => Promise<void>;
  sendPasswordResetEmail: (auth: unknown, email: string) => Promise<void>;
  reload: (user: unknown) => Promise<void>;
  multiFactor: (user: unknown) => {
    getSession: () => Promise<unknown>;
    enroll: (assertion: unknown, name: string) => Promise<void>;
  };
  getMultiFactorResolver: (auth: unknown, error: unknown) => {
    hints: { factorId: string }[];
    session: unknown;
    resolveSignIn: (assertion: unknown) => Promise<void>;
  };
  PhoneAuthProvider: {
    new (auth: unknown): { verifyPhoneNumber: (opts: unknown) => Promise<string> };
    credential: (id: string, code: string) => unknown;
  };
  PhoneMultiFactorGenerator: { assertion: (cred: unknown) => unknown };
  signOut: (auth: unknown) => Promise<void>;
}

function getNativeStaffFirebase(): NativeFirebaseStaffAuth | null {
  if (!isNativeFirebaseEnabled()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require("@react-native-firebase/auth") as NativeFirebaseStaffAuth;
  } catch {
    return null;
  }
}

function staffProvider(opened: () => void): StaffProvider {
  const fb = () => {
    const mod = getNativeStaffFirebase();
    if (!mod) throw new Error("Native Firebase is unavailable in Expo Go. Use Free Email / Authenticator MFA.");
    return mod;
  };
  function current() {
    const user = fb().getAuth().currentUser;
    if (!user) throw new Error("Sign in");
    return user;
  }
  const post = async (path: string, payload: object) => {
    await request(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  };
  return {
    async login(email, password) {
      const mod = fb();
      const client = mod.getAuth();
      try {
        await mod.signInWithEmailAndPassword(client, email, password);
        return null;
      } catch (error) {
        if ((error as { code?: string }).code !== "auth/multi-factor-auth-required") throw error;
        const resolver = mod.getMultiFactorResolver(client, error);
        const hint = resolver.hints.find(factor => factor.factorId === "phone");
        if (!hint) throw new Error("No SMS factor");
        const id = await new mod.PhoneAuthProvider(client).verifyPhoneNumber({
          multiFactorHint: hint, session: resolver.session,
        });
        return async code => {
          const credential = mod.PhoneAuthProvider.credential(id, code);
          await resolver.resolveSignIn(mod.PhoneMultiFactorGenerator.assertion(credential));
        };
      }
    },
    async create(email, password) {
      const mod = fb();
      const result = await mod.createUserWithEmailAndPassword(mod.getAuth(), email, password);
      await mod.sendEmailVerification(result.user);
    },
    reset: email => fb().sendPasswordResetEmail(fb().getAuth(), email),
    async lost(email) {
      await post("/recovery-requests", { email });
    },
    async enroll(phoneNumber) {
      const mod = fb();
      const user = current();
      await mod.reload(user);
      if (!user.emailVerified) return null;
      const factor = mod.multiFactor(user);
      const id = await new mod.PhoneAuthProvider(mod.getAuth()).verifyPhoneNumber({
        phoneNumber, session: await factor.getSession(),
      });
      return async code => {
        if (current().uid !== user.uid) throw new Error("Session changed");
        await factor.enroll(mod.PhoneMultiFactorGenerator.assertion(mod.PhoneAuthProvider.credential(id, code)), "Palito staff");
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
    clear: () => fb().signOut(fb().getAuth()),
  };
}

async function request(path: string, init: RequestInit = {}) {
  const origin = resolveMobileApiOrigin();
  const mod = getNativeStaffFirebase();
  const user = mod?.getAuth()?.currentUser;
  const response = await fetch(`${origin}/api/v1${path}`, {
    ...init,
    headers: { ...init.headers, ...(user ? { Authorization: `Bearer ${await user.getIdToken(true)}` } : {}) },
  });
  if (!response.ok || mod?.getAuth()?.currentUser?.uid !== user?.uid) throw new Error("Session or request failed");
  return response.json();
}

export default function StaffScreen() {
  const router = useRouter();
  const session = useMobileSession();
  const nativeFirebase = isNativeFirebaseEnabled();
  const enabled = isMobileAuthEnabled();

  const [mfaMode, setMfaMode] = useState<"sms" | "free">(
    nativeFirebase ? "sms" : "free",
  );
  const [freeMfaEnabled, setFreeMfaEnabled] = useState(!nativeFirebase);
  const [freeEmailAvailable, setFreeEmailAvailable] = useState(true);
  const [freeEmail, setFreeEmail] = useState("");
  const [freePassword, setFreePassword] = useState("");
  const [freeIdToken, setFreeIdToken] = useState("");
  const [freeMethod, setFreeMethod] = useState<"email" | "totp">("email");
  const [freeChallengeId, setFreeChallengeId] = useState("");
  const [freeTotpSetup, setFreeTotpSetup] = useState<{
    enrolled: boolean;
    secret?: string;
    otpauthUri?: string;
  } | null>(null);
  const [freeCode, setFreeCode] = useState("");
  const [freeSubFlow, setFreeSubFlow] = useState<"signin" | "invite" | "recover">("signin");
  const [inviteToken, setInviteToken] = useState("");
  const [inviteName, setInviteName] = useState("");
  const [inviteRegNo, setInviteRegNo] = useState("");
  const [recoverEmail, setRecoverEmail] = useState("");
  const [freeBusy, setFreeBusy] = useState(false);
  const [freeMessage, setFreeMessage] = useState("");

  const [view, setView] = useState(initialStaffView);
  const [journey] = useState(() => new StaffJourney(
    staffProvider(() => router.replace("/identity")), setView,
  ));

  useEffect(() => {
    if (!enabled || !nativeFirebase) return;
    let active = true;
    void mobilePublicRequest<{ staffFreeMfa?: boolean; staffEmailMfa?: boolean }>("/auth/methods")
      .then((data) => {
        if (!active) return;
        if (data.staffFreeMfa === true) setFreeMfaEnabled(true);
        if (data.staffEmailMfa === false) {
          setFreeEmailAvailable(false);
          setFreeMethod("totp");
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled, nativeFirebase]);

  async function freeAct(work: () => Promise<void>) {
    if (freeBusy) return;
    setFreeBusy(true);
    setFreeMessage("");
    try {
      await work();
    } catch (error) {
      setFreeMessage(
        error instanceof Error
          ? error.message
          : "Staff verification failed. Check your credentials.",
      );
    } finally {
      setFreeBusy(false);
    }
  }

  async function startFreeStaffLogin() {
    const authResult = await firebaseRestEmailPasswordSignIn(freeEmail, freePassword);
    const status = await mobilePublicRequest<{
      totpEnrolled: boolean;
      emailOtpAvailable: boolean;
    }>("/auth/staff-mfa/status", {
      method: "POST",
      body: JSON.stringify({ idToken: authResult.idToken }),
    });
    setFreeIdToken(authResult.idToken);
    setFreeEmailAvailable(status.emailOtpAvailable);
    if (status.totpEnrolled) {
      setFreeMethod("totp");
      setFreeTotpSetup({ enrolled: true });
      setFreeMessage("Enter the 6-digit code from your Authenticator app.");
    } else if (status.emailOtpAvailable) {
      setFreeMethod("email");
      setFreeMessage("Credentials verified. Choose 6-Digit Email OTP or Authenticator App.");
    } else {
      setFreeMethod("totp");
      setFreeMessage("Credentials verified. Set up your free Authenticator App below.");
    }
  }

  async function requestFreeEmailMfa() {
    const res = await mobilePublicRequest<{ challengeId: string }>(
      "/auth/staff-mfa/email/request",
      {
        method: "POST",
        body: JSON.stringify({ idToken: freeIdToken, locale: session.locale }),
      },
    );
    setFreeChallengeId(res.challengeId);
    setFreeCode("");
    setFreeMessage("A 6-digit Staff MFA code has been sent to your verified email.");
  }

  async function setupFreeTotp() {
    const res = await mobilePublicRequest<{
      enrolled: boolean;
      secret?: string;
      otpauthUri?: string;
    }>("/auth/staff-mfa/totp/setup", {
      method: "POST",
      body: JSON.stringify({ idToken: freeIdToken }),
    });
    setFreeTotpSetup(res);
    setFreeCode("");
    setFreeMessage(
      res.enrolled
        ? "Authenticator app is enrolled. Enter your current 6-digit code."
        : "Add this setup key to Google Authenticator or Authy, then enter the 6-digit code.",
    );
  }

  async function verifyFreeStaffMfa() {
    const result =
      freeMethod === "email"
        ? await mobilePublicRequest<Profile & { sessionToken?: string }>(
            "/auth/staff-mfa/email/verify",
            {
              method: "POST",
              body: JSON.stringify({
                idToken: freeIdToken,
                challengeId: freeChallengeId,
                code: freeCode,
              }),
            },
          )
        : await mobilePublicRequest<Profile & { sessionToken?: string }>(
            "/auth/staff-mfa/totp/verify",
            {
              method: "POST",
              body: JSON.stringify({
                idToken: freeIdToken,
                code: freeCode,
              }),
            },
          );
    if (!result.sessionToken) throw new Error("Missing staff mobile session token");
    await saveMobileSessionToken(result.sessionToken);
    const me = await mobileAuthedRequest<Profile>("/me");
    session.setProfile(me);
    setFreeIdToken("");
    setFreePassword("");
    setFreeCode("");
    router.replace(resolveDefaultWorkspaceHref(me) as "/care" | "/finance" | "/operations" | "/inbox");
  }

  async function acceptFreeStaffInvitation() {
    const cleanEmail = freeEmail.trim().toLowerCase();
    if (!cleanEmail || !freePassword || !inviteToken.trim() || !inviteName.trim()) {
      throw new Error("Fill in email, password, display name, and invitation token.");
    }
    let authResult: { idToken: string };
    try {
      authResult = await firebaseRestEmailPasswordSignIn(cleanEmail, freePassword);
    } catch {
      authResult = await firebaseRestEmailPasswordSignUp(cleanEmail, freePassword);
    }
    await mobilePublicRequest("/staff/invitations/accept", {
      method: "POST",
      body: JSON.stringify({
        idToken: authResult.idToken,
        invitationToken: inviteToken.trim(),
        displayName: inviteName.trim(),
        ...(inviteRegNo.trim() ? { registrationNumber: inviteRegNo.trim() } : {}),
      }),
    });
    setInviteToken("");
    setInviteName("");
    setInviteRegNo("");
    setFreeSubFlow("signin");
    setFreeMessage("Invitation accepted! Sign in with your email, password, and MFA below.");
  }

  async function requestFreeStaffRecovery() {
    const cleanEmail = recoverEmail.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      throw new Error("Enter a valid staff email address.");
    }
    await mobilePublicRequest("/recovery-requests", {
      method: "POST",
      body: JSON.stringify({ email: cleanEmail }),
    });
    setRecoverEmail("");
    setFreeSubFlow("signin");
    setFreeMessage("Recovery request submitted for administrator review.");
  }

  const { step, busy, form, message } = view;
  const { fields, primary, choices, help } = staffLayout[step];
  if (!enabled) return <Text>Native sign-in is not configured for this build.</Text>;
  const stageIndex =
    step === "login" || step === "create" || step === "recover"
      ? 0
      : step === "enroll"
        ? 1
        : step === "code"
          ? 2
          : 3;

  return (
    <ScrollView key={`${mfaMode}-${step}`} contentContainerStyle={styles.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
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
        {mfaMode === "sms" && (
          <View style={styles.stepper}>
            {["1. Auth", "2. Email", "3. MFA", "4. Access"].map((label, idx) => (
              <View key={label} style={[styles.stepPill, idx === stageIndex && styles.stepPillActive]}>
                <Text style={[styles.stepText, idx === stageIndex && styles.stepTextActive]}>{label}</Text>
              </View>
            ))}
          </View>
        )}
      </View>

      <View style={styles.surfaceCard}>
        {nativeFirebase && freeMfaEnabled && (
          <View style={styles.toggleRow}>
            <View style={{ flex: 1 }}>
              <IdentityAction
                title="SMS MFA"
                selected={mfaMode === "sms"}
                disabled={busy || freeBusy}
                onPress={() => setMfaMode("sms")}
              />
            </View>
            <View style={{ flex: 1 }}>
              <IdentityAction
                title="Free Email / TOTP"
                selected={mfaMode === "free"}
                disabled={busy || freeBusy}
                onPress={() => setMfaMode("free")}
              />
            </View>
          </View>
        )}

        {mfaMode === "free" ? (
          <>
            <IdentityAction
              title="পালিতো · Back to account"
              disabled={freeBusy}
              onPress={() => router.replace("/identity")}
            />
            <Text accessibilityRole="header" style={styles.heading}>
              Staff Free MFA (Email / TOTP)
            </Text>
            <Text style={styles.copy}>
              Shared with the web portal. Sign in with your staff email and password, then verify using 6-digit Email OTP or Authenticator App.
            </Text>
            {(freeBusy || !!freeMessage) && (
              <Text accessibilityRole="alert" style={styles.statusBox}>
                {freeBusy ? "অপেক্ষা করুন · Please wait…" : freeMessage}
              </Text>
            )}
            {!freeIdToken ? (
              freeSubFlow === "invite" ? (
                <>
                  <View style={styles.group}>
                    <Text style={styles.copy}>Invited Staff Email</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Invited Staff Email"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!freeBusy}
                      value={freeEmail}
                      onChangeText={setFreeEmail}
                    />
                  </View>
                  <View style={styles.group}>
                    <Text style={styles.copy}>Account Password</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Account Password"
                      secureTextEntry
                      editable={!freeBusy}
                      value={freePassword}
                      onChangeText={setFreePassword}
                    />
                  </View>
                  <View style={styles.group}>
                    <Text style={styles.copy}>Full Name</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Staff Display Name"
                      editable={!freeBusy}
                      maxLength={120}
                      value={inviteName}
                      onChangeText={setInviteName}
                    />
                  </View>
                  <View style={styles.group}>
                    <Text style={styles.copy}>Invitation Token</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Invitation Token"
                      secureTextEntry
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!freeBusy}
                      value={inviteToken}
                      onChangeText={setInviteToken}
                    />
                  </View>
                  <View style={styles.group}>
                    <Text style={styles.copy}>Vet Registration Number (Vets only)</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Vet Registration Number"
                      autoCapitalize="none"
                      autoCorrect={false}
                      maxLength={80}
                      editable={!freeBusy}
                      value={inviteRegNo}
                      onChangeText={setInviteRegNo}
                    />
                  </View>
                  <IdentityAction
                    primary
                    title="Accept Staff Invitation"
                    disabled={freeBusy || !freeEmail.trim() || !freePassword || !inviteName.trim() || !inviteToken.trim()}
                    onPress={() => void freeAct(acceptFreeStaffInvitation)}
                  />
                  <IdentityAction
                    title="Back to Staff Sign In"
                    disabled={freeBusy}
                    onPress={() => { setFreeSubFlow("signin"); setFreeMessage(""); }}
                  />
                </>
              ) : freeSubFlow === "recover" ? (
                <>
                  <View style={styles.group}>
                    <Text style={styles.copy}>Staff Email for Recovery</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Recovery Email"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!freeBusy}
                      value={recoverEmail}
                      onChangeText={setRecoverEmail}
                    />
                  </View>
                  <IdentityAction
                    primary
                    title="Submit MFA Recovery Request"
                    disabled={freeBusy || !recoverEmail.trim()}
                    onPress={() => void freeAct(requestFreeStaffRecovery)}
                  />
                  <IdentityAction
                    title="Back to Staff Sign In"
                    disabled={freeBusy}
                    onPress={() => { setFreeSubFlow("signin"); setFreeMessage(""); }}
                  />
                </>
              ) : (
                <>
                  <View style={styles.group}>
                    <Text style={styles.copy}>Staff Email</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Staff Email"
                      keyboardType="email-address"
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!freeBusy}
                      value={freeEmail}
                      onChangeText={setFreeEmail}
                    />
                  </View>
                  <View style={styles.group}>
                    <Text style={styles.copy}>Password</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Staff Password"
                      secureTextEntry
                      editable={!freeBusy}
                      value={freePassword}
                      onChangeText={setFreePassword}
                    />
                  </View>
                  <IdentityAction
                    primary
                    title="Continue to Free MFA"
                    disabled={freeBusy || !freeEmail.trim() || !freePassword}
                    onPress={() => void freeAct(startFreeStaffLogin)}
                  />
                  <IdentityAction
                    title="Accept Staff Invitation"
                    disabled={freeBusy}
                    onPress={() => { setFreeSubFlow("invite"); setFreeMessage(""); }}
                  />
                  <IdentityAction
                    title="Lost MFA / Account Recovery"
                    disabled={freeBusy}
                    onPress={() => { setFreeSubFlow("recover"); setFreeMessage(""); }}
                  />
                </>
              )
            ) : (
              <>
                <View style={styles.toggleRow}>
                  {freeEmailAvailable && (
                    <View style={{ flex: 1 }}>
                      <IdentityAction
                        title="Email OTP"
                        selected={freeMethod === "email"}
                        disabled={freeBusy}
                        onPress={() => {
                          setFreeMethod("email");
                          setFreeCode("");
                        }}
                      />
                    </View>
                  )}
                  <View style={{ flex: 1 }}>
                    <IdentityAction
                      title="Authenticator (TOTP)"
                      selected={freeMethod === "totp"}
                      disabled={freeBusy}
                      onPress={() => {
                        setFreeMethod("totp");
                        setFreeCode("");
                      }}
                    />
                  </View>
                </View>

                {freeMethod === "email" && !freeChallengeId && (
                  <IdentityAction
                    primary
                    title="Send 6-Digit Email MFA Code"
                    disabled={freeBusy}
                    onPress={() => void freeAct(requestFreeEmailMfa)}
                  />
                )}
                {freeMethod === "totp" && !freeTotpSetup && (
                  <IdentityAction
                    primary
                    title="Set Up / Check Authenticator App"
                    disabled={freeBusy}
                    onPress={() => void freeAct(setupFreeTotp)}
                  />
                )}
                {freeMethod === "totp" && freeTotpSetup && !freeTotpSetup.enrolled && freeTotpSetup.secret && (
                  <View style={styles.secretBox}>
                    <Text style={styles.emailLine}>Manual Setup Key:</Text>
                    <Text selectable style={styles.secretText}>{freeTotpSetup.secret}</Text>
                  </View>
                )}
                {((freeMethod === "email" && !!freeChallengeId) ||
                  (freeMethod === "totp" && !!freeTotpSetup)) && (
                  <>
                    <View style={styles.group}>
                      <Text style={styles.copy}>
                        {freeMethod === "email" ? "Email MFA 6-digit code" : "Authenticator 6-digit code"}
                      </Text>
                      <TextInput
                        style={styles.input}
                        accessibilityLabel="Staff Free MFA code"
                        keyboardType="number-pad"
                        textContentType="oneTimeCode"
                        maxLength={6}
                        editable={!freeBusy}
                        value={freeCode}
                        onChangeText={v => setFreeCode(asciiDigits(v))}
                      />
                    </View>
                    <IdentityAction
                      primary
                      title="Verify MFA & Open Workspace"
                      disabled={freeBusy || freeCode.length !== 6}
                      onPress={() => void freeAct(verifyFreeStaffMfa)}
                    />
                    <IdentityAction
                      title="Start over"
                      disabled={freeBusy}
                      onPress={() => {
                        setFreeIdToken("");
                        setFreeChallengeId("");
                        setFreeTotpSetup(null);
                        setFreeCode("");
                        setFreeMessage("");
                      }}
                    />
                  </>
                )}
              </>
            )}
          </>
        ) : (
          <>
            {step === "login" && (
              <IdentityAction title="পালিতো · Back to account" disabled={busy} onPress={() => router.replace("/identity")} />
            )}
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
          </>
        )}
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
  toggleRow: { flexDirection: "row", gap: 8 },
  heading: { fontSize: 22, fontWeight: "700", color: colors.brandDeep },
  emailLine: { fontSize: 14, fontWeight: "600", color: colors.brandDark },
  copy: { fontSize: 15, color: colors.text },
  statusBox: { fontSize: 14, color: colors.brandDeep, backgroundColor: colors.brandPale, borderRadius: radii.md, padding: 10 },
  secretBox: { padding: 12, borderRadius: radii.md, backgroundColor: colors.background, borderWidth: 1, borderColor: colors.border, gap: 4 },
  secretText: { fontSize: 15, fontWeight: "700", color: colors.text, letterSpacing: 1 },
  input: { backgroundColor: colors.background, minHeight: 48, borderColor: colors.border, borderWidth: 1, borderRadius: radii.md, padding: 12, color: colors.text, fontSize: 16 },
  group: { gap: 6 },
});
