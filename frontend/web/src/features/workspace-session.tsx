'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { useRouter } from 'next/navigation';
import type { Profile } from '@palito/shared/profile';
import { normalizeLocale, type UiLocale } from '@palito/shared/i18n';
import { csrf } from '@/lib/csrf';

const LOCALE_STORAGE_KEY = 'palito_ui_locale';

export interface WorkspaceSessionValue {
  profile: Profile | null;
  checked: boolean;
  locale: UiLocale;
  paused: boolean;
  shellBusy: boolean;
  setProfile: (profile: Profile | null) => void;
  setPaused: (paused: boolean) => void;
  refreshProfile: () => Promise<Profile | null>;
  switchLocale: (next: UiLocale, onDone?: () => void) => Promise<void>;
  signOut: () => Promise<void>;
  insidePersistentShell: boolean;
}

const WorkspaceSessionContext = createContext<WorkspaceSessionValue | null>(null);
const PersistentShellFlagContext = createContext(false);

export function useInsidePersistentShell() {
  return useContext(PersistentShellFlagContext);
}

export function PersistentShellProvider({ children }: { children: ReactNode }) {
  return (
    <PersistentShellFlagContext.Provider value={true}>
      {children}
    </PersistentShellFlagContext.Provider>
  );
}

export function WorkspaceSessionProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [profile, setProfileState] = useState<Profile | null>(null);
  const [checked, setChecked] = useState(false);
  const [paused, setPaused] = useState(false);
  const [shellBusy, setShellBusy] = useState(false);
  const [guestLocale, setGuestLocale] = useState<UiLocale>('bn');
  const mounted = useRef(true);

  const locale: UiLocale = profile ? normalizeLocale(profile.locale) : guestLocale;

  const setProfile = useCallback((next: Profile | null) => {
    setProfileState(next);
    if (next) {
      setGuestLocale(normalizeLocale(next.locale));
    }
    setChecked(true);
  }, []);

  useEffect(() => {
    mounted.current = true;
    let active = true;
    void fetch('/api/v1/me', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then(async (res) => {
        if (!active || !mounted.current) return;
        if (res.ok) {
          const data = (await res.json()) as Profile;
          setProfile(data);
        } else {
          if (res.status === 401 || res.status === 403) {
            setProfileState(null);
          }
          try {
            const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
            if (saved === 'en' || saved === 'bn') setGuestLocale(saved);
          } catch {
            // Ignore storage restrictions.
          }
          setChecked(true);
        }
      })
      .catch(() => {
        if (!active || !mounted.current) return;
        setChecked(true);
      });
    return () => {
      active = false;
      mounted.current = false;
    };
  }, [setProfile]);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = locale;
    }
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
    } catch {
      // Ignore storage restrictions.
    }
  }, [locale]);

  const refreshProfile = useCallback(async (): Promise<Profile | null> => {
    try {
      const res = await fetch('/api/v1/me', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!mounted.current) return null;
      if (res.ok) {
        const data = (await res.json()) as Profile;
        setProfile(data);
        return data;
      }
      if (res.status === 401 || res.status === 403) {
        setProfile(null);
      }
      setChecked(true);
      return null;
    } catch {
      if (mounted.current) setChecked(true);
      return null;
    }
  }, [setProfile]);

  const switchLocale = useCallback(
    async (next: UiLocale, onDone?: () => void) => {
      if (shellBusy) return;
      if (!profile) {
        setGuestLocale(next);
        onDone?.();
        return;
      }
      if (paused || normalizeLocale(profile.locale) === next) return;
      setShellBusy(true);
      try {
        const meRes = await fetch('/api/v1/me', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!meRes.ok) return;
        const me = (await meRes.json()) as Profile;
        if (!me.profileTag) return;
        const patch = await fetch('/api/v1/me/preferences', {
          method: 'PATCH',
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            'X-CSRF-Token': await csrf(),
            'Idempotency-Key': crypto.randomUUID(),
            'If-Match': String(me.profileTag),
          },
          body: JSON.stringify({ locale: next }),
        });
        if (patch.ok) {
          const updated = await refreshProfile();
          if (!updated && mounted.current) {
            setProfile({ ...me, locale: next });
          }
          onDone?.();
        }
      } finally {
        if (mounted.current) setShellBusy(false);
      }
    },
    [paused, profile, refreshProfile, setProfile, shellBusy],
  );

  const signOut = useCallback(async () => {
    if (shellBusy) return;
    setShellBusy(true);
    try {
      await fetch('/api/v1/sessions/current', {
        method: 'DELETE',
        credentials: 'same-origin',
        headers: { 'X-CSRF-Token': await csrf() },
      });
    } catch {
      // Redirect even if session already expired.
    } finally {
      if (mounted.current) {
        setProfileState(null);
        setPaused(false);
        setShellBusy(false);
      }
      router.push('/identity');
    }
  }, [router, shellBusy]);

  return (
    <WorkspaceSessionContext.Provider
      value={{
        profile,
        checked,
        locale,
        paused,
        shellBusy,
        setProfile,
        setPaused,
        refreshProfile,
        switchLocale,
        signOut,
        insidePersistentShell: false,
      }}
    >
      {children}
    </WorkspaceSessionContext.Provider>
  );
}

export function useWorkspaceSession(): WorkspaceSessionValue {
  const ctx = useContext(WorkspaceSessionContext);
  if (!ctx) {
    throw new Error('useWorkspaceSession must be used inside WorkspaceSessionProvider');
  }
  return ctx;
}
