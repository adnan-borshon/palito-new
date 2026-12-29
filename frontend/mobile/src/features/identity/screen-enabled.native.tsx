import { pushHandle, pushRegistrationStorage } from '../care/push-registration.native';
import { randomUUID } from 'expo-crypto';
import { Link } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, ScrollView, StyleSheet, Text, TextInput, Switch, View } from 'react-native';
import { getAuth, onAuthStateChanged, signInWithPhoneNumber, signOut } from '@react-native-firebase/auth';
import { asciiDigits, CODE_RESEND_WAIT_MS, farmerPhone, invalidFarmerCode, invalidFarmerPhone, phoneVerificationMessage } from '@palito/shared/farmer-auth';
import {
  formatLiveRoleLabel,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';

import { colors, radii, spacing } from '@/theme';
import { IdentityAction } from './identity-action';
import { ProfileSettings } from './profile-settings.native';
import { WorkspaceBottomNav } from '../workspace-layout.native';
import type { Profile } from '@palito/shared/profile';

const mark = require('@/assets/palito/images/palito-mark.png');
const farmerAvatar = require('@/assets/palito/images/farmer-avatar.png');
const vetAvatar = require('@/assets/palito/images/vet-avatar-1.png');

class IdentityRequestError extends Error {
  constructor(readonly status: number) {
    super('Access unavailable');
  }
}

export default function IdentityScreen() {
  const [phone, setPhone] = useState(''); const [code, setCode] = useState(''); const [name, setName] = useState('');
  const [mode, setMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [activationCode, setActivationCode] = useState('');
  const [showActivationCode, setShowActivationCode] = useState(false);
  const canActivate = /^[a-f0-9]{64}$/.test(activationCode.trim().toLowerCase());
  const verifying = useRef(false);
  const inFlight = useRef(false);
  const [consent, setConsent] = useState(false); const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Awaited<ReturnType<typeof signInWithPhoneNumber>> | null>(null);
  const [sentPhone, setSentPhone] = useState('');
  const [resendAt, setResendAt] = useState(0);
  useEffect(() => {
    if (!resendAt) return;
    const timer = setTimeout(() => setResendAt(0), Math.max(0, resendAt - Date.now()));
    return () => clearTimeout(timer);
  }, [resendAt]);
  const [profile, setProfile] = useState<Profile | null>(null); const [message, setMessage] = useState('');
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [restore, setRestore] = useState(0);
  const enabled = process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED === 'true';
  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const origin = process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
    if (!origin || !origin.startsWith('https://') || new URL(origin).origin !== origin) throw new Error('Configure HTTPS API');
    const user = getAuth().currentUser;
    if (!user) throw new Error('Please sign in');
    const response = await fetch(`${origin}/api/v1${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await user.getIdToken(init.method !== undefined)}` } });
    if (!response.ok) throw new IdentityRequestError(response.status);
    const value = await response.json();
    if (getAuth().currentUser?.uid !== user.uid) throw new Error('Session changed');
    return value;
  }, []);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let generation = 0;
    async function refresh() {
      if (verifying.current) return;
      const request = ++generation;
      const isCurrent = () => live && request === generation && !verifying.current;
      const uid = getAuth().currentUser?.uid;
      if (!uid) {
        setProfile(null);
        setConnectionError(false);
        setChecking(false);
        return;
      }
      setChecking(true);
      try {
        const value = await api('/me');
        if (isCurrent()) {
          setProfile(value);
          setConnectionError(false);
        }
      } catch (error) {
        if (isCurrent()) {
          setProfile(null);
          const denied = error instanceof IdentityRequestError && [401, 403].includes(error.status);
          setConnectionError(!denied);
          if (denied) setMessage('Access unavailable. Please sign in again or contact support.');
        }
      } finally {
        if (isCurrent()) setChecking(false);
      }
    }
    const unsubscribe = onAuthStateChanged(getAuth(), () => { void refresh(); });
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
      else { generation++; setProfile(null); }
    });
    return () => { live = false; unsubscribe(); listener.remove(); };
  }, [enabled, api, restore]);
  async function disconnectPush() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const handle = pushHandle(await pushRegistrationStorage.read());
      if (!handle) return;
      await api('/me/push-device/revoke', {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
        body: JSON.stringify({handle}),
      });
      await pushRegistrationStorage.clear();
    } finally { clearTimeout(timer); }
  }
  async function act(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setMessage('');
    try { await work(); } catch (error) {
      if (error instanceof IdentityRequestError && error.status === 403 && mode === 'activate') {
        setMessage('অ্যাক্টিভেশন যাচাই হয়নি। Check the registered phone and activation code, or contact support.');
      } else if (error instanceof IdentityRequestError && error.status === 403) {
        setMessage('অ্যাকাউন্টে প্রবেশ করা যাচ্ছে না। নতুন হলে অ্যাকাউন্ট তৈরি করুন। If you are new to Palito, create an account. For help with an existing account, contact support.');
      } else if (error instanceof IdentityRequestError && error.status === 409) {
        setMessage('অ্যাকাউন্ট যাচাইয়ে সহায়তা নিন। Contact support to verify your existing account.');
      } else {
        setMessage(phoneVerificationMessage(error) ?? 'সাইন ইন সম্পন্ন হয়নি। Check your details and try again.');
      }
    }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function send() {
    if (!consent || (mode === 'activate' && !canActivate) || resendAt > Date.now()) return;
    const number = sentPhone || farmerPhone(phone);
    if (!number) { setMessage(invalidFarmerPhone); return; }
    setConfirmation(await signInWithPhoneNumber(getAuth(), number));
    setSentPhone(number);
    setResendAt(Date.now() + CODE_RESEND_WAIT_MS);
    setCode('');
  }
  function selectMode(next: typeof mode) {
    if (next !== mode) setActivationCode('');
    setMode(next);
    setConfirmation(null);
    setSentPhone('');
    setCode('');
    setMessage('');
  }
  async function verify() {
    if (!confirmation || (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)) return;
    if (!/^\d{6}$/.test(code)) { setMessage(invalidFarmerCode); return; }
    verifying.current = true;
    let verified = false;
    try {
      const user = (await confirmation.confirm(code))?.user;
      if (!user) throw new Error('Sign in failed');
      verified = true;
      if (mode === 'signup') {
        await api('/onboarding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: await user.getIdToken(true), displayName: name.trim(), locale: 'bn' }),
        });
      }
      if (mode === 'activate') {
        await api('/onboarding/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: await user.getIdToken(true), activationCode: activationCode.trim().toLowerCase() }),
        });
      }
      const current = await api('/me');
      if (AppState.currentState !== 'background') setProfile(current);
      setConnectionError(false);
      setChecking(false);
      setActivationCode('');
      setCode('');
      setConfirmation(null);
      setSentPhone('');
      setResendAt(0);
    } catch (error) {
      if (verified) {
        setCode('');
        setConfirmation(null);
        await signOut(getAuth());
      }
      throw error;
    } finally {
      verifying.current = false;
    }
  }
  async function logout() {
    let deadline: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        disconnectPush().catch(() => setMessage('ফোনের বিজ্ঞপ্তি বন্ধ হয়েছে কি না যাচাই করুন।')),
        new Promise<void>(resolve => { deadline = setTimeout(resolve, 2600); }),
      ]);
    } finally {
      clearTimeout(deadline);
    }
    await signOut(getAuth());
    setProfile(null);
    setConnectionError(false);
    setPhone('');
    setName('');
    setConsent(false);
    selectMode('login');
  }
  if (!enabled) return <Text style={styles.copy}>Sign-in is unavailable in this build.</Text>;
  const roles = profile?.memberships.map((membership) => membership.role) ?? [];
  const financeStaff = roles.includes('BANK_STAFF') || roles.includes('INSURER_STAFF');
  const waitForCode = !!resendAt;
  const roleMeta = resolveLiveRoleMeta(profile);
  const roleLabel = formatLiveRoleLabel(roleMeta, profile?.locale);
  const avatar = roleMeta.key === 'vet' ? vetAvatar : roleMeta.key === 'farmer' ? farmerAvatar : null;
  return (
    <View style={styles.shell}>
    <ScrollView style={styles.scroll} contentContainerStyle={styles.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
      <View style={styles.heroCard}>
        <View style={styles.brandRow}>
          <View style={styles.markWrap}>
            <Image source={mark} style={styles.mark} resizeMode="contain" accessible={false} />
          </View>
          <View style={styles.flex}>
            <Text accessibilityRole="header" style={styles.heroTitle}>পালিতো · {profile ? "My account" : "Palito sign-in"}</Text>
            <Text style={styles.heroSub}>{profile ? roleLabel : 'প্রাণী স্বাস্থ্য, চিকিৎসা ও কৃষি আর্থিক প্ল্যাটফর্ম'}</Text>
          </View>
          {profile && avatar && <Image source={avatar} style={styles.avatar} resizeMode="cover" accessible={false} />}
        </View>
      </View>

      <View style={styles.surfaceCard}>
      {checking ? <Text accessibilityRole="alert" style={styles.copy}>অপেক্ষা করুন · Checking sign-in…</Text> : profile ? <>
        <Text style={styles.welcome}>{profile.locale === 'en' ? 'Welcome' : 'স্বাগতম'} · {profile.displayName}</Text>
        <View style={styles.linksGroup}>
          {(!roles.length || roles.includes('VET') || profile.features?.alerts || profile.features?.partnerships) &&
            <Link style={styles.link} href="/care">খামার ও চিকিৎসা · Farm &amp; care</Link>}
          {profile.features?.financeSandbox &&
            <Link style={styles.link} href="/finance">{financeStaff ? 'আর্থিক কর্মক্ষেত্র · Bank & insurance workspace' : 'স্যান্ডবক্স ঋণ ও লেজার · Finance sandbox'}</Link>}
          {roles.includes('ADMIN') && <Link style={styles.link} href="/operations">প্রশাসন · Administration dashboard</Link>}
          <Link style={styles.link} href="/inbox">{profile.locale === 'en' ? 'Inbox & support' : 'বিজ্ঞপ্তি ও সহায়তা · Inbox & support'}</Link>
          {!roles.length && <Link style={styles.link} href="/account-security">Account security</Link>}
        </View>
        <ProfileSettings key={profile.userId} profile={profile} update={setProfile} busy={busy} api={api} />
        <IdentityAction title="সাইন আউট · Sign out" disabled={busy} onPress={() => void act(logout)} />
      </> : connectionError ? <>
        <Text accessibilityRole="alert" style={styles.copy}>সংযোগ হচ্ছে না · Unable to check your current session. Check your connection.</Text>
        <IdentityAction primary title="আবার চেষ্টা করুন · Retry connection" disabled={busy} onPress={() => setRestore(value => value + 1)} />
        <IdentityAction title="সাইন আউট · Sign out" disabled={busy} onPress={() => void act(logout)} />
      </> : sentPhone ? <>
        <Text style={styles.copy}>কোড পাঠানো হয়েছে · Code sent to {sentPhone}</Text>
        <Text style={styles.copy}>কোড · Verification code</Text>
        <TextInput style={styles.input} accessibilityLabel="Code" keyboardType="number-pad" textContentType="oneTimeCode"
          editable={!busy} maxLength={6} value={code} onChangeText={value => setCode(asciiDigits(value))} />
        <IdentityAction primary title="যাচাই করুন · Verify" disabled={busy || !confirmation} onPress={() => void act(verify)} />
        <IdentityAction title="আবার কোড পাঠান · Resend code" disabled={busy || waitForCode} onPress={() => void act(send)} />
        <IdentityAction title="নম্বর বদলান · Change phone number" disabled={busy} onPress={() => selectMode(mode)} />
      </> : <>
        <View style={styles.choices}>
          <IdentityAction title="সাইন ইন · Sign in" disabled={busy} selected={mode === 'login'} onPress={() => selectMode('login')} />
          <IdentityAction title="অ্যাকাউন্ট তৈরি করুন · Create account" disabled={busy} selected={mode === 'signup'} onPress={() => selectMode('signup')} />
          <IdentityAction title="অ্যাকাউন্ট সক্রিয় করুন · Activate existing account" disabled={busy} selected={mode === 'activate'} onPress={() => selectMode('activate')} />
        </View>
        {mode === 'signup' && <View style={styles.group}>
          <Text style={styles.copy}>নাম · Name</Text>
          <TextInput style={styles.input} accessibilityLabel="Name" editable={!busy} maxLength={120} value={name} onChangeText={setName} />
        </View>}
        {mode === 'activate' && <View style={styles.group}>
          <Text style={styles.copy}>অ্যাক্টিভেশন কোড · Activation code</Text>
          <TextInput style={styles.input} accessibilityLabel="Activation code" autoCapitalize="none" autoCorrect={false}
            secureTextEntry={!showActivationCode} editable={!busy} maxLength={64} value={activationCode} onChangeText={setActivationCode} />
          <Text style={styles.hint}>সহায়তা টিম থেকে প্রাপ্ত ৬৪ অক্ষরের কোড · 64-character support code.</Text>
          <IdentityAction title={showActivationCode ? 'কোড লুকান · Hide code' : 'কোড দেখান · Show code'} disabled={busy} onPress={() => setShowActivationCode(open => !open)} />
        </View>}
        <View style={styles.group}>
          <Text style={styles.copy}>ফোন · Phone (+880)</Text>
          <TextInput style={styles.input} accessibilityLabel="Phone" keyboardType="phone-pad" maxLength={24}
            editable={!busy} value={phone} onChangeText={setPhone} />
        </View>
        <View style={styles.consent}>
          <Text style={[styles.copy, styles.flex]}>যাচাইয়ের এসএমএস পেতে সম্মত · I agree to receive a verification SMS.</Text>
          <Switch accessibilityLabel="SMS consent" disabled={busy} value={consent} onValueChange={setConsent} />
        </View>
        <IdentityAction primary title="কোড পাঠান · Send code" disabled={busy || !consent || waitForCode ||
          (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)} onPress={() => void act(send)} />
      </>}
      {!checking && !profile && waitForCode && <Text style={styles.copy}>এক মিনিট পর আবার কোড পাঠাতে পারবেন · You can resend one minute after the last code.</Text>}
      {(busy || !!message) && <Text accessibilityRole="alert" style={styles.statusBox}>{busy ? 'অপেক্ষা করুন · Please wait…' : message}</Text>}
      {!checking && !profile && !busy && !sentPhone && !connectionError && <Link style={styles.link} href="/staff-identity">Staff invitation / MFA</Link>}
      </View>
    </ScrollView>
    {!checking && profile && <WorkspaceBottomNav area="account" profile={profile} />}
    </View>
  );
}

const styles = StyleSheet.create({
  shell: { flex: 1, backgroundColor: colors.background },
  scroll: { flex: 1 },
  page: { padding: 16, gap: 14, flexGrow: 1, backgroundColor: colors.background },
  heroCard: { backgroundColor: colors.brandDeep, borderRadius: radii.lg, padding: spacing.md },
  brandRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  markWrap: { width: 44, height: 44, borderRadius: radii.md, backgroundColor: colors.surface, padding: 6, alignItems: 'center', justifyContent: 'center' },
  mark: { width: 32, height: 32 },
  avatar: { width: 44, height: 44, borderRadius: 22, borderWidth: 2, borderColor: '#D8E9DE' },
  heroTitle: { fontSize: 20, color: colors.surface, fontWeight: '700' },
  heroSub: { fontSize: 13, color: '#D8E9DE', marginTop: 2 },
  surfaceCard: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: 12 },
  welcome: { fontSize: 18, fontWeight: '700', color: colors.brandDeep },
  linksGroup: { gap: 8 },
  group: { gap: 6 },
  choices: { gap: 8 },
  copy: { fontSize: 15, color: colors.text },
  hint: { fontSize: 12, color: colors.muted },
  statusBox: { fontSize: 14, color: colors.brandDeep, backgroundColor: colors.brandPale, borderRadius: radii.md, padding: 12, borderWidth: 1, borderColor: '#D8E9DE' },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: 12, color: colors.text, fontSize: 16, backgroundColor: colors.background },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  flex: { flex: 1 },
  link: { minHeight: 48, padding: 14, borderRadius: radii.md, backgroundColor: colors.brandPale, borderWidth: 1, borderColor: '#D8E9DE', fontSize: 15, color: colors.brandDeep, fontWeight: '600' },
});
