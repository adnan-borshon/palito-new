import { pushHandle, pushRegistrationStorage } from '../care/push-registration.native';
import { randomUUID } from 'expo-crypto';
import { Link } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Button, ScrollView, Text, TextInput, Switch } from 'react-native';
import { getAuth, onAuthStateChanged, signInWithPhoneNumber, signOut } from '@react-native-firebase/auth';
import { asciiDigits, CODE_RESEND_WAIT_MS, farmerPhone, invalidFarmerCode, invalidFarmerPhone, phoneVerificationMessage } from '@palito/shared/farmer-auth';

class IdentityRequestError extends Error {
  constructor(readonly status: number) {
    super('Access unavailable');
  }
}

export default function IdentityScreen() {
  const [phone, setPhone] = useState(''); const [code, setCode] = useState(''); const [name, setName] = useState('');
  const [mode, setMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [activationCode, setActivationCode] = useState('');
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
  const [profile, setProfile] = useState<{ features?:{alerts?:boolean;partnerships?:boolean;financeSandbox?:boolean}; displayName: string; memberships: { role: string }[] } | null>(null); const [message, setMessage] = useState('');
  const enabled = process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED === 'true';
  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    const origin = process.env.EXPO_PUBLIC_PALITO_API_ORIGIN;
    if (!origin || !origin.startsWith('https://') || new URL(origin).origin !== origin) throw new Error('Configure HTTPS API');
    const user = getAuth().currentUser;
    if (!user) throw new Error('Please sign in');
    const response = await fetch(`${origin}/api/v1${path}`, { ...init, headers: { ...init.headers, Authorization: `Bearer ${await user.getIdToken(true)}` } });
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
      try {
        const value = await api('/me');
        if (live && request === generation && !verifying.current) setProfile(value);
      } catch {
        if (live && request === generation && !verifying.current) setProfile(null);
      }
    }
    const unsubscribe = onAuthStateChanged(getAuth(), () => { void refresh(); });
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
      else { generation++; setProfile(null); }
    });
    return () => { live = false; unsubscribe(); listener.remove(); };
  }, [enabled, api]);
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
    setPhone('');
    setName('');
    setConsent(false);
    selectMode('login');
  }
  if (!enabled) return <ScrollView contentContainerStyle={{ padding: 24 }}><Text>Sign-in is not configured for this build.</Text></ScrollView>;
  const roles = profile?.memberships.map((membership) => membership.role) ?? [];
  const financeStaff = roles.includes('BANK_STAFF') || roles.includes('INSURER_STAFF');
  return <ScrollView contentContainerStyle={{ padding: 24, gap: 16 }} keyboardShouldPersistTaps="handled">
    <Link href="/account-security">Account security</Link><Link href="/staff-identity">Staff invitation / MFA</Link><Text accessibilityRole="header">পালিতো · Palito sign-in</Text>
    {profile ? <><Text>স্বাগতম · {profile.displayName}</Text>{roles.includes('ADMIN') && <Link href="/operations">প্রশাসন · Administration dashboard</Link>}{(!roles.length || roles.includes('VET') || profile.features?.alerts || profile.features?.partnerships) && <Link href="/care">খামার ও চিকিৎসা · Farm & care</Link>}{profile.features?.financeSandbox && <Link href="/finance">{financeStaff ? 'আর্থিক কর্মক্ষেত্র · Bank & insurance workspace' : 'স্যান্ডবক্স ঋণ ও লেজার · Finance sandbox'}</Link>}<Button title="সাইন আউট · Sign out" disabled={busy} onPress={() => void act(logout)} /></> : <>
      <Button title="সাইন ইন · Sign in" disabled={busy || mode === 'login'} onPress={() => selectMode('login')} />
      <Button title="অ্যাকাউন্ট সক্রিয় করুন · Activate existing account" disabled={busy || mode === 'activate'} onPress={() => selectMode('activate')} />
      <Button title="অ্যাকাউন্ট তৈরি করুন · Create account" disabled={busy || mode === 'signup'} onPress={() => selectMode('signup')} />
      {mode === 'signup' && <TextInput accessibilityLabel="Name" placeholder="নাম · Name" editable={!busy && !sentPhone} maxLength={120} value={name} onChangeText={setName} />}
      {mode === 'activate' && <TextInput accessibilityLabel="Activation code" placeholder="অ্যাক্টিভেশন কোড · Activation code"
        autoCapitalize="none" autoCorrect={false} secureTextEntry editable={!busy && !sentPhone} maxLength={64}
        value={activationCode} onChangeText={setActivationCode} />}
      {sentPhone ? <>
        <Text>কোড পাঠানো হয়েছে · Code sent to {sentPhone}</Text>
        <TextInput accessibilityLabel="Code" placeholder="কোড · Code" keyboardType="number-pad" textContentType="oneTimeCode"
          editable={!busy} maxLength={6} value={code} onChangeText={value => setCode(asciiDigits(value))} />
        <Button title="যাচাই করুন · Verify" disabled={busy || !confirmation} onPress={() => void act(verify)} />
        <Button title="আবার কোড পাঠান · Resend code" disabled={busy || !!resendAt} onPress={() => void act(send)} />
        {!!resendAt && <Text>এক মিনিট পর আবার কোড পাঠাতে পারবেন · You can resend one minute after the last code.</Text>}
        <Button title="নম্বর বদলান · Change phone number" disabled={busy} onPress={() => selectMode(mode)} />
      </> : <>
        <TextInput accessibilityLabel="Phone" placeholder="+880" keyboardType="phone-pad" editable={!busy} value={phone} onChangeText={setPhone} />
        <Text>যাচাইয়ের এসএমএস পেতে সম্মত · I agree to receive a verification SMS.</Text>
        <Switch accessibilityLabel="SMS consent" disabled={busy} value={consent} onValueChange={setConsent} />
        <Button title="কোড পাঠান · Send code" disabled={busy || !consent || !!resendAt || (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)} onPress={() => void act(send)} />
      </>}
    </>}
    <Text accessibilityRole="alert">{busy ? 'অপেক্ষা করুন · Please wait…' : message}</Text>
  </ScrollView>;
}
