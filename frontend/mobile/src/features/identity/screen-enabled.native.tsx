import { pushHandle, pushRegistrationStorage } from '../care/push-registration.native';
import { randomUUID } from 'expo-crypto';
import { Link, router, type Href } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Image, Pressable, ScrollView, StyleSheet, Text, TextInput, Switch, View } from 'react-native';
import { asciiDigits, CODE_RESEND_WAIT_MS, farmerPhone, invalidFarmerCode, invalidFarmerPhone, phoneVerificationMessage } from '@palito/shared/farmer-auth';
import { localizeText, t } from '@palito/shared/i18n';
import { resolveDefaultWorkspaceHref } from '@palito/shared/workspace-navigation';
import {
  formatLiveRoleLabel,
  resolveLiveRoleMeta,
} from '@palito/shared/workspace-presentation';
import type { Profile } from '@palito/shared/profile';

import { colors, radii, spacing } from '@/theme';
import {
  clearMobileSessionToken,
  firebaseRestEmailPasswordSignIn,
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

type Step = 'input' | 'phone-otp' | 'email-otp' | 'staff-free-mfa';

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
  const enabled = isMobileAuthEnabled();

  // Unified Web-synced auto-detect sign-in state
  const [step, setStep] = useState<Step>('input');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [usePassword, setUsePassword] = useState(false);

  const [authMethods, setAuthMethods] = useState({
    phoneOtp: true,
    emailOtp: true,
    staffFreeMfa: true,
    staffEmailMfa: true,
  });

  // Farmer phone signup / activation / OTP state
  const [mode, setMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [name, setName] = useState('');
  const [activationCode, setActivationCode] = useState('');
  const [showActivationCode, setShowActivationCode] = useState(false);
  const canActivate = /^[a-f0-9]{64}$/.test(activationCode.trim().toLowerCase());
  const [consent, setConsent] = useState(false);
  const [confirmation, setConfirmation] = useState<Awaited<
    ReturnType<FirebaseAuthLite['signInWithPhoneNumber']>
  > | null>(null);
  const [emulatorSessionInfo, setEmulatorSessionInfo] = useState('');
  const [sentPhone, setSentPhone] = useState('');

  // Email OTP state
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [emailChallengeId, setEmailChallengeId] = useState('');
  const [emailNeedsName, setEmailNeedsName] = useState(false);

  // Unified Staff Free MFA state (inside the same card, synced with Web)
  const [staffIdToken, setStaffIdToken] = useState('');
  const [staffFreeMethod, setStaffFreeMethod] = useState<'email' | 'totp'>('email');
  const [staffFreeChallengeId, setStaffFreeChallengeId] = useState('');
  const [staffEmailMfaAvailable, setStaffEmailMfaAvailable] = useState(true);
  const [staffTotpSetup, setStaffTotpSetup] = useState<{
    enrolled: boolean;
    secret?: string;
    otpauthUri?: string;
  } | null>(null);

  // Shared UI state
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const verifying = useRef(false);
  const inFlight = useRef(false);

  const [profile, setProfileState] = useState<Profile | null>(null);
  const [message, setMessage] = useState('');
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [restore, setRestore] = useState(0);

  const trimmed = identifier.trim();
  const isEmailInput = trimmed.includes('@');
  const isPhoneInput = !isEmailInput && trimmed.length > 0;

  useEffect(() => {
    if (!resendAt) return;
    const timer = setTimeout(() => setResendAt(0), Math.max(0, resendAt - Date.now()));
    return () => clearTimeout(timer);
  }, [resendAt]);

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
      phoneOtp?: boolean;
      emailOtp?: boolean;
      staffFreeMfa?: boolean;
      staffEmailMfa?: boolean;
    }>('/auth/methods')
      .then((data) => {
        if (!active || !data) return;
        setAuthMethods({
          phoneOtp: data.phoneOtp !== false,
          emailOtp: data.emailOtp !== false,
          staffFreeMfa: data.staffFreeMfa !== false,
          staffEmailMfa: data.staffEmailMfa !== false,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [enabled, checking, profile, connectionError]);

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

  function resetToInput(nextMode: typeof mode = mode) {
    if (nextMode !== mode) setActivationCode('');
    setMode(nextMode);
    setStep('input');
    setConfirmation(null);
    setEmulatorSessionInfo('');
    setSentPhone('');
    setEmailChallengeId('');
    setEmailNeedsName(false);
    setStaffIdToken('');
    setStaffFreeChallengeId('');
    setStaffTotpSetup(null);
    setCode('');
    setMessage('');
  }

  async function act(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setMessage('');
    const loc = session.locale;
    try {
      await work();
    } catch (error) {
      if (error instanceof MobileApiError && error.status === 403 && mode === 'activate') {
        setMessage(
          t(
            loc,
            'অ্যাক্টিভেশন যাচাই হয়নি। নিবন্ধিত ফোন ও অ্যাক্টিভেশন কোড পরীক্ষা করুন অথবা সহায়তায় যোগাযোগ করুন।',
            'Activation could not be verified. Check the registered phone and activation code, or contact support.',
          ),
        );
      } else if (
        error instanceof MobileApiError &&
        error.status === 403 &&
        isEmailInput &&
        !usePassword &&
        step === 'input'
      ) {
        setUsePassword(true);
        setMessage(
          t(
            loc,
            'এটি একটি স্টাফ / অফিস অ্যাকাউন্ট। আপনার পাসওয়ার্ড লিখে এমএফএ যাচাই সম্পন্ন করুন।',
            'This is a staff / organization account. Enter your password below to continue with MFA.',
          ),
        );
      } else if (error instanceof MobileApiError && error.status === 403) {
        setMessage(
          t(
            loc,
            'অ্যাকাউন্টে প্রবেশ করা যাচ্ছে না। নতুন হলে অ্যাকাউন্ট তৈরি করুন অথবা সহায়তায় যোগাযোগ করুন।',
            'Account not found or access denied. Create an account if you are new, or contact support.',
          ),
        );
      } else if (error instanceof MobileApiError && error.status === 409) {
        setMessage(
          t(
            loc,
            'অ্যাকাউন্ট যাচাইয়ে সহায়তার সাথে যোগাযোগ করুন।',
            'Contact support to verify your existing account.',
          ),
        );
      } else if (error instanceof MobileApiError && error.status === 404 && isPhoneInput) {
        setMessage(
          t(
            loc,
            'মোবাইল ফোন ওটিপি এন্ডপয়েন্ট পাওয়া যায়নি (HTTP 404)। ব্যাকএন্ড রিবিল্ড করে রিস্টার্ট করুন (start-palito.ps1) অথবা ইমেইল ওটিপি ব্যবহার করুন।',
            'Mobile phone OTP endpoint not found (HTTP 404). Rebuild and restart the backend server (start-palito.ps1) or use Email OTP.',
          ),
        );
      } else if (error instanceof MobileApiError && error.message) {
        setMessage(error.message);
      } else {
        const phoneErr = phoneVerificationMessage(error);
        setMessage(
          phoneErr
            ? localizeText(phoneErr, loc)
            : error instanceof Error && error.message
              ? error.message
              : t(
                  loc,
                  'সাইন ইন সম্পন্ন হয়নি। তথ্য পরীক্ষা করে আবার চেষ্টা করুন।',
                  'Sign-in failed. Check your details and try again.',
                ),
        );
      }
    } finally {
      inFlight.current = false; setBusy(false);
    }
  }

  // ---- Phone SMS OTP flow (Native Firebase or Expo Go Emulator Bridge) ----
  async function sendPhoneOtp() {
    if (!consent || (mode === 'activate' && !canActivate) || resendAt > Date.now()) return;
    const number = sentPhone || farmerPhone(trimmed);
    if (!number) {
      setMessage(localizeText(invalidFarmerPhone, session.locale));
      return;
    }
    const fb = getNativeFirebase();
    if (fb) {
      setConfirmation(await fb.signInWithPhoneNumber(fb.getAuth(), number));
      setEmulatorSessionInfo('');
      setSentPhone(number);
      setStep('phone-otp');
      setResendAt(Date.now() + CODE_RESEND_WAIT_MS);
      setCode('');
      return;
    }
    const res = await requestMobilePhoneOtp(number);
    setEmulatorSessionInfo(res.sessionInfo);
    setConfirmation(null);
    setSentPhone(number);
    setStep('phone-otp');
    setResendAt(Date.now() + (res.cooldownSeconds || 60) * 1000);
    setCode('');
    setMessage(
      t(
        session.locale,
        `${number} নম্বরে ৬-অঙ্কের কোড পাঠানো হয়েছে।`,
        `6-digit verification code sent to ${number}.`,
      ),
    );
  }

  async function verifyPhoneOtp() {
    if ((!confirmation && !emulatorSessionInfo) || (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)) return;
    if (!/^\d{6}$/.test(code)) {
      setMessage(localizeText(invalidFarmerCode, session.locale));
      return;
    }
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
        setStep('input');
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
      setStep('input');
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

  // ---- Email OTP flow (Farmers) ----
  async function sendEmailOtp() {
    if (resendAt > Date.now()) return;
    const cleanEmail = (verifiedEmail || trimmed).toLowerCase();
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
    setVerifiedEmail(cleanEmail);
    setEmailChallengeId(res.challengeId);
    setEmailNeedsName(res.requiresRegistration);
    setStep('email-otp');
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
      setMessage(localizeText(invalidFarmerCode, session.locale));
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
            email: verifiedEmail,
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
      setStep('input');
      setResendAt(0);
      if (typeof router?.replace === 'function') {
        router.replace(resolveDefaultWorkspaceHref(current) as Href);
      }
    } finally {
      verifying.current = false;
    }
  }

  // ---- Unified Staff Email + Password + Free MFA flow (inside the same card!) ----
  async function startStaffPasswordSignIn() {
    const cleanEmail = trimmed.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setMessage(t(session.locale, 'সঠিক ইমেইল ঠিকানা লিখুন।', 'Enter a valid email address.'));
      return;
    }
    if (!password) {
      setMessage(t(session.locale, 'পাসওয়ার্ড লিখুন।', 'Enter your password.'));
      return;
    }
    const signed = await firebaseRestEmailPasswordSignIn(cleanEmail, password);
    setVerifiedEmail(cleanEmail);
    const status = await mobilePublicRequest<{
      totpEnrolled: boolean;
      emailOtpAvailable: boolean;
    }>('/auth/staff-mfa/status', {
      method: 'POST',
      body: JSON.stringify({ idToken: signed.idToken }),
    });
    setStaffIdToken(signed.idToken);
    setStaffEmailMfaAvailable(status.emailOtpAvailable);
    setStep('staff-free-mfa');
    setCode('');
    if (status.totpEnrolled) {
      setStaffFreeMethod('totp');
      setStaffTotpSetup({ enrolled: true });
      setMessage(
        t(
          session.locale,
          'অথেনটিকেটর অ্যাপ থেকে ৬-অঙ্কের কোড লিখুন।',
          'Enter the 6-digit code from your Authenticator app.',
        ),
      );
    } else if (status.emailOtpAvailable) {
      setStaffFreeMethod('email');
      setMessage(
        t(
          session.locale,
          'পাসওয়ার্ড যাচাই হয়েছে। ইমেইল কোড বা অথেনটিকেটর অ্যাপ দিয়ে সম্পূর্ণ করুন।',
          'Password verified. Complete sign-in with Email OTP or Authenticator App.',
        ),
      );
    } else {
      setStaffFreeMethod('totp');
      setMessage(
        t(
          session.locale,
          'পাসওয়ার্ড যাচাই হয়েছে। অথেনটিকেটর অ্যাপ সেট আপ করুন।',
          'Password verified. Set up your Authenticator app below.',
        ),
      );
    }
  }

  async function requestStaffEmailMfa() {
    const res = await mobilePublicRequest<{ challengeId: string }>(
      '/auth/staff-mfa/email/request',
      {
        method: 'POST',
        body: JSON.stringify({ idToken: staffIdToken, locale: session.locale }),
      },
    );
    setStaffFreeChallengeId(res.challengeId);
    setCode('');
    setMessage(
      t(
        session.locale,
        `${verifiedEmail} ঠিকানায় ৬-অঙ্কের কোড পাঠানো হয়েছে।`,
        `A 6-digit code was sent to ${verifiedEmail}.`,
      ),
    );
  }

  async function setupStaffTotp() {
    const res = await mobilePublicRequest<{
      enrolled: boolean;
      secret?: string;
      otpauthUri?: string;
    }>('/auth/staff-mfa/totp/setup', {
      method: 'POST',
      body: JSON.stringify({ idToken: staffIdToken }),
    });
    setStaffTotpSetup(res);
    setCode('');
    setMessage(
      res.enrolled
        ? t(session.locale, 'অথেনটিকেটর অ্যাপ থেকে ৬-অঙ্কের কোড লিখুন।', 'Enter the 6-digit code from your Authenticator app.')
        : t(session.locale, 'নিচের কী-টি Google Authenticator বা Authy-তে যোগ করে ৬-অঙ্কের কোড লিখুন।', 'Add this key to Google Authenticator or Authy, then enter the 6-digit code.'),
    );
  }

  async function verifyStaffFreeMfa() {
    if (!/^\d{6}$/.test(code)) {
      setMessage(localizeText(invalidFarmerCode, session.locale));
      return;
    }
    verifying.current = true;
    try {
      const endpoint =
        staffFreeMethod === 'email'
          ? '/auth/staff-mfa/email/verify'
          : '/auth/staff-mfa/totp/verify';
      const body =
        staffFreeMethod === 'email'
          ? { idToken: staffIdToken, challengeId: staffFreeChallengeId, code }
          : { idToken: staffIdToken, code };
      const result = await mobilePublicRequest<Profile & { sessionToken?: string }>(
        endpoint,
        {
          method: 'POST',
          body: JSON.stringify(body),
        },
      );
      if (!result.sessionToken) throw new Error('Missing mobile session token');
      await saveMobileSessionToken(result.sessionToken);
      const current = await api('/me');
      if (AppState.currentState !== 'background') updateProfile(current);
      setConnectionError(false);
      setChecking(false);
      setStaffIdToken('');
      setPassword('');
      setCode('');
      setStep('input');
      if (typeof router?.replace === 'function') {
        router.replace(resolveDefaultWorkspaceHref(current) as Href);
      }
    } finally {
      verifying.current = false;
    }
  }

  function handlePrimarySubmit() {
    if (isEmailInput) {
      if (usePassword || !authMethods.emailOtp) {
        void act(startStaffPasswordSignIn);
      } else {
        void act(sendEmailOtp);
      }
      return;
    }
    void act(sendPhoneOtp);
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
    setIdentifier('');
    setPassword('');
    setUsePassword(false);
    setName('');
    setConsent(false);
    resetToInput('login');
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
                {profile
                  ? roleLabel
                  : t(
                      uiLocale,
                      'প্রাণী স্বাস্থ্য, চিকিৎসা ও কৃষি আর্থিক প্ল্যাটফর্ম',
                      'Livestock health, veterinary care & agri-finance',
                    )}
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
          ) : step === 'input' ? (
            /* STEP 1: UNIFIED AUTO-DETECT MOBILE OR EMAIL INPUT (Synced with Web) */
            <>
              <View style={styles.group}>
                <Text style={styles.sectionTitle}>
                  {mode === 'signup'
                    ? t(uiLocale, 'নতুন অ্যাকাউন্ট তৈরি করুন', 'Create your account')
                    : mode === 'activate'
                      ? t(uiLocale, 'অ্যাকাউন্ট সক্রিয় করুন', 'Activate existing account')
                      : t(uiLocale, 'পালিতোতে সাইন ইন করুন', 'Sign in to Palito')}
                </Text>
                <Text style={styles.hint}>
                  {t(
                    uiLocale,
                    'শুরু করতে আপনার মোবাইল নম্বর (+৮৮০) অথবা ইমেইল লিখুন।',
                    'Enter your mobile number (+880) or email address to continue.',
                  )}
                </Text>
              </View>

              {!isEmailInput && mode === 'signup' && (
                <View style={styles.group}>
                  <Text style={styles.copy}>{t(uiLocale, 'আপনার পূর্ণ নাম', 'Full name')}</Text>
                  <TextInput
                    style={styles.input}
                    accessibilityLabel="Name"
                    editable={!busy}
                    maxLength={120}
                    placeholder={t(uiLocale, 'যেমন: করিম মিয়া', 'e.g. Rahim Mia')}
                    placeholderTextColor={colors.muted}
                    value={name}
                    onChangeText={setName}
                  />
                </View>
              )}

              {!isEmailInput && mode === 'activate' && (
                <View style={styles.group}>
                  <Text style={styles.copy}>{t(uiLocale, 'অ্যাক্টিভেশন কোড', 'Activation code')}</Text>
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
                  <Text style={styles.hint}>
                    {t(
                      uiLocale,
                      'সহায়তা টিম থেকে প্রাপ্ত ৬৪ অক্ষরের কোড।',
                      '64-character support code from Palito support.',
                    )}
                  </Text>
                  <IdentityAction
                    title={showActivationCode ? t(uiLocale, 'কোড লুকান', 'Hide code') : t(uiLocale, 'কোড দেখান', 'Show code')}
                    disabled={busy}
                    onPress={() => setShowActivationCode(open => !open)}
                  />
                </View>
              )}

              <View style={styles.group}>
                <Text style={styles.copy}>
                  {t(uiLocale, 'মোবাইল নম্বর অথবা ইমেইল', 'Mobile number or Email')}
                </Text>
                <TextInput
                  style={styles.input}
                  accessibilityLabel="Mobile number or Email"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="username"
                  editable={!busy}
                  maxLength={254}
                  placeholder={t(
                    uiLocale,
                    '017XXXXXXXX অথবা name@example.com',
                    '+88017XXXXXXXX or name@example.com',
                  )}
                  placeholderTextColor={colors.muted}
                  value={identifier}
                  onChangeText={(next) => {
                    setIdentifier(next);
                    if (!next.includes('@')) {
                      setUsePassword(false);
                      setPassword('');
                    }
                  }}
                />
                {isPhoneInput && (
                  <Text style={styles.detectedPill}>
                    {t(uiLocale, 'মোবাইল ওটিপি (+৮৮০) শনাক্ত হয়েছে', 'Mobile Phone OTP (+880) detected')}
                  </Text>
                )}
                {isEmailInput && (
                  <Text style={styles.detectedPill}>
                    {usePassword || !authMethods.emailOtp
                      ? t(uiLocale, 'স্টাফ / অফিস পাসওয়ার্ড + এমএফএ', 'Staff / Organization Password + MFA')
                      : t(uiLocale, 'বিনামূল্যে ইমেইল ওটিপি শনাক্ত হয়েছে', 'Free Email OTP detected')}
                  </Text>
                )}
              </View>

              {/* Auto-revealed Password field for Email + Password (Staff / Organization) */}
              {isEmailInput && (usePassword || !authMethods.emailOtp) && (
                <View style={styles.group}>
                  <Text style={styles.copy}>{t(uiLocale, 'পাসওয়ার্ড', 'Password')}</Text>
                  <TextInput
                    style={styles.input}
                    accessibilityLabel="Password"
                    secureTextEntry
                    autoCapitalize="none"
                    autoCorrect={false}
                    editable={!busy}
                    maxLength={128}
                    value={password}
                    onChangeText={setPassword}
                  />
                </View>
              )}

              {/* Auto-revealed SMS consent when typing a Bangladesh mobile number */}
              {!isEmailInput && (isPhoneInput || mode !== 'login') && (
                <View style={styles.consent}>
                  <Text style={[styles.copy, styles.flex]}>
                    {t(
                      uiLocale,
                      'যাচাইয়ের এসএমএস পেতে আমি সম্মত।',
                      'I agree to receive a verification SMS.',
                    )}
                  </Text>
                  <Switch accessibilityLabel="SMS consent" disabled={busy} value={consent} onValueChange={setConsent} />
                </View>
              )}

              <IdentityAction
                primary
                title={
                  isEmailInput
                    ? usePassword || !authMethods.emailOtp
                      ? t(uiLocale, 'পাসওয়ার্ড দিয়ে এগিয়ে যান', 'Sign in with password')
                      : t(uiLocale, 'ইমেইলে কোড পাঠান', 'Send Email OTP')
                    : t(uiLocale, 'কোড পাঠান · Send code', 'Send code')
                }
                disabled={
                  busy ||
                  !trimmed ||
                  (!isEmailInput &&
                    (!consent ||
                      waitForCode ||
                      (mode === 'signup' && !name.trim()) ||
                      (mode === 'activate' && !canActivate))) ||
                  (isEmailInput &&
                    (usePassword || !authMethods.emailOtp) &&
                    !password) ||
                  (isEmailInput && !usePassword && authMethods.emailOtp && waitForCode)
                }
                onPress={handlePrimarySubmit}
              />

              {/* Contextual inline toggle for Email: OTP <-> Staff Password */}
              {isEmailInput && authMethods.emailOtp && (
                <Pressable
                  accessibilityRole="button"
                  disabled={busy}
                  onPress={() => {
                    setUsePassword((prev) => !prev);
                    setPassword('');
                    setMessage('');
                  }}
                  style={styles.textLinkBtn}
                >
                  <Text style={styles.textLinkPrimary}>
                    {usePassword
                      ? t(uiLocale, 'বিনামূল্যে ৬-অঙ্কের ইমেইল কোড দিয়ে সাইন ইন করুন', 'Use 6-digit Email OTP instead')
                      : t(uiLocale, 'পাসওয়ার্ড দিয়ে সাইন ইন করুন (অফিস / স্টাফ অ্যাকাউন্ট)', 'Sign in with password (Staff / Organization)')}
                  </Text>
                </Pressable>
              )}

              {/* Subtle helper links for Farmer Phone Signup / Activation */}
              {!isEmailInput && (
                <View style={styles.helperRow}>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => resetToInput(mode === 'signup' ? 'login' : 'signup')}
                    style={styles.helperBtn}
                  >
                    <Text style={styles.textLinkPrimary}>
                      {mode === 'signup'
                        ? t(uiLocale, 'আগে থেকেই অ্যাকাউন্ট আছে? সাইন ইন', 'Already have an account? Sign in')
                        : t(uiLocale, 'নতুন ব্যবহারকারী? অ্যাকাউন্ট তৈরি করুন', 'Create account')}
                    </Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    disabled={busy}
                    onPress={() => resetToInput(mode === 'activate' ? 'login' : 'activate')}
                    style={styles.helperBtn}
                  >
                    <Text style={styles.textLinkMuted}>
                      {mode === 'activate'
                        ? t(uiLocale, 'সাধারণ সাইন ইন', 'Back to sign in')
                        : t(uiLocale, 'অ্যাক্টিভেশন কোড আছে?', 'Activate existing account')}
                    </Text>
                  </Pressable>
                </View>
              )}
            </>
          ) : step === 'phone-otp' ? (
            /* STEP 2A: PHONE OTP VERIFICATION */
            <>
              <Text style={styles.copy}>কোড পাঠানো হয়েছে · Code sent to {sentPhone}</Text>
              <View style={styles.group}>
                <Text style={styles.copy}>{t(uiLocale, '৬-অঙ্কের যাচাইকরণ কোড', '6-digit verification code')}</Text>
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
              </View>
              <IdentityAction
                primary
                title="যাচাই করুন · Verify"
                disabled={busy || (!confirmation && !emulatorSessionInfo)}
                onPress={() => void act(verifyPhoneOtp)}
              />
              <IdentityAction
                title="আবার কোড পাঠান · Resend code"
                disabled={busy || waitForCode}
                onPress={() => void act(sendPhoneOtp)}
              />
              <IdentityAction
                title="নম্বর বদলান · Change phone number"
                disabled={busy}
                onPress={() => resetToInput(mode)}
              />
            </>
          ) : step === 'email-otp' ? (
            /* STEP 2B: EMAIL OTP VERIFICATION */
            <>
              <Text style={styles.copy}>
                {t(uiLocale, `${verifiedEmail} ঠিকানায় ৬-অঙ্কের কোড পাঠানো হয়েছে`, `6-digit code sent to ${verifiedEmail}`)}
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
                onPress={() => resetToInput('login')}
              />
            </>
          ) : (
            /* STEP 2C: STAFF FREE MFA (EMAIL OTP / AUTHENTICATOR APP) */
            <>
              <Text style={styles.sectionTitle}>
                {t(uiLocale, 'দ্বিতীয় ধাপ যাচাই (এমএফএ)', 'Complete Staff MFA')}
              </Text>
              <Text style={styles.hint}>{verifiedEmail}</Text>
              <View style={styles.channelRow}>
                {staffEmailMfaAvailable && (
                  <View style={styles.flex}>
                    <IdentityAction
                      title={t(uiLocale, 'ইমেইল ওটিপি', 'Email OTP')}
                      selected={staffFreeMethod === 'email'}
                      disabled={busy}
                      onPress={() => {
                        setStaffFreeMethod('email');
                        setCode('');
                      }}
                    />
                  </View>
                )}
                <View style={styles.flex}>
                  <IdentityAction
                    title={t(uiLocale, 'অথেনটিকেটর', 'Authenticator')}
                    selected={staffFreeMethod === 'totp'}
                    disabled={busy}
                    onPress={() => {
                      setStaffFreeMethod('totp');
                      setCode('');
                    }}
                  />
                </View>
              </View>

              {staffFreeMethod === 'email' && !staffFreeChallengeId && (
                <IdentityAction
                  primary
                  title={t(uiLocale, 'ইমেইলে ৬-অঙ্কের কোড পাঠান', 'Send 6-Digit Email Code')}
                  disabled={busy}
                  onPress={() => void act(requestStaffEmailMfa)}
                />
              )}

              {staffFreeMethod === 'totp' && !staffTotpSetup && (
                <IdentityAction
                  primary
                  title={t(uiLocale, 'অথেনটিকেটর অ্যাপ সেট আপ / যাচাই করুন', 'Set Up / Verify Authenticator')}
                  disabled={busy}
                  onPress={() => void act(setupStaffTotp)}
                />
              )}

              {staffFreeMethod === 'totp' &&
                staffTotpSetup &&
                !staffTotpSetup.enrolled &&
                staffTotpSetup.secret && (
                  <View style={styles.secretBox}>
                    <Text style={styles.hint}>
                      {t(uiLocale, 'সেটআপ কী (Google Authenticator / Authy):', 'Setup key (Google Authenticator / Authy):')}
                    </Text>
                    <Text selectable style={styles.secretCode}>
                      {staffTotpSetup.secret}
                    </Text>
                  </View>
                )}

              {((staffFreeMethod === 'email' && !!staffFreeChallengeId) ||
                (staffFreeMethod === 'totp' && !!staffTotpSetup)) && (
                <>
                  <View style={styles.group}>
                    <Text style={styles.copy}>{t(uiLocale, '৬-অঙ্কের কোড', '6-digit code')}</Text>
                    <TextInput
                      style={styles.input}
                      accessibilityLabel="Staff MFA code"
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
                    title={t(uiLocale, 'যাচাই করে প্রবেশ করুন', 'Verify & Enter Workspace')}
                    disabled={busy || code.length !== 6}
                    onPress={() => void act(verifyStaffFreeMfa)}
                  />
                </>
              )}

              <IdentityAction
                title={t(uiLocale, 'অন্য অ্যাকাউন্ট ব্যবহার করুন', 'Use another account')}
                disabled={busy}
                onPress={() => resetToInput('login')}
              />
            </>
          )}

          {!checking && !profile && waitForCode && (
            <Text style={styles.hint}>
              {t(
                uiLocale,
                'এক মিনিট পর আবার কোড পাঠাতে পারবেন।',
                'You can resend one minute after the last code.',
              )}
            </Text>
          )}
          {(busy || !!message) && (
            <Text accessibilityRole="alert" style={styles.statusBox}>
              {busy ? t(uiLocale, 'অপেক্ষা করুন…', 'Please wait…') : message}
            </Text>
          )}
          {!checking && !profile && !busy && step === 'input' && !connectionError && (
            <Link style={styles.link} href="/staff-identity">
              {t(uiLocale, 'স্টাফ আমন্ত্রণ বা পাসওয়ার্ড রিসেট?', 'Staff invitation or password reset?')}
            </Link>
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
  sectionTitle: { fontSize: 18, fontWeight: '700', color: colors.brandDeep },
  channelRow: { flexDirection: 'row', gap: 8 },
  welcome: { fontSize: 18, fontWeight: '700', color: colors.brandDeep },
  linksGroup: { gap: 8 },
  group: { gap: 6 },
  copy: { fontSize: 15, color: colors.text },
  hint: { fontSize: 12, color: colors.muted },
  detectedPill: { fontSize: 12, fontWeight: '600', color: colors.brandDark },
  statusBox: { fontSize: 14, color: colors.brandDeep, backgroundColor: colors.brandPale, borderRadius: radii.md, padding: 12, borderWidth: 1, borderColor: '#D8E9DE' },
  secretBox: { gap: 6, backgroundColor: colors.brandPale, borderRadius: radii.md, padding: 12, borderWidth: 1, borderColor: '#D8E9DE' },
  secretCode: { fontSize: 13, fontWeight: '700', color: colors.brandDeep },
  input: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radii.md, padding: 12, color: colors.text, fontSize: 16, backgroundColor: colors.background },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48 },
  helperRow: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', gap: 8, paddingTop: 6, borderTopWidth: 1, borderTopColor: colors.border },
  helperBtn: { minHeight: 36, justifyContent: 'center', paddingVertical: 4 },
  textLinkBtn: { minHeight: 40, justifyContent: 'center', alignItems: 'center', paddingVertical: 4 },
  textLinkPrimary: { fontSize: 13, fontWeight: '700', color: colors.brandDark },
  textLinkMuted: { fontSize: 13, fontWeight: '600', color: colors.muted },
  flex: { flex: 1 },
  link: { minHeight: 48, padding: 14, borderRadius: radii.md, backgroundColor: colors.brandPale, borderWidth: 1, borderColor: '#D8E9DE', fontSize: 15, color: colors.brandDeep, fontWeight: '600' },
});
