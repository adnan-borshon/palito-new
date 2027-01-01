'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { SYNC_PAUSED, WORKSPACE_SYNC_MS, WorkspaceSync } from '@palito/shared/care';
import { t } from '@palito/shared/i18n';
import { useWorkspaceSession } from '@/features/workspace-session';
import { api } from '@/lib/csrf';

type Reader = (signal: AbortSignal) => Promise<boolean>;
export type AdminReaders = Set<Reader>;

// Subscribe only while a list is open. A new render replaces the previous reader
// so the next refresh always uses the latest organization and form state.
export function useAdminReader(readers: AdminReaders, read: Reader) {
  useEffect(() => {
    readers.add(read);
    return () => { readers.delete(read); };
  }, [readers, read]);
}

export function AdminAccess({ children }: { children: (readers: AdminReaders) => ReactNode }) {
  const { locale } = useWorkspaceSession();
  const [readers] = useState<AdminReaders>(() => new Set());
  const [ready, setReady] = useState(false);
  const [denied, setDenied] = useState(false);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    const sync = new WorkspaceSync((path, request) => api(path, { signal: request?.signal }));
    let account: string | undefined;
    let request: AbortController | undefined;
    let stopped = false;
    const cancel = () => {
      request?.abort();
      request = undefined;
      sync.disconnect();
    };
    const deny = () => {
      stopped = true;
      cancel();
      setDenied(true);
    };
    const poll = async (force = false) => {
      if (request || stopped || document.hidden || !navigator.onLine) return;
      const current = new AbortController();
      const { signal } = current;
      request = current;
      const timer = window.setTimeout(() => { if (request === current) { current.abort(); setPaused(true); } }, 10_000);
      try {
        if (!account) {
          const profile = await api('/me', { signal });
          if (signal.aborted) throw new Error("Access check timed out");
          if (!profile.userId) return deny();
          account = profile.userId as string;
        }
        await sync.poll({
          workspace: 'operations', userId: account, force, clear: deny,
          connection: lost => { if (lost) setPaused(true); },
          refresh: async () => {
            const results = await Promise.all(Array.from(readers, read => read(signal)));
            if (signal.aborted || results.includes(false)) return false;
            setReady(true);
            setPaused(false);
            return true;
          },
        });
      } catch (error) {
        if (request !== current) return;
        if ([401, 403].includes((error as { status?: number }).status ?? 0)) deny();
        else setPaused(true);
      } finally {
        clearTimeout(timer);
        if (request === current) request = undefined;
      }
    };
    const pause = () => { cancel(); setPaused(true); };
    const resume = () => { void poll(true); };
    const visibility = () => { if (document.hidden) pause(); else resume(); };
    window.addEventListener('offline', pause);
    window.addEventListener('online', resume);
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', resume);
    document.addEventListener('visibilitychange', visibility);
    const interval = window.setInterval(() => void poll(), WORKSPACE_SYNC_MS);
    if (navigator.onLine) resume();
    else pause();
    return () => {
      stopped = true;
      cancel();
      window.clearInterval(interval);
      window.removeEventListener('offline', pause);
      window.removeEventListener('online', resume);
      window.removeEventListener('pagehide', pause);
      window.removeEventListener('pageshow', resume);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [readers]);

  if (denied) return (
    <div className="identity-controls flex items-center justify-center py-10 px-4">
      <div className="w-full max-w-md rounded-[20px] border border-[#FECDD3] bg-white p-6 space-y-4 shadow-xs">
        <p role="alert" className="text-sm font-semibold text-[#BE123C]">
          {t(
            locale,
            'প্রশাসকের অনুমতি পরিবর্তিত বা মেয়াদোত্তীর্ণ হয়েছে · Administrator access has changed or expired.',
            'Administrator access has changed or expired.',
          )}
        </p>
        <Link href="/identity/staff" className="rounded-[10px] border border-[#D8E9DE] bg-[#EBF4EE]">
          {t(locale, 'এমএফএ দিয়ে পুনরায় সাইন ইন করুন', 'Sign in again with MFA')}
        </Link>
      </div>
    </div>
  );
  return <>
    {paused && (
      <p className="sticky top-0 z-10 border-b border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm font-semibold text-[#92400E]" role="alert">
        {SYNC_PAUSED}
      </p>
    )}
    {ready ? (
      <fieldset disabled={paused} className="min-w-0">
        {children(readers)}
      </fieldset>
    ) : !paused && (
      <p role="status" className="p-6 text-sm font-medium text-[#475569]">
        {t(locale, 'প্রশাসকের অনুমতি যাচাই করা হচ্ছে…', 'Checking administrator access…')}
      </p>
    )}
  </>;
}
