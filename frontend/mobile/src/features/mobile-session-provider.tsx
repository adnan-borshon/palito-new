import { randomUUID } from 'expo-crypto';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { normalizeLocale, type UiLocale } from '@palito/shared/i18n';
import type { Profile } from '@palito/shared/profile';
import {
  isMobileAuthEnabled,
  mobileAuthedRequest,
  resolveMobileBearer,
  signOutMobileCompletely,
  subscribeMobileToken,
} from '@/lib/mobile-session';

export interface MobileSessionContextValue {
  profile: Profile | null;
  locale: UiLocale;
  busy: boolean;
  aiOpen: boolean;
  setProfile: (next: Profile | null) => void;
  refreshProfile: () => Promise<Profile | null>;
  switchLocale: (next: UiLocale) => Promise<void>;
  signOut: () => Promise<void>;
  revokeAllDevices: () => Promise<void>;
  openAi: () => void;
  closeAi: () => void;
}

const defaultCtx: MobileSessionContextValue = {
  profile: null,
  locale: 'bn',
  busy: false,
  aiOpen: false,
  setProfile: () => {},
  refreshProfile: async () => null,
  switchLocale: async () => {},
  signOut: async () => {},
  revokeAllDevices: async () => {},
  openAi: () => {},
  closeAi: () => {},
};

const MobileSessionContext = createContext<MobileSessionContextValue>(defaultCtx);

export function MobileSessionProvider({ children }: { children: ReactNode }) {
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [preferredLocale, setPreferredLocale] = useState<UiLocale>('bn');
  const [busy, setBusy] = useState(false);
  const [aiOpen, setAiOpen] = useState(false);
  const inFlightRefreshRef = useRef<Promise<Profile | null> | null>(null);

  const setProfile = useCallback((next: Profile | null) => {
    setProfileState((prev) => {
      if (prev === next) return prev;
      if (
        prev &&
        next &&
        prev.userId === next.userId &&
        prev.profileTag === next.profileTag &&
        prev.locale === next.locale &&
        prev.displayName === next.displayName &&
        prev.memberships.length === next.memberships.length &&
        JSON.stringify(prev.memberships) === JSON.stringify(next.memberships) &&
        JSON.stringify(prev.features ?? null) ===
          JSON.stringify(next.features ?? null)
      ) {
        return prev;
      }
      return next;
    });
    if (next?.locale) setPreferredLocale(normalizeLocale(next.locale));
  }, []);

  const refreshProfile = useCallback(async (): Promise<Profile | null> => {
    if (!isMobileAuthEnabled()) return null;
    if (inFlightRefreshRef.current) return inFlightRefreshRef.current;
    const task = (async () => {
      try {
        const cred = await resolveMobileBearer(false);
        if (!cred) {
          setProfileState(null);
          return null;
        }
        const me = await mobileAuthedRequest<Profile>('/me');
        setProfile(me);
        return me;
      } catch {
        return null;
      }
    })();
    inFlightRefreshRef.current = task;
    return task.finally(() => {
      if (inFlightRefreshRef.current === task) {
        inFlightRefreshRef.current = null;
      }
    });
  }, [setProfile]);

  useEffect(() => {
    if (!isMobileAuthEnabled()) return;
    void Promise.resolve().then(() => refreshProfile());
    return subscribeMobileToken(() => {
      void refreshProfile();
    });
  }, [refreshProfile]);

  const switchLocale = useCallback(
    async (next: UiLocale) => {
      setPreferredLocale(next);
      if (!profile) return;
      setBusy(true);
      try {
        const fresh = await mobileAuthedRequest<Profile>('/me');
        if (!fresh?.profileTag) return;
        await mobileAuthedRequest('/me/preferences', {
          method: 'PATCH',
          headers: {
            'Content-Type': 'application/json',
            'If-Match': String(fresh.profileTag),
            'Idempotency-Key': randomUUID(),
          },
          body: JSON.stringify({ locale: next }),
        });
        const updated = await mobileAuthedRequest<Profile>('/me');
        setProfile(updated);
      } catch {
        // Optimistic locale switch still applies for UI session
      } finally {
        setBusy(false);
      }
    },
    [profile, setProfile],
  );

  const signOut = useCallback(async () => {
    setBusy(true);
    try {
      setAiOpen(false);
      await signOutMobileCompletely();
      setProfileState(null);
    } finally {
      setBusy(false);
    }
  }, []);

  const revokeAllDevices = useCallback(async () => {
    setBusy(true);
    try {
      setAiOpen(false);
      await mobileAuthedRequest('/sessions/revoke-all', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      });
      await signOutMobileCompletely();
      setProfileState(null);
    } finally {
      setBusy(false);
    }
  }, []);

  const locale: UiLocale = profile ? normalizeLocale(profile.locale) : preferredLocale;

  const value = useMemo<MobileSessionContextValue>(
    () => ({
      profile,
      locale,
      busy,
      aiOpen,
      setProfile,
      refreshProfile,
      switchLocale,
      signOut,
      revokeAllDevices,
      openAi: () => setAiOpen(true),
      closeAi: () => setAiOpen(false),
    }),
    [
      profile,
      locale,
      busy,
      aiOpen,
      setProfile,
      refreshProfile,
      switchLocale,
      signOut,
      revokeAllDevices,
    ],
  );

  return (
    <MobileSessionContext.Provider value={value}>
      {children}
    </MobileSessionContext.Provider>
  );
}

export function useMobileSession(): MobileSessionContextValue {
  return useContext(MobileSessionContext);
}
