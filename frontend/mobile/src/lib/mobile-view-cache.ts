import type { CareView } from "@palito/shared/care";
import type { FinanceView } from "@palito/shared/finance-workspace";
import { subscribeMobileToken } from "./mobile-session";

interface CacheEntry<T> {
  userId: string;
  locale: string;
  storedAt: number;
  value: T;
}

const MAX_ENTRIES = 24;
const MAX_AGE_MS = 120_000;

const careCache = new Map<string, CacheEntry<CareView>>();
const financeCache = new Map<string, CacheEntry<FinanceView>>();

function pruneIfNeeded<T>(store: Map<string, CacheEntry<T>>) {
  if (store.size < MAX_ENTRIES) return;
  const oldest = store.keys().next().value;
  if (oldest) store.delete(oldest);
}

export function clearMobileViewCache(): void {
  careCache.clear();
  financeCache.clear();
}

// Immediately purge all cached views whenever the session token changes or clears
subscribeMobileToken(() => {
  clearMobileViewCache();
});

export function readCachedCareView(
  userId: string | undefined,
  locale: string,
  key: string,
): CareView | null {
  if (!userId) return null;
  const entry = careCache.get(`${userId}:${key}`);
  if (!entry) return null;
  if (entry.locale !== locale || Date.now() - entry.storedAt > MAX_AGE_MS) {
    careCache.delete(`${userId}:${key}`);
    return null;
  }
  return entry.value;
}

export function writeCachedCareView(
  userId: string | undefined,
  locale: string,
  key: string,
  view: CareView,
): void {
  if (!userId || !view.profile || view.form || view.videoCall || view.privateCode) {
    return;
  }
  pruneIfNeeded(careCache);
  careCache.set(`${userId}:${key}`, {
    userId,
    locale,
    storedAt: Date.now(),
    value: { ...view, busy: false, notice: "" },
  });
}

export function readCachedFinanceView(
  userId: string | undefined,
  locale: string,
  key: string,
): FinanceView | null {
  if (!userId) return null;
  const entry = financeCache.get(`${userId}:${key}`);
  if (!entry) return null;
  if (entry.locale !== locale || Date.now() - entry.storedAt > MAX_AGE_MS) {
    financeCache.delete(`${userId}:${key}`);
    return null;
  }
  return entry.value;
}

export function writeCachedFinanceView(
  userId: string | undefined,
  locale: string,
  key: string,
  view: FinanceView,
): void {
  if (!userId || !view.profile || view.form || view.evidence) {
    return;
  }
  pruneIfNeeded(financeCache);
  financeCache.set(`${userId}:${key}`, {
    userId,
    locale,
    storedAt: Date.now(),
    value: { ...view, busy: false, notice: "" },
  });
}
