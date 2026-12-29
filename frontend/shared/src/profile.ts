import { WORKSPACE_SYNC_MS } from "./workspace-sync.ts";

export interface Profile {
  userId: string;
  displayName: string;
  locale: "bn" | "en";
  profileTag: string;
  capabilities: string[];
  memberships: { role: string; organizationId?: string }[];
  features?: {
    push?: boolean;
    calves?: boolean;
    vaccines?: boolean;
    alerts?: boolean;
    partnerships?: boolean;
    voice?: boolean;
    financeSandbox?: boolean;
    appointmentBooking?: boolean;
    extensionsSandbox?: boolean;
    educationalContent?: boolean;
    vetAdvisory?: boolean;
    aiChat?: boolean;
    aiProvider?: string;
    emailOtp?: boolean;
    telegramOtp?: boolean;
    staffFreeMfa?: boolean;
    consultationVideo?: boolean;
    telemetry?: boolean;
  };
}

type Draft = Pick<Profile, "displayName" | "locale" | "profileTag">;
export type ProfileView = {
  draft?: Draft;
  paused: boolean;
  saving: boolean;
  conflict: boolean;
  notice: string;
};

export type ProfileApi = (path: string, init: RequestInit) => Promise<Profile | { saved: true }>;
export const initialProfileView = (): ProfileView => ({
  saving: false, paused: false, conflict: false, notice: "",
});
export const profileLabels = {
  edit: "প্রোফাইল ও ভাষা · Profile & language",
  name: "প্রদর্শিত নাম · Display name",
  language: "পছন্দের ভাষা · Preferred language",
  save: "পরিবর্তন সংরক্ষণ · Save profile",
  cancel: "বাতিল · Cancel",
  reset: "সর্বশেষ তথ্য নিন · Discard draft and reload",
  managed: "Staff names are managed by your organization.",
  paused: "সংযোগ নেই · Editing paused until Palito reconnects.",
  conflict: "অন্য ডিভাইসে পরিবর্তন হয়েছে · Your profile changed. Review the latest details before editing again.",
};

export function getProfileLabels(locale?: "bn" | "en") {
  const en = locale === "en";
  return {
    edit: en ? "Edit profile & language" : "প্রোফাইল ও ভাষা সম্পাদনা",
    name: en ? "Display name" : "প্রদর্শিত নাম",
    language: en ? "Preferred language" : "পছন্দের ভাষা",
    save: en ? "Save profile" : "পরিবর্তন সংরক্ষণ",
    cancel: en ? "Cancel" : "বাতিল",
    reset: en ? "Discard draft and reload" : "সর্বশেষ তথ্য নিন",
    managed: en
      ? "Staff names are managed by your organization."
      : "স্টাফদের নাম আপনার প্রতিষ্ঠান থেকে পরিচালিত হয়।",
    paused: en
      ? "Offline — editing paused until Palito reconnects."
      : "সংযোগ বিচ্ছিন্ন — পুনরায় সংযুক্ত না হওয়া পর্যন্ত সম্পাদনা স্থগিত।",
    conflict: en
      ? "Your profile changed on another device. Reload the latest details before editing again."
      : "অন্য ডিভাইস থেকে প্রোফাইল পরিবর্তিত হয়েছে। আবার সম্পাদনা করার আগে সর্বশেষ তথ্য লোড করুন।",
    saving: en ? "Saving…" : "সংরক্ষণ হচ্ছে…",
    saved: en ? "Profile saved" : "প্রোফাইল সংরক্ষিত হয়েছে",
  };
}

export class ProfileEditor {
  view = initialProfileView();
  private current: Profile;
  private active = false;
  private request?: AbortController;
  private pending?: { body: string; key: string };
  private retryAt = 0;

  private readonly api: ProfileApi;
  private readonly newKey: () => string;
  private readonly update: (profile: Profile | null) => void;
  private readonly render: (view: ProfileView) => void;

  constructor(
    profile: Profile, api: ProfileApi, newKey: () => string,
    update: (profile: Profile | null) => void, render: (view: ProfileView) => void,
  ) {
    this.current = profile;
    this.api = api;
    this.newKey = newKey;
    this.update = update;
    this.render = render;
  }

  private emit(patch: Partial<ProfileView>) {
    this.view = { ...this.view, ...patch };
    this.render(this.view);
  }

  watch(online = () => true) {
    this.active = true;
    const timer = setInterval(() => {
      if (online()) void this.refresh();
    }, WORKSPACE_SYNC_MS);
    return () => {
      clearInterval(timer);
      this.active = false;
      this.request?.abort();
      this.request = undefined;
    };
  }

  disconnect() {
    this.request?.abort();
    this.request = undefined;
    this.emit({ paused: true, saving: false });
  }

  edit() {
    if (!this.active || this.view.saving || this.view.paused) return;
    const { profileTag, locale, displayName } = this.current;
    this.pending = undefined;
    this.emit({ draft: { profileTag, locale, displayName }, conflict: false, notice: "" });
  }

  change(patch: Partial<Pick<Draft, "locale" | "displayName">>) {
    if (!this.view.draft || this.view.paused || this.view.saving || this.view.conflict) return;
    this.emit({ draft: { ...this.view.draft, ...patch }, notice: "" });
  }

  cancel() {
    if (this.view.saving) return;
    this.pending = undefined;
    this.emit({ draft: undefined, conflict: false, notice: "" });
  }

  async refresh() {
    if (this.request || !this.active || Date.now() < this.retryAt) return;
    await this.run();
  }

  async reload() {
    this.cancel();
    this.disconnect();
    await this.refresh();
    if (!this.view.paused) this.edit();
  }

  async save() {
    const { draft, saving, paused, conflict } = this.view;
    if (!draft || !this.active || saving || paused || conflict) return;
    const displayName = draft.displayName.trim();
    const rename = this.current.capabilities.includes("profile:rename") && displayName !== this.current.displayName;
    if (rename && (!displayName || displayName.length > 120 || /[\p{Cc}\u2028-\u202e\u2066-\u2069]/u.test(displayName))) {
      this.emit({ notice: "একটি নাম লিখুন · Enter a name of up to 120 characters on one line." });
      return;
    }
    if (!rename && draft.locale === this.current.locale) {
      this.cancel();
      return;
    }
    const body = JSON.stringify({ locale: draft.locale, ...(rename ? { displayName } : {}) });
    if (this.pending?.body !== body) this.pending = { body, key: this.newKey() };
    this.request?.abort();
    this.emit({ saving: true, notice: "" });
    await this.run({ path: rename ? "/me" : "/me/preferences", ...this.pending, tag: draft.profileTag });
  }

  private async run(write?: { path: string; key: string; body: string; tag: string }) {
    const request = new AbortController();
    this.request = request;
    const timeout = setTimeout(() => request.abort(), 8000);
    const current = () => this.active && this.request === request;
    let committed = false;
    try {
      if (write) {
        await this.api(write.path, {
          method: "PATCH", signal: request.signal, body: write.body,
          headers: { "Content-Type": "application/json", "If-Match": write.tag, "Idempotency-Key": write.key },
        });
        if (!current()) return;
        committed = true;
        this.pending = undefined;
        this.emit({ draft: undefined, notice: "সংরক্ষিত · Profile saved" });
      }
      const profile = await this.api("/me", { signal: request.signal });
      if (!current()) return;
      if (!("userId" in profile) || profile.userId !== this.current.userId || !profile.profileTag) {
        this.update(null);
        return;
      }
      this.current = profile;
      this.update(profile);
      this.emit({ paused: false, conflict: !!this.view.draft && this.view.draft.profileTag !== profile.profileTag });
    } catch (error) {
      if (!current()) return;
      const status = (error as { status?: number })?.status;
      if (status === 401 || status === 403) this.update(null);
      else if (status === 409) this.emit({ conflict: true });
      else if (status === 400) this.emit({ notice: "Check the name and language and try again." });
      else {
        if (status === 429) this.retryAt = Date.now() + 30000;
        this.emit({ paused: true, notice: committed ? "Profile saved. Waiting to refresh." : "" });
      }
    } finally {
      clearTimeout(timeout);
      if (current()) {
        this.request = undefined;
        if (write) this.emit({ saving: false });
      }
    }
  }
}
