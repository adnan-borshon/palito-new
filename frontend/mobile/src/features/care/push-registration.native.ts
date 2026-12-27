import AsyncStorage from "@react-native-async-storage/async-storage";

export const pushRegistrationKey = "palito.push.handle";
export type PushRegistration = { handle: string; userId: string; projectId: string; spoken: boolean; renewedAt: number };

export function parsePushRegistration(value: string | null): PushRegistration | null {
  try {
    const record = JSON.parse(value ?? "null") as Partial<PushRegistration> | null;
    if (!record || !/^[a-f0-9]{64}$/.test(record.handle ?? "") || typeof record.userId !== "string" ||
      typeof record.projectId !== "string" || typeof record.spoken !== "boolean" || !Number.isFinite(record.renewedAt)) return null;
    return record as PushRegistration;
  } catch {
    return null;
  }
}

export function pushHandle(value: string | null) {
  return parsePushRegistration(value)?.handle ?? (value && /^[a-f0-9]{64}$/.test(value) ? value : null);
}

let pending: Promise<unknown> = Promise.resolve();
export function serializePushRegistration<T>(work: () => Promise<T>) {
  const result = pending.then(work);
  pending = result.catch(() => undefined);
  return result;
}

export const pushRegistrationStorage = {
  read: () => AsyncStorage.getItem(pushRegistrationKey),
  save: (record: PushRegistration) => AsyncStorage.setItem(pushRegistrationKey, JSON.stringify(record)),
  clear: () => AsyncStorage.removeItem(pushRegistrationKey),
};
