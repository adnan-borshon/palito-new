import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { CareFailure, type CareRequest, type CareTransport } from '@palito/shared/care';

const SECURE_TOKEN_KEY = 'palito_mobile_session_token_v1';
let memoryToken: string | null = null;
let loadedFromStore = false;
let cachedApiOriginRaw: string | undefined;
let cachedApiOriginValue: string | null = null;

export function peekMobileSessionToken(): string | null {
  return memoryToken;
}

const listeners = new Set<() => void>();

export function subscribeMobileToken(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function notifyTokenChanged() {
  for (const listener of listeners) listener();
}

export function isMobileAuthEnabled(): boolean {
  return (
    process.env.EXPO_PUBLIC_MOBILE_AUTH_ENABLED === 'true' ||
    process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED === 'true'
  );
}

export function isNativeFirebaseEnabled(): boolean {
  return process.env.EXPO_PUBLIC_FIREBASE_NATIVE_ENABLED === 'true';
}

function isDevPrivateHost(hostname: string): boolean {
  const lower = hostname.toLowerCase();
  if (['localhost', '127.0.0.1', '10.0.2.2', '[::1]'].includes(lower)) return true;
  if (/^192\.168\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
  if (/^10\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\.\d{1,3}\.\d{1,3}$/.test(lower)) return true;
  return false;
}

export function resolveMobileApiOrigin(): string {
  const raw = process.env.EXPO_PUBLIC_PALITO_API_ORIGIN?.trim();
  if (!raw) throw new Error('Configure HTTPS API');
  if (cachedApiOriginRaw === raw && cachedApiOriginValue) {
    return cachedApiOriginValue;
  }
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error('Configure HTTPS API');
  }
  if (url.origin !== raw) throw new Error('Configure HTTPS API');

  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;
  if (url.protocol === 'https:') {
    cachedApiOriginRaw = raw;
    cachedApiOriginValue = url.origin;
    return url.origin;
  }
  if (
    url.protocol === 'http:' &&
    isDev &&
    process.env.EXPO_PUBLIC_MOBILE_AUTH_ENABLED === 'true' &&
    isDevPrivateHost(url.hostname)
  ) {
    if (
      Platform.OS === 'android' &&
      (url.hostname === '127.0.0.1' || url.hostname === 'localhost')
    ) {
      url.hostname = '10.0.2.2';
    }
    cachedApiOriginRaw = raw;
    cachedApiOriginValue = url.origin;
    return url.origin;
  }
  throw new Error('Configure HTTPS API');
}

export async function readMobileSessionToken(): Promise<string | null> {
  if (loadedFromStore) return memoryToken;
  try {
    const stored = await SecureStore.getItemAsync(SECURE_TOKEN_KEY);
    memoryToken = stored && stored.trim() ? stored : null;
  } catch {
    // Jest or non-native environment without native SecureStore
  }
  loadedFromStore = true;
  return memoryToken;
}

export async function saveMobileSessionToken(token: string): Promise<void> {
  memoryToken = token;
  loadedFromStore = true;
  try {
    await SecureStore.setItemAsync(SECURE_TOKEN_KEY, token);
  } catch {
    // In-memory fallback in non-native test environments
  }
  notifyTokenChanged();
}

export async function clearMobileSessionToken(): Promise<void> {
  memoryToken = null;
  loadedFromStore = true;
  try {
    await SecureStore.deleteItemAsync(SECURE_TOKEN_KEY);
  } catch {
    // Ignore when unavailable in test environments
  }
  notifyTokenChanged();
}

export function resetMobileSessionMemoryForTests(): void {
  memoryToken = null;
  loadedFromStore = false;
  cachedApiOriginRaw = undefined;
  cachedApiOriginValue = null;
}

interface NativeFirebaseAuthModule {
  getAuth: () => {
    currentUser: {
      uid: string;
      getIdToken: (forceRefresh?: boolean) => Promise<string>;
    } | null;
  };
  signOut: (auth: unknown) => Promise<void>;
}

function tryGetNativeFirebaseAuth(): NativeFirebaseAuthModule | null {
  if (!isNativeFirebaseEnabled()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('@react-native-firebase/auth') as NativeFirebaseAuthModule;
  } catch {
    return null;
  }
}

export async function resolveMobileBearer(forceRefresh = false): Promise<{
  token: string;
  source: 'server' | 'firebase';
  firebaseUid?: string;
} | null> {
  const serverToken = await readMobileSessionToken();
  if (serverToken) {
    return { token: serverToken, source: 'server' };
  }
  const fb = tryGetNativeFirebaseAuth();
  const user = fb?.getAuth()?.currentUser;
  if (!user) return null;
  const idToken = await user.getIdToken(forceRefresh);
  return { token: idToken, source: 'firebase', firebaseUid: user.uid };
}

export class MobileApiError extends Error {
  constructor(
    readonly status: number,
    message = 'Request failed',
  ) {
    super(message);
  }
}

function friendlyHttpMessage(status: number, rawMessage?: string): string {
  const clean = rawMessage?.trim();
  if (
    clean &&
    !/^(Cannot (GET|POST|PATCH|PUT|DELETE)\b|HTTP \d+|Internal server error|Not Found)$/i.test(
      clean,
    )
  ) {
    return clean;
  }
  if (status === 401) return 'Please sign in again.';
  if (status === 403) return 'You do not have permission for this action.';
  if (status === 404) return 'This service is temporarily unavailable. Please try again later.';
  if (status === 409) return 'This information changed recently. Please refresh and try again.';
  if (status === 429) return 'Too many attempts. Please wait a moment and try again.';
  if (status >= 500) return 'Palito is temporarily unavailable. Please try again shortly.';
  return 'Something went wrong. Please try again.';
}

export async function mobilePublicRequest<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const origin = resolveMobileApiOrigin();
  const response = await fetch(`${origin}/api/v1${path}`, {
    ...init,
    headers: {
      'X-Palito-Client': 'mobile',
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers as Record<string, string> | undefined),
    },
  });
  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      message?: string | string[];
    } | null;
    const msg = Array.isArray(payload?.message)
      ? payload.message[0]
      : payload?.message;
    throw new MobileApiError(
      response.status,
      friendlyHttpMessage(response.status, msg),
    );
  }
  return (await response.json()) as T;
}

export async function mobileAuthedRequest<T = unknown>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  const origin = resolveMobileApiOrigin();
  const cred = await resolveMobileBearer(init.method !== undefined && init.method !== 'GET');
  if (!cred) throw new MobileApiError(401, 'Please sign in');

  const response = await fetch(`${origin}/api/v1${path}`, {
    ...init,
    headers: {
      'X-Palito-Client': 'mobile',
      Authorization: `Bearer ${cred.token}`,
      ...(init.headers as Record<string, string> | undefined),
    },
  });

  if (cred.source === 'firebase') {
    const fb = tryGetNativeFirebaseAuth();
    if (fb?.getAuth()?.currentUser?.uid !== cred.firebaseUid) {
      throw new MobileApiError(401, 'Session changed');
    }
  }

  if (response.status === 401 && cred.source === 'server') {
    await clearMobileSessionToken();
  }

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as {
      message?: string | string[];
    } | null;
    const msg = Array.isArray(payload?.message)
      ? payload.message[0]
      : payload?.message;
    throw new MobileApiError(
      response.status,
      friendlyHttpMessage(response.status, msg),
    );
  }
  return (await response.json()) as T;
}

export const mobileCareTransport: CareTransport = async <T,>(
  path: string,
  r: CareRequest = {},
) => {
  const origin = resolveMobileApiOrigin();
  const cred = await resolveMobileBearer(false);
  if (!cred) throw new CareFailure(401);

  const headers: Record<string, string> = {
    Authorization: `Bearer ${cred.token}`,
  };
  if (cred.source === 'server') headers['X-Palito-Client'] = 'mobile';
  if (r.body !== undefined) headers['Content-Type'] = 'application/json';
  if (r.contentType) headers['Content-Type'] = r.contentType;
  if (r.key) headers['Idempotency-Key'] = r.key;
  if (r.version !== undefined) headers['If-Match'] = String(r.version);

  const response = await fetch(`${origin}/api/v1${path}`, {
    method: r.method ?? 'GET',
    signal: r.signal,
    headers,
    body: r.raw ?? (r.body === undefined ? undefined : JSON.stringify(r.body)),
  });

  if (cred.source === 'firebase') {
    const fb = tryGetNativeFirebaseAuth();
    if (fb?.getAuth()?.currentUser?.uid !== cred.firebaseUid) {
      throw new CareFailure(401);
    }
  }
  if (response.status === 401 && cred.source === 'server') {
    await clearMobileSessionToken();
  }
  if (!response.ok) {
    let detail: string | undefined;
    try {
      const payload = (await response.json()) as {
        error?: { message?: string };
        message?: string | string[];
      } | null;
      const rawMsg = payload?.error?.message ?? (Array.isArray(payload?.message) ? payload.message[0] : payload?.message);
      if (typeof rawMsg === 'string' && rawMsg.trim()) detail = rawMsg.trim();
    } catch {
      // Ignore non-JSON error bodies
    }
    throw new CareFailure(response.status, detail);
  }
  return (r.binary ? await response.arrayBuffer() : await response.json()) as T;
};

/**
 * Signs in with Firebase Email+Password via backend emulator bridge (when in local
 * emulator mode so physical phones on LAN don't need direct port 9099 access) or
 * official Identity Toolkit REST API.
 */
export async function firebaseRestEmailPasswordSignIn(
  email: string,
  password: string,
): Promise<{ idToken: string; email: string; localId: string }> {
  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY?.trim();
  const emulatorHost = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST?.trim();
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

  if (emulatorHost && isDev) {
    try {
      return await mobilePublicRequest<{
        idToken: string;
        email: string;
        localId: string;
      }>('/auth/staff-mfa/password-login', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
    } catch (error) {
      if (
        error instanceof MobileApiError &&
        [401, 403, 400].includes(error.status)
      ) {
        throw new Error(error.message);
      }
      // Fall through to direct emulator REST if bridge is unavailable
    }
  }

  let endpoint: string;
  if (emulatorHost && isDev) {
    const emuUrl = new URL(
      emulatorHost.startsWith('http') ? emulatorHost : `http://${emulatorHost}`,
    );
    if (
      Platform.OS === 'android' &&
      (emuUrl.hostname === '127.0.0.1' || emuUrl.hostname === 'localhost')
    ) {
      emuUrl.hostname = '10.0.2.2';
    }
    endpoint = `${emuUrl.origin}/identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey || 'synthetic-emulator-key')}`;
  } else {
    if (!apiKey) {
      throw new Error('Staff sign-in is temporarily unavailable. Please try again later.');
    }
    endpoint = `https://identitytoolkit.googleapis.com/v1/accounts:signInWithPassword?key=${encodeURIComponent(apiKey)}`;
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: email.trim(),
      password,
      returnSecureToken: true,
    }),
  });
  const data = (await res.json().catch(() => null)) as {
    idToken?: string;
    email?: string;
    localId?: string;
    error?: { message?: string };
  } | null;
  if (!res.ok || !data?.idToken) {
    const code = data?.error?.message ?? 'INVALID_LOGIN_CREDENTIALS';
    if (code.includes('MFA') || code.includes('MULTI_FACTOR')) {
      throw new Error(
        'This account requires SMS verification. Please use the SMS verification option.',
      );
    }
    throw new Error('Invalid staff email or password.');
  }
  return {
    idToken: data.idToken,
    email: data.email ?? email.trim(),
    localId: data.localId ?? '',
  };
}

export async function firebaseRestEmailPasswordSignUp(
  email: string,
  password: string,
): Promise<{ idToken: string; email: string; localId: string }> {
  const apiKey = process.env.EXPO_PUBLIC_FIREBASE_API_KEY?.trim();
  const emulatorHost = process.env.EXPO_PUBLIC_FIREBASE_AUTH_EMULATOR_HOST?.trim();
  const isDev = typeof __DEV__ !== 'undefined' && __DEV__;

  if (emulatorHost && isDev) {
    try {
      return await mobilePublicRequest<{
        idToken: string;
        email: string;
        localId: string;
      }>('/auth/staff-mfa/password-create', {
        method: 'POST',
        body: JSON.stringify({ email: email.trim().toLowerCase(), password }),
      });
    } catch (error) {
      if (error instanceof MobileApiError && error.status === 400) {
        throw new Error(error.message);
      }
    }
  }

  const endpoint =
    emulatorHost && isDev
      ? `${(emulatorHost.startsWith('http') ? emulatorHost : `http://${emulatorHost}`).replace(/\/+$/, '')}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(apiKey || 'synthetic-emulator-key')}`
      : `https://identitytoolkit.googleapis.com/v1/accounts:signUp?key=${encodeURIComponent(apiKey ?? '')}`;
  if (!emulatorHost && !apiKey) {
    throw new Error('Account setup is temporarily unavailable. Please try again later.');
  }
  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: email.trim().toLowerCase(),
      password,
      returnSecureToken: true,
    }),
  });
  const data = (await res.json().catch(() => null)) as {
    idToken?: string;
    email?: string;
    localId?: string;
    error?: { message?: string };
  } | null;
  if (!res.ok || !data?.idToken) {
    throw new Error(data?.error?.message ?? 'Could not create staff account.');
  }
  return {
    idToken: data.idToken,
    email: data.email ?? email.trim().toLowerCase(),
    localId: data.localId ?? '',
  };
}

export async function requestMobilePhoneOtp(
  phoneNumber: string,
): Promise<{ sessionInfo: string; cooldownSeconds: number }> {
  return mobilePublicRequest<{ sessionInfo: string; cooldownSeconds: number }>(
    '/auth/phone-otp/request',
    {
      method: 'POST',
      body: JSON.stringify({ phoneNumber }),
    },
  );
}

export async function verifyMobilePhoneOtp<T = unknown>(input: {
  sessionInfo: string;
  code: string;
  mode: 'login' | 'signup' | 'activate';
  displayName?: string;
  activationCode?: string;
  locale: 'bn' | 'en';
}): Promise<T & { sessionToken?: string }> {
  return mobilePublicRequest<T & { sessionToken?: string }>(
    '/auth/phone-otp/verify',
    {
      method: 'POST',
      body: JSON.stringify(input),
    },
  );
}

export async function signOutMobileCompletely(): Promise<void> {
  const token = await readMobileSessionToken();
  if (token) {
    try {
      const origin = resolveMobileApiOrigin();
      await fetch(`${origin}/api/v1/sessions/current`, {
        method: 'DELETE',
        headers: {
          'X-Palito-Client': 'mobile',
          Authorization: `Bearer ${token}`,
        },
      });
    } catch {
      // Best-effort server revoke; always clear local secure store
    }
    await clearMobileSessionToken();
  }
  const fb = tryGetNativeFirebaseAuth();
  if (fb?.getAuth()?.currentUser) {
    await fb.signOut(fb.getAuth()).catch(() => {});
  }
}
