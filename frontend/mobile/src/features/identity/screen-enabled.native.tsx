import { pushHandle, pushRegistrationStorage } from '../care/push-registration.native';
import { randomUUID } from 'expo-crypto';
import { Link, router, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, Switch, View } from 'react-native';
import { asciiDigits, CODE_RESEND_WAIT_MS, farmerPhone, invalidFarmerCode, invalidFarmerPhone, phoneVerificationMessage } from '@palito/shared/farmer-auth';
import { t } from '@palito/shared/i18n';
import { resolveDefaultWorkspaceHref } from '@palito/shared/workspace-navigation';
import {
  formatLiveRoleLabel,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';
import type { Profile } from '@palito/shared/profile';

import { colors, radii, spacing } from '@/theme';
import {
  clearMobileSessionToken,
  isMobileAuthEnabled,
  isNativeFirebaseEnabled,
  MobileApiError,
  mobileAuthedRequest,
  mobilePublicRequest,
  readMobileSessionToken,
  requestMobilePhoneOtp,
  saveMobileSessionToken,
  signOutMobileCompletely,
  subscribeMobileToken,
  verifyMobilePhoneOtp,
} from '@/lib/mobile-session';
import { useMobileSession } from '@/features/mobile-session-provider';
import { IdentityAction } from './identity-action';
import { ProfileSettings } from './profile-settings.native';
import { WorkspaceBottomNav } from '../workspace-layout.native';

const mark = require('@/assets/palito/images/palito-mark.png');
const farmerAvatar = require('@/assets/palito/images/farmer-avatar.png');
const vetAvatar = require('@/assets/palito/images/vet-avatar-1.png');

interface FirebaseAuthLite {
  getAuth: () => {
    currentUser: { uid: string; getIdToken: (forceRefresh?: boolean) => Promise<string> } | null;
  };
  onAuthStateChanged: (auth: unknown, cb: () => void) => () => void;
  signInWithPhoneNumber: (
    auth: unknown,
    phoneNumber: string,
  ) => Promise<{ confirm: (code: string) => Promise<{ user: { uid: string; getIdToken: (forceRefresh?: boolean) => Promise<string> } } | null> }>;
  signOut: (auth: unknown) => Promise<void>;
}

function getNativeFirebase(): FirebaseAuthLite | null {
  if (!isNativeFirebaseEnabled()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-firebase/auth') as FirebaseAuthLite;
  } catch {
    return null;
  }
}

export default function IdentityScreen() {
  const session = useMobileSession();
  const nativeFirebase = isNativeFirebaseEnabled();
  const enabled = isMobileAuthEnabled();

  const [authChannel, setAuthChannel] = useState<'phone' | 'email'>(
    nativeFirebase ? 'phone' : 'email',
  );
  const [phoneBridgeAvailable, setPhoneBridgeAvailable] = useState(false);
  const [emailOtpAvailable, setEmailOtpAvailable] = useState(!nativeFirebase);
  const [email, setEmail] = useState('');
  const [emailChallengeId, setEmailChallengeId] = useState('');
  const [emailNeedsName, setEmailNeedsName] = useState(false);
  const [emulatorSessionInfo, setEmulatorSessionInfo] = useState('');
  const userTouchedChannel = useRef(false);

  const [phone, setPhone] = useState('');
  const [code, setCode] = useState('');
  const [name, setName] = useState('');
  const [mode, setMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [activationCode, setActivationCode] = useState('');
  const [showActivationCode, setShowActivationCode] = useState(false);
  const canActivate = /^[a-f0-9]{64}$/.test(activationCode.trim().toLowerCase());
  const verifying = useRef(false);
  const inFlight = useRef(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmation, setConfirmation] = useState<Awaited<
    ReturnType<FirebaseAuthLite['signInWithPhoneNumber']>
  > | null>(null);
  const [sentPhone, setSentPhone] = useState('');
  const [resendAt, setResendAt] = useState(0);

  useEffect(() => {
    if (!resendAt) return;
    const timer = setTimeout(() => setResendAt(0), Math.max(0, resendAt - Date.now()));
    return () => clearTimeout(timer);
  }, [resendAt]);

  const [profile, setProfileState] = useState<Profile | null>(null);
  const [message, setMessage] = useState('');
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [restore, setRestore] = useState(0);

  const updateProfile = useCallback(
    (next: Profile | null) => {
      setProfileState(next);
      session.setProfile(next);
    },
    [session],
  );

  const api = useCallback(async (path: string, init: RequestInit = {}) => {
    return mobileAuthedRequest<Profile & Record<string, unknown>>(path, init);
  }, []);

  useEffect(() => {
    if (!enabled) return;
    let live = true;
    let generation = 0;
    async function refresh() {
      if (verifying.current) return;
      const request = ++generation;
      const isCurrent = () => live && request === generation && !verifying.current;
      const serverToken = await readMobileSessionToken();
      const fb = getNativeFirebase();
      const uid = fb?.getAuth()?.currentUser?.uid;
      if (!serverToken && !uid) {
        if (isCurrent()) {
          updateProfile(null);
          setConnectionError(false);
          setChecking(false);
        }
        return;
      }
      setChecking(true);
      try {
        const value = await api('/me');
        if (isCurrent()) {
          updateProfile(value);
          setConnectionError(false);
        }
      } catch (error) {
        if (isCurrent()) {
          updateProfile(null);
          const denied = error instanceof MobileApiError && [401, 403].includes(error.status);
          setConnectionError(!denied);
          if (denied) setMessage('Access unavailable. Please sign in again or contact support.');
        }
      } finally {
        if (isCurrent()) setChecking(false);
      }
    }
    const fb = getNativeFirebase();
    const unsubFb = fb ? fb.onAuthStateChanged(fb.getAuth(), () => { void refresh(); }) : undefined;
    if (!fb) void refresh();
    const unsubToken = subscribeMobileToken(() => { void refresh(); });
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void refresh();
      else { generation++; setProfileState(null); }
    });
    return () => {
      live = false;
      unsubFb?.();
      unsubToken();
      listener.remove();
    };
  }, [enabled, api, restore, updateProfile]);

  useEffect(() => {
    if (!enabled || checking || profile || connectionError) return;
    let active = true;
    void mobilePublicRequest<{
      emailOtp?: boolean;
      phoneOtpEmulatorBridge?: boolean;
    }>('/auth/methods')
      .then((data) => {
        if (!active) return;
        if (data.emailOtp === true) setEmailOtpAvailable(true);
        if (data.phoneOtpEmulatorBridge === true) {
          setPhoneBridgeAvailable(true);
          if (!userTouchedChannel.current && !email.trim() && !emailChallengeId) {
            setAuthChannel('phone');
          }
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled, checking, profile, connectionError, email, emailChallengeId]);

  async function disconnectPush() {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    try {
      const handle = pushHandle(await pushRegistrationStorage.read());
      if (!handle) return;
      await api('/me/push-device/revoke', {
        method: 'POST', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() },
        body: JSON.stringify({ handle }),
      });
      await pushRegistrationStorage.clear();
    } finally { clearTimeout(timer); }
  }

  async function act(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setMessage('');
    try {
      await work();
    } catch (error) {
      if (error instanceof MobileApiError && error.status === 403 && mode === 'activate') {
        setMessage('অ্যাক্টিভেশন যাচাই হয়নি। Check the registered phone and activation code, or contact support.');
      } else if (error instanceof MobileApiError && error.status === 403) {
        setMessage('অ্যাকাউন্টে প্রবেশ করা যাচ্ছে না। নতুন হলে অ্যাকাউন্ট তৈরি করুন। If you are new to Palito, create an account. For help with an existing account, contact support.');
      } else if (error instanceof MobileApiError && error.status === 409) {
        setMessage('অ্যাকাউন্ট যাচাইয়ে সহায়তা নিন। Contact support to verify your existing account.');
      } else if (error instanceof MobileApiError && error.message) {
        setMessage(error.message);
      } else {
        setMessage(phoneVerificationMessage(error) ?? 'সাইন ইন সম্পন্ন হয়নি। Check your details and try again.');
      }
    } finally {
      inFlight.current = false; setBusy(false);
    }
  }

  async function sendEmailOtp() {
    if (resendAt > Date.now()) return;
    const cleanEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setMessage(t(session.locale, 'সঠিক ইমেইল ঠিকানা লিখুন।', 'Enter a valid email address.'));
      return;
    }
    const res = await mobilePublicRequest<{
      challengeId: string;
      requiresRegistration: boolean;
      cooldownSeconds: number;
    }>('/auth/email-otp/request', {
      method: 'POST',
      body: JSON.stringify({ email: cleanEmail, locale: session.locale }),
    });
    setEmail(cleanEmail);
    setEmailChallengeId(res.challengeId);
    setEmailNeedsName(res.requiresRegistration);
    setResendAt(Date.now() + (res.cooldownSeconds || 60) * 1000);
    setCode('');
    setMessage(
      t(
        session.locale,
        `${cleanEmail} ঠিকানায় ৬-অঙ্কের কোড পাঠানো হয়েছে।`,
        `A 6-digit verification code was sent to ${cleanEmail}.`,
      ),
    );
  }

  async function verifyEmailOtp() {
    if (!emailChallengeId) return;
    if (!/^\d{6}$/.test(code)) {
      setMessage(invalidFarmerCode);
      return;
    }
    if (emailNeedsName && !name.trim()) {
      setMessage(t(session.locale, 'আপনার পূর্ণ নাম লিখুন।', 'Please enter your display name.'));
      return;
    }
    verifying.current = true;
    try {
      const result = await mobilePublicRequest<Profile & { sessionToken?: string }>(
        '/auth/email-otp/verify',
        {
          method: 'POST',
          body: JSON.stringify({
            challengeId: emailChallengeId,
            email: email.trim().toLowerCase(),
            code,
            ...(name.trim() ? { displayName: name.trim() } : {}),
            locale: session.locale,
          }),
        },
      );
      if (!result.sessionToken) throw new Error('Missing mobile session token');
      await saveMobileSessionToken(result.sessionToken);
      const current = await api('/me');
      if (AppState.currentState !== 'background') updateProfile(current);
      setConnectionError(false);
      setChecking(false);
      setEmailChallengeId('');
      setCode('');
      setResendAt(0);
      if (typeof router?.replace === 'function') {
        router.replace(resolveDefaultWorkspaceHref(current) as Href);
      }
    } finally {
      verifying.current = false;
    }
  }

  async function sendPhoneOtp() {
    if (!consent || (mode === 'activate' && !canActivate) || resendAt > Date.now()) return;
    const number = sentPhone || farmerPhone(phone);
    if (!number) { setMessage(invalidFarmerPhone); return; }
    const fb = getNativeFirebase();
    if (fb) {
      setConfirmation(await fb.signInWithPhoneNumber(fb.getAuth(), number));
      setEmulatorSessionInfo('');
      setSentPhone(number);
      setResendAt(Date.now() + CODE_RESEND_WAIT_MS);
      setCode('');
      return;
    }
    if (phoneBridgeAvailable) {
      const res = await requestMobilePhoneOtp(number);
      setEmulatorSessionInfo(res.sessionInfo);
      setConfirmation(null);
      setSentPhone(number);
      setResendAt(Date.now() + (res.cooldownSeconds || 60) * 1000);
      setCode('');
      setMessage(
        t(
          session.locale,
          `${number} নম্বরে ৬-অঙ্কের কোড পাঠানো হয়েছে।`,
          `6-digit verification code sent to ${number}.`,
        ),
      );
      return;
    }
    setMessage(
      t(
        session.locale,
        'লাইভ এসএমএস ওটিপির জন্য ইনস্টলকৃত মোবাইল বিল্ড প্রয়োজন। বিনামূল্যে ইমেইল ওটিপি ব্যবহার করুন।',
        'Live SMS OTP requires the installed Palito mobile build. Use Free Email OTP instead.',
      ),
    );
  }

  function selectMode(next: typeof mode) {
    if (next !== mode) setActivationCode('');
    setMode(next);
    setConfirmation(null);
    setEmulatorSessionInfo('');
    setSentPhone('');
    setEmailChallengeId('');
    setCode('');
    setMessage('');
  }

  function selectChannel(next: 'phone' | 'email') {
    userTouchedChannel.current = true;
    setAuthChannel(next);
    setConfirmation(null);
    setEmulatorSessionInfo('');
    setSentPhone('');
    setEmailChallengeId('');
    setEmailNeedsName(false);
    setCode('');
    setMessage('');
  }

  async function verifyPhoneOtp() {
    if ((!confirmation && !emulatorSessionInfo) || (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)) return;
    if (!/^\d{6}$/.test(code)) { setMessage(invalidFarmerCode); return; }
    verifying.current = true;
    if (!confirmation && emulatorSessionInfo) {
      try {
        const result = await verifyMobilePhoneOtp<Profile>({
          sessionInfo: emulatorSessionInfo,
          code,
          mode,
          ...(mode === 'signup' ? { displayName: name.trim() } : {}),
          ...(mode === 'activate' ? { activationCode: activationCode.trim().toLowerCase() } : {}),
          locale: session.locale,
        });
        if (!result.sessionToken) throw new Error('Missing mobile session token');
        await saveMobileSessionToken(result.sessionToken);
        const current = await api('/me');
        if (AppState.currentState !== 'background') updateProfile(current);
        setConnectionError(false);
        setChecking(false);
        setActivationCode('');
        setCode('');
        setEmulatorSessionInfo('');
        setSentPhone('');
        setResendAt(0);
        if (typeof router?.replace === 'function') {
          router.replace(resolveDefaultWorkspaceHref(current) as Href);
        }
        return;
      } finally {
        verifying.current = false;
      }
    }
    let verified = false;
    const fb = getNativeFirebase();
    try {
      const user = (await confirmation!.confirm(code))?.user;
      if (!user) throw new Error('Sign in failed');
      verified = true;
      await clearMobileSessionToken();
      if (mode === 'signup') {
        await api('/onboarding', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken: await user.getIdToken(true), displayName: name.trim(), locale: session.locale }),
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
      if (AppState.currentState !== 'background') updateProfile(current);
      setConnectionError(false);
      setChecking(false);
      setActivationCode('');
      setCode('');
      setConfirmation(null);
      setSentPhone('');
      setResendAt(0);
      if (typeof router?.replace === 'function') {
        router.replace(resolveDefaultWorkspaceHref(current) as Href);
      }
    } catch (error) {
      if (verified && fb) {
        setCode('');
        setConfirmation(null);
        await fb.signOut(fb.getAuth());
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
    await signOutMobileCompletely();
    updateProfile(null);
    setConnectionError(false);
    setPhone('');
    setEmail('');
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
  const uiLocale = profile?.locale ?? session.locale;

  return (
    <View style={styles.shell}>
      <ScrollView style={styles.scroll} contentContainerStyle={styles.page} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <View style={styles.heroCard}>
          <View style={styles.brandRow}>
            <View style={styles.markWrap}>
              <Image source={mark} style={styles.mark} resizeMode="contain" accessible={false} />
            </View>
            <View style={styles.flex}>
              <Text accessibilityRole="header" style={styles.heroTitle}>
                পালিতো · {profile ? 'My account' : 'Palito sign-in'}
              </Text>
              <Text style={styles.heroSub}>
                {profile ? roleLabel : 'প্রাণী স্বাস্থ্য, চিকিৎসা ও কৃষি আর্থিক প্ল্যাটফর্ম'}
              </Text>
            </View>
            {profile && avatar ? (
              <Image source={avatar} style={styles.avatar} resizeMode="cover" accessible={false} />
            ) : !profile ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t(uiLocale, 'ভাষা পরিবর্তন', 'Switch language')}
                onPress={() => void session.switchLocale(uiLocale === 'bn' ? 'en' : 'bn')}
                style={styles.heroLangBtn}
              >
                <Text style={styles.heroLangText}>
                  {uiLocale === 'bn' ? 'EN' : 'বাংলা'}
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={styles.surfaceCard}>
          {checking ? (
            <Text accessibilityRole="alert" style={styles.copy}>অপেক্ষা করুন · Checking sign-in…</Text>
          ) : profile ? (
            <>
              <Text style={styles.welcome}>
                {profile.locale === 'en' ? 'Welcome' : 'স্বাগতম'} · {profile.displayName}
              </Text>
              <View style={styles.linksGroup}>
                {(!roles.length || roles.includes('VET') || profile.features?.alerts || profile.features?.partnerships) && (
                  <Link style={styles.link} href="/care">
                    {t(uiLocale, 'খামার ও চিকিৎসা', 'Farm & Herd Care')}
                  </Link>
                )}
                {profile.features?.financeSandbox && (
                  <Link style={styles.link} href="/finance">
                    {financeStaff
                      ? t(uiLocale, 'ব্যাংক ও বীমা কর্মক্ষেত্র', 'Bank & Insurance Workspace')
                      : t(uiLocale, 'আর্থিক সেবা (স্যান্ডবক্স)', 'Financial Services (Sandbox)')}
                  </Link>
                )}
                {roles.includes('ADMIN') && (
                  <Link style={styles.link} href="/operations">
                    {t(uiLocale, 'প্রশাসন ড্যাশবোর্ড', 'Administration Dashboard')}
                  </Link>
                )}
                <Link style={styles.link} href="/inbox">
                  {t(uiLocale, 'বিজ্ঞপ্তি ও সহায়তা', 'Inbox & Support')}
                </Link>
                {!roles.length && (
                  <Link style={styles.link} href="/account-security">
                    Account security
                  </Link>
                )}
              </View>
              <ProfileSettings key={profile.userId} profile={profile} update={updateProfile} busy={busy} api={api} />
              <IdentityAction title="সাইন আউট · Sign out" disabled={busy} onPress={() => void act(logout)} />
            </>
          ) : connectionError ? (
            <>
              <Text accessibilityRole="alert" style={styles.copy}>
                সংযোগ হচ্ছে না · Unable to check your current session. Check your connection.
              </Text>
              <IdentityAction primary title="আবার চেষ্টা করুন · Retry connection" disabled={busy} onPress={() => setRestore(value => value + 1)} />
              <IdentityAction title="সাইন আউট · Sign out" disabled={busy} onPress={() => void act(logout)} />
            </>
          ) : (
            <>
              {/* Channel switcher: Phone OTP (+880) vs Free Email OTP (shared with Web) */}
              {(nativeFirebase || phoneBridgeAvailable) && emailOtpAvailable && !sentPhone && !emailChallengeId && (
                <View style={styles.channelRow}>
                  <View style={styles.flex}>
                    <IdentityAction
                      title={t(uiLocale, 'মোবাইল ওটিপি (+৮৮০)', 'Phone OTP (+880)')}
                      selected={authChannel === 'phone'}
                      disabled={busy}
                      onPress={() => selectChannel('phone')}
                    />
                  </View>
                  <View style={styles.flex}>
                    <IdentityAction
                      title={t(uiLocale, 'ইমেইল ওটিপি (ফ্রি)', 'Email OTP (Free)')}
                      selected={authChannel === 'email'}
                      disabled={busy}
                      onPress={() => selectChannel('email')}
                    />
                  </View>
                </View>
              )}

              {authChannel === 'email' ? (
                emailChallengeId ? (
                  <>
                    <Text style={styles.copy}>
                      {t(uiLocale, `${email} ঠিকানায় ৬-অঙ্কের কোড পাঠানো হয়েছে`, `6-digit code sent to ${email}`)}
                    </Text>
                    {emailNeedsName && (
                      <View style={styles.group}>
                        <Text style={styles.copy}>{t(uiLocale, 'আপনার পূর্ণ নাম', 'Your full name')}</Text>
                        <TextInput
                          style={styles.input}
                          accessibilityLabel="Name"
                          editable={!busy}
                          maxLength={120}
                          value={name}
                          onChangeText={setName}
                        />
                      </View>
                    )}
                    <View style={styles.group}>
                      <Text style={styles.copy}>{t(uiLocale, '৬-অঙ্কের যাচাইকরণ কোড', '6-digit verification code')}</Text>
                      <TextInput
                        style={styles.input}
                        accessibilityLabel="Email OTP code"
                        keyboardType="number-pad"
                        textContentType="oneTimeCode"
                        editable={!busy}
                        maxLength={6}
                        value={code}
                        onChangeText={value => setCode(asciiDigits(value))}
                      />
                    </View>
                    <IdentityAction
                      primary
                      title={t(uiLocale, 'যাচাই করে প্রবেশ করুন', 'Verify & Sign In')}
                      disabled={busy || code.length !== 6}
                      onPress={() => void act(verifyEmailOtp)}
                    />
                    <IdentityAction
                      title={t(uiLocale, 'আবার কোড পাঠান', 'Resend code')}
                      disabled={busy || waitForCode}
                      onPress={() => void act(sendEmailOtp)}
                    />
                    <IdentityAction
                      title={t(uiLocale, 'ইমেইল বদলান', 'Change email')}
                      disabled={busy}
                      onPress={() => {
                        setEmailChallengeId('');
                        setCode('');
                        setMessage('');
                      }}
                    />
                  </>
                ) : (
                  <>
                    <View style={styles.group}>
                      <Text style={styles.copy}>{t(uiLocale, 'ইমেইল ঠিকানা (বিনামূল্যে ওটিপি)', 'Email address (Free OTP — synced with Web)')}</Text>
                      <TextInput
                        style={styles.input}
                        accessibilityLabel="Email"
                        keyboardType="email-address"
                        autoCapitalize="none"
                        autoCorrect={false}
                        editable={!busy}
                        maxLength={254}
                        placeholder="farmer@example.com"
                        value={email}
                        onChangeText={setEmail}
                      />
                      <Text style={styles.hint}>
                        {t(
                          uiLocale,
                          'একই ইমেইল দিয়ে ওয়েব এবং মোবাইল উভয় জায়গায় সাইন ইন করুন।',
                          'Use the same email on both Mobile and Web for one shared account.',
                        )}
                      </Text>
                    </View>
                    <IdentityAction
                      primary
                      title={t(uiLocale, 'ইমেইলে কোড পাঠান', 'Send Email OTP')}
                      disabled={busy || waitForCode || !email.trim()}
                      onPress={() => void act(sendEmailOtp)}
                    />
                  </>
                )
              ) : sentPhone ? (
                <>
                  <Text style={styles.copy}>কোড পাঠানো হয়েছে · Code sent to {sentPhone}</Text>
                  <Text style={styles.copy}>কোড · Verification code</Text>
                  <TextInput
                    style={styles.input}
                    accessibilityLabel="Code"
                    keyboardType="number-pad"
                    textContentType="oneTimeCode"
                    editable={!busy}
                    maxLength={6}
                    value={code}
                    onChangeText={value => setCode(asciiDigits(value))}
                  />
                  <IdentityAction primary title="যাচাই করুন · Verify" disabled={busy || (!confirmation && !emulatorSessionInfo)} onPress={() => void act(verifyPhoneOtp)} />
                  <IdentityAction title="আবার কোড পাঠান · Resend code" disabled={busy || waitForCode} onPress={() => void act(sendPhoneOtp)} />
                  <IdentityAction title="নম্বর বদলান · Change phone number" disabled={busy} onPress={() => selectMode(mode)} />
                </>
              ) : (
                <>
                  <View style={styles.choices}>
                    <IdentityAction title="সাইন ইন · Sign in" disabled={busy} selected={mode === 'login'} onPress={() => selectMode('login')} />
                    <IdentityAction title="অ্যাকাউন্ট তৈরি করুন · Create account" disabled={busy} selected={mode === 'signup'} onPress={() => selectMode('signup')} />
                    <IdentityAction title="অ্যাকাউন্ট সক্রিয় করুন · Activate existing account" disabled={busy} selected={mode === 'activate'} onPress={() => selectMode('activate')} />
                  </View>
                  {mode === 'signup' && (
                    <View style={styles.group}>
                      <Text style={styles.copy}>নাম · Name</Text>
                      <TextInput style={styles.input} accessibilityLabel="Name" editable={!busy} maxLength={120} value={name} onChangeText={setName} />
                    </View>
                  )}
                  {mode === 'activate' && (
                    <View style={styles.group}>
                      <Text style={styles.copy}>অ্যাক্টিভেশন কোড · Activation code</Text>
                      <TextInput
                        style={styles.input}
                        accessibilityLabel="Activation code"
                        autoCapitalize="none"
                        autoCorrect={false}
                        secureTextEntry={!showActivationCode}
                        editable={!busy}
                        maxLength={64}
                        value={activationCode}
                        onChangeText={setActivationCode}
                      />
                      <Text style={styles.hint}>সহায়তা টিম থেকে প্রাপ্ত ৬৪ অক্ষরের কোড · 64-character support code.</Text>
                      <IdentityAction title={showActivationCode ? 'কোড লুকান · Hide code' : 'কোড দেখান · Show code'} disabled={busy} onPress={() => setShowActivationCode(open => !open)} />
                    </View>
                  )}
                  <View style={styles.group}>
                    <Text style={styles.copy}>ফোন · Phone (+880)</Text>
                    <TextInput style={styles.input} accessibilityLabel="Phone" keyboardType="phone-pad" maxLength={24} editable={!busy} value={phone} onChangeText={setPhone} />
                  </View>
                  <View style={styles.consent}>
                    <Text style={[styles.copy, styles.flex]}>যাচাইয়ের এসএমএস পেতে সম্মত · I agree to receive a verification SMS.</Text>
                    <Switch accessibilityLabel="SMS consent" disabled={busy} value={consent} onValueChange={setConsent} />
                  </View>
                  <IdentityAction
                    primary
                    title="কোড পাঠান · Send code"
                    disabled={busy || !consent || waitForCode || (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)}
                    onPress={() => void act(sendPhoneOtp)}
                  />
                </>
              )}
            </>
          )}
          {!checking && !profile && waitForCode && (
            <Text style={styles.copy}>এক মিনিট পর আবার কোড পাঠাতে পারবেন · You can resend one minute after the last code.</Text>
          )}
          {(busy || !!message) && (
            <Text accessibilityRole="alert" style={styles.statusBox}>
              {busy ? 'অপেক্ষা করুন · Please wait…' : message}
            </Text>
          )}
          {!checking && !profile && !busy && !sentPhone && !emailChallengeId && !connectionError && (
            <Link style={styles.link} href="/staff-identity">Staff invitation / MFA</Link>
          )}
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
  heroLangBtn: { minHeight: 36, paddingHorizontal: 12, borderRadius: radii.pill, backgroundColor: 'rgba(255,255,255,0.16)', borderWidth: 1, borderColor: 'rgba(255,255,255,0.32)', alignItems: 'center', justifyContent: 'center' },
  heroLangText: { fontSize: 12, fontWeight: '700', color: colors.surface },
  surfaceCard: { backgroundColor: colors.surface, borderRadius: radii.lg, borderWidth: 1, borderColor: colors.border, padding: spacing.md, gap: 12 },
  channelRow: { flexDirection: 'row', gap: 8 },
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
