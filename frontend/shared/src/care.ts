import { WorkspaceSync } from "./workspace-sync.ts";
import { asciiDigits } from "./farmer-auth.ts";
import { formatDisplayBdt } from "./workspace-presentation.ts";
export { WorkspaceSync, WORKSPACE_SYNC_MS, SYNC_PAUSED } from "./workspace-sync.ts";

/** Real API projections. This module never imports or serializes DemoState. */
export interface CareProfile {
  locale?: "bn" | "en";
  features?: {
    push?: boolean;
    calves: boolean;
    vaccines: boolean;
    alerts: boolean;
    voice: boolean;
    financeSandbox?: boolean;
    appointmentBooking?: boolean;
    extensionsSandbox?: boolean;
    educationalContent?: boolean;
    vetAdvisory?: boolean;
    consultationVideo?: boolean;
    telemetry?: boolean;
  };
  userId: string;
  displayName: string;
  memberships: { role: string; organizationId?: string }[];
}
type VetAdvisory = {
  id: string;
  status: "QUEUED" | "COMPLETED" | "UNAVAILABLE";
  guidanceText: string;
  uncertaintyNote: string;
  createdAt: string;
};
type SensorView = {
  status: "UNPAIRED" | "WAITING" | "CONNECTED" | "DISCONNECTED";
  activeBinding: { id: string; lastObservedAt: string | null;
    device: { serialNumber: string; reportingIntervalSeconds: number } } | null;
  sampleCount: number;
  missingSampleRatio: number | null;
  items: { id: string; observedAt: string; temperatureC: string;
    heartRateBpm: number; activityIndex: number; batteryPct: number }[];
};
type SensorAlert = { id: string; title: string; summary: string; createdAt: string; status: string; version: number;
  animal?: { id: string; name: string; tag: string } };
type LocalArea = { code: string; district: string; upazila: string };
type AreaList = {
  items: LocalArea[];
  current: { area: string; version: number } | null;
};
type WarningRow = {
  id: string;
  area: string;
  districtWide: boolean;
  mine: boolean;
  version: number;
  issuedAt: string;
  state: string;
  disease: string;
  severity: string;
  species: string;
  precaution: string;
};
const warningLabels: Record<string, string> = {
  suspected: "সন্দেহভাজন",
  confirmed: "নিশ্চিত",
  resolved: "সমাধান হয়েছে",
  withdrawn: "প্রত্যাহার",
  FMD: "ক্ষুরা রোগ",
  LSD: "লাম্পি স্কিন ডিজিজ",
  PPR: "পিপিআর",
  anthrax: "তড়কা",
  other: "অন্যান্য রোগ",
  cattle: "গরু",
  goat: "ছাগল",
  buffalo: "মহিষ",
  sheep: "ভেড়া",
  all: "সব পশু",
  moderate: "মাঝারি",
  high: "উচ্চ",
  critical: "জরুরি",
  contactVet: "পশুচিকিৎসকের সঙ্গে যোগাযোগ করুন",
  contactOffice: "স্থানীয় প্রাণিসম্পদ অফিসে যোগাযোগ করুন",
};
export interface CareFarm {
  id: string;
  name: string;
  district: string;
  address: string;
  areaAcres: string;
  version: number;
  createdAt?: string;
  hasPhoto?: boolean;
  photoVersion?: string | null;
  activeAnimalCount?: number;
}
export interface CareAnimal {
  id: string;
  ownerId: string;
  farmId: string;
  name: string;
  tag: string;
  species: string;
  breed: string;
  sex: string;
  birthDate: string;
  weightKg: string;
  estimateMinor: string;
  version: number;
  status: string;
  photoFileId: string | null;
}
export interface CareAppointment {
  urgent?: boolean;
  consentActive?: boolean;
  vetName?: string;
  id: string;
  animalId: string;
  animal?: { name: string; tag: string };
  farmer?: { displayName: string };
  vetId: string;
  farmerId: string;
  startsAt: string;
  endsAt: string;
  mode: string;
  reason: string;
  decisionNote: string;
  status: string;
  version: number;
}
export interface CareRecord {
  id: string;
  source: string;
  kind: string;
  note: string;
  vetId: string | null;
  signedAt: string | null;
  amendsId: string | null;
  createdAt: string;
  prescription: { id: string; signedAt: string | null } | null;
}
export interface CareSlot {
  id: string;
  startsAt: string;
  endsAt: string;
  status?: string;
}
export interface CareReminder {
  id: string;
  animalId: string;
  dueAt: string;
  enabled: boolean;
  dispatchedAt?: string | null;
  escalatedAt?: string | null;
  adherenceEvents?: {
    id: string;
    localDate: string;
    status: "taken" | "skipped";
    recordedAt: string;
  }[];
  version: number;
}
export interface CareNotification {
  id: string;
  category: string;
  title: string;
  body: string;
  linkKind: string | null;
  linkId: string | null;
  readAt: string | null;
  createdAt: string;
}
export interface CareNotificationPrefs {
  inAppEnabled: boolean;
  smsEnabled: boolean;
  pushEnabled: boolean;
  consentVersion: string;
  version: number;
  channelMode?: string;
}
export interface CarePrescription {
  id: string;
  advice: string;
  signedAt: string;
  items: {
    medicineName: string;
    dose: string;
    frequency: string;
    days: number;
  }[];
}
export const careSections = [
  { id: "home", label: "প্রধান পাতা · Home" },
  { id: "animals", label: "খামার ও পশু · Farms & animals" },
  { id: "visits", label: "ভিজিট · Visits" },
  { id: "prescriptions", label: "প্রেসক্রিপশন · Prescriptions" },
] as const;
export type CareSection = (typeof careSections)[number]["id"];
interface CarePrescriptionSummary {
  id: string;
  signedAt: string;
  animalName: string;
  animalTag: string;
}
export interface SupportRequest {
  id: string;
  createdAt: string;
  message: string;
  answeredAt?: string | null;
  reply?: string | null;
}

export interface CarePage<T> {
  items: T[];
  nextCursor: string | null;
}
export interface CareRequest {
  signal?: AbortSignal;
  method?: string;
  body?: unknown;
  key?: string;
  version?: number;
  raw?: ArrayBuffer;
  contentType?: string;
  binary?: boolean;
}
export type CareTransport = <T>(
  path: string,
  request?: CareRequest,
) => Promise<T>;
export class CareFailure extends Error {
  readonly status: number;
  constructor(status: number, detail?: string) {
    super(
      detail && detail.trim() && detail.trim().toLowerCase() !== "conflict"
        ? detail.trim()
        : status === 409
          ? "তথ্য বদলেছে · Details changed. Refresh and try again."
          : status === 503
            ? "সেবা সাময়িকভাবে বন্ধ · This service is unavailable or not enabled in this environment."
            : status === 400
              ? "তথ্য পরীক্ষা করুন · Check the form values."
              : status === 429
                ? "একটু অপেক্ষা করুন · Too many requests. Try again shortly."
                : status >= 500
                  ? "সার্ভারে সমস্যা · Something went wrong while loading your records. Please try again."
                  : "সেশন বা অনুমতি যাচাই করুন · Check sign-in and access.",
    );
    this.status = status;
  }
}
export interface CareField {
  key: string;
  label: string;
  value: string;
  type?: "text" | "multiline" | "number" | "date" | "time" | "check" | "select" | "secret";
  options?: { value: string; label: string }[];
  optional?: boolean;
  maxLength?: number;
}
export interface CareAction {
  urgent?: boolean;
  label: string;
  run: () => void;
}
export interface CareCard {
  urgent?: boolean;
  privateLines?: boolean;
  group?: string;
  photoPath?: string;
  id: string;
  title: string;
  lines: string[];
  actions: CareAction[];
}
export interface CareForm {
  id: number;
  title: string;
  fields: CareField[];
  medicines?: boolean;
  submit: (values: Record<string, string>) => Promise<void>;
}
export interface CareMetric {
  kind: "farm" | "animal" | "visit" | "request";
  label: string;
  value: number;
}

export interface CareView {
  paused?: boolean;
  privateCode?: { label: string; value: string; expiresAt: string } | null;
  overview?: CareMetric[];
  section: CareSection | null;
  profile: CareProfile | null;
  title: string;
  notice: string;
  busy: boolean;
  cards: CareCard[];
  actions: CareAction[];
  form: CareForm | null;
  image: string | null;
  uploadAnimalId: string | null;
  uploadFarmId?: string | null;
  farmPhoto?: string | null;
  farmHasPhoto?: boolean;
  uploadOwner: boolean;
  videoCall: CareVideoCall | null;
}
export function careDisplayGroups({ actions, cards }: CareView) {
  return {
    urgentActions: actions.filter(action => action.urgent),
    otherActions: actions.filter(action => !action.urgent),
    urgentCards: cards.filter(card => card.urgent),
    otherCards: cards.filter(card => !card.urgent),
  };
}

export interface CareVideoCall {
  appointmentId: string;
  roomId: string;
  serverUrl: string;
  token: string;
  closesAt: string;
}
const CONSENT =
  "I allow this assigned vet to read this animal’s passport, history, visit address and current-owner files until 72 hours after the appointment ends. I can withdraw access at any time.";
export function careTime(value: string) {
  return `${new Date(value).toLocaleString("en-GB", { timeZone: "Asia/Dhaka", dateStyle: "medium", timeStyle: "short" })} (Dhaka, UTC+6)`;
}
export function careDhakaDate(instant: Date = new Date()): string {
  return new Date(instant.getTime() + 6 * 3600000).toISOString().slice(0, 10);
}

export function visitStartTimes(dateInput: string, timeInput: string, countInput: string, now = Date.now()) {
  const date = asciiDigits(dateInput.trim());
  const time = asciiDigits(timeInput.trim());
  const count = asciiDigits(countInput.trim());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time))
    throw new Error("Enter a date as YYYY-MM-DD and Bangladesh time as HH:MM.");
  if (!/^[1-8]$/.test(count)) throw new Error("Choose between one and eight half-hour visits.");
  const first = new Date(`${date}T${time}:00+06:00`);
  if (!Number.isFinite(first.getTime()) || careDhakaDate(first) !== date)
    throw new Error("Check the calendar date.");
  const last = first.getTime() + (Number(count) - 1) * 1_800_000;
  if (first.getTime() <= now || last > now + 90 * 86_400_000)
    throw new Error("Choose future times within the next 90 days.");
  return Array.from({ length: Number(count) }, (_, index) =>
    new Date(first.getTime() + index * 1_800_000).toISOString());
}
const f = (
  key: string,
  label: string,
  value = "",
  type: CareField["type"] = "text",
  optional = false,
): CareField => ({ key, label, value, type, optional });
const select = (
  key: string,
  label: string,
  options: { value: string; label: string }[],
  value = options[0]?.value ?? "",
): CareField => ({ ...f(key, label, value, "select"), options });
const required = (v: Record<string, string>, key: string) => {
  const value = v[key]?.trim();
  if (!value) throw new CareFailure(400);
  return value;
};
export function careInitialView(inboxOnly = false): CareView {
  return {
    paused: false,
    section: null,
    profile: null,
    title: inboxOnly ? "বিজ্ঞপ্তি ও সহায়তা · Inbox & support" : "খামার ও চিকিৎসা · Farm & care",
    notice: inboxOnly ? "ইনবক্স দেখতে প্রবেশ করুন · Sign in to open your inbox." :
      "যাচাইকৃত অ্যাকাউন্ট দিয়ে প্রবেশ করুন · Sign in to open your care dashboard.",
    busy: false,
    cards: [],
    actions: [],
    form: null,
    image: null,
    uploadAnimalId: null,
    uploadFarmId: null,
    farmPhoto: null,
    farmHasPhoto: false,
    uploadOwner: false,
    videoCall: null,
  };
}
/** Memory-only workspace with generation fencing for sign-out/background/account changes. */
export class CareWorkspace {
  view: CareView;
  private readonly inboxOnly: boolean;
  private generation = 0;
  private formSequence = 0;
  private readonly revisions: WorkspaceSync;
  private liveList: { title: string; reload: () => Promise<void>; timeSensitive: boolean } | null = null;
  protected get syncWorkspace(): "care" | "operations" { return "care"; }
  private keys = new Map<string, string>();
  private identity: string | null = null;
  private inFlightMe: { epoch: number; promise: Promise<CareProfile> } | null = null;
  private activeActionEpoch: number | null = null;
  private section: CareSection = "home";
  private returnTo: () => Promise<void> = () => this.home();
  private readonly transport: CareTransport;
  private readonly newKey: () => string;
  private readonly changed: (view: CareView) => void;
  constructor(
    transport: CareTransport,
    newKey: () => string,
    changed: (view: CareView) => void,
    inboxOnly = false,
  ) {
    this.inboxOnly = inboxOnly;
    this.view = careInitialView(inboxOnly);
    this.transport = transport;
    this.revisions = new WorkspaceSync(transport);
    this.newKey = newKey;
    this.changed = changed;
  }
  protected emit(patch: Partial<CareView>) {
    if (patch.cards) this.liveList = null;
    const clearFarm =
      patch.uploadFarmId === undefined &&
      (patch.section !== undefined || patch.uploadAnimalId !== undefined);
    this.view = {
      ...this.view,
      ...(patch.cards ? { privateCode: null } : {}),
      ...(clearFarm
        ? { uploadFarmId: null, farmPhoto: null, farmHasPhoto: false }
        : {}),
      ...patch,
    };
    this.changed(this.view);
  }
  clear() {
    this.generation++;
    this.revisions.reset();
    this.liveList = null;
    this.identity = null;
    this.inFlightMe = null;
    this.activeActionEpoch = null;
    this.keys.clear();
    this.returnTo = () => this.home();
    this.emit(careInitialView(this.inboxOnly));
  }
  private fetchProfile(epoch: number): Promise<CareProfile> {
    if (this.inFlightMe && this.inFlightMe.epoch === epoch) {
      return this.inFlightMe.promise;
    }
    const promise = this.transport<CareProfile>("/me").finally(() => {
      if (this.inFlightMe?.promise === promise) this.inFlightMe = null;
    });
    this.inFlightMe = { epoch, promise };
    return promise;
  }
  protected async authenticated<T>(
    work: (send: CareTransport, profile: CareProfile) => Promise<T>,
  ): Promise<T> {
    const epoch = this.generation;
    const expected = this.identity;
    const send: CareTransport = async <R>(
      path: string,
      request?: CareRequest,
    ) => {
      if (epoch !== this.generation) throw new CareFailure(401);
      if (this.view.paused && request?.method) throw new CareFailure(503);
      const result = await this.transport<R>(path, request);
      if (epoch !== this.generation) throw new CareFailure(401);
      return result;
    };
    const before = await this.fetchProfile(epoch);
    if (epoch !== this.generation) throw new CareFailure(401);
    if (expected && before.userId !== expected) throw new CareFailure(401);
    this.identity = before.userId;
    const result = await work(send, before);
    if (epoch !== this.generation) throw new CareFailure(401);
    const after = await this.fetchProfile(epoch);
    if (epoch !== this.generation || after.userId !== before.userId) throw new CareFailure(401);
    if (
      before.memberships.some(
        (member) =>
          !after.memberships.some(
            (current) =>
              current.role === member.role &&
              current.organizationId === member.organizationId,
          ),
      )
    )
      throw new CareFailure(403);
    return result;
  }
  protected request<T>(path: string, request?: CareRequest): Promise<T> {
    return this.authenticated((send) => send<T>(path, request));
  }
  async act(work: () => Promise<void>, silent = false) {
    if (this.view.busy || this.activeActionEpoch === this.generation) return;
    const epoch = this.generation;
    this.activeActionEpoch = epoch;
    if (!silent) this.emit({ busy: true, notice: "" });
    try {
      await work();
    } catch (error) {
      if (epoch === this.generation) {
        const authFailure =
          error instanceof CareFailure &&
          [401, 403, 404].includes(error.status);
        if (authFailure) this.clear();
        if (!silent || authFailure) {
          this.emit({
            notice:
              error instanceof Error
                ? error.message
                : "Request failed. Please retry.",
          });
        }
      }
    } finally {
      if (this.activeActionEpoch === epoch) this.activeActionEpoch = null;
      if (!silent && epoch === this.generation) this.emit({ busy: false });
    }
  }
  protected async write<T>(
    path: string,
    body: unknown = {},
    version?: number,
    method = "POST",
  ): Promise<T> {
    const fingerprint = JSON.stringify([path, method, version, body]);
    let key = this.keys.get(fingerprint);
    if (!key) {
      key = this.newKey();
      this.keys.set(fingerprint, key);
    }
    const result = await this.request<T>(path, { method, body, key, version });
    this.keys.delete(fingerprint);
    return result;
  }
  private async all<T>(
    path: string,
    read: CareTransport = (endpoint, request) =>
      this.request(endpoint, request),
  ): Promise<T[]> {
    const rows: T[] = [];
    let cursor: string | null = null;
    do {
      const page: CarePage<T> = await read<CarePage<T>>(
        `${path}${path.includes("?") ? "&" : "?"}limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      rows.push(...page.items);
      cursor = page.nextCursor;
      if (rows.length >= 1000 && cursor)
        throw new Error("Narrow this workspace to fewer than 1,000 records.");
    } while (cursor);
    return rows;
  }
  protected action(label: string, work: () => Promise<void>): CareAction {
    const generation = this.generation;
    return {
      label,
      run: () => {
        if (this.generation !== generation || this.view.form || this.view.paused) return;
        void this.act(work);
      },
    };
  }
  protected form(
    title: string,
    fields: CareField[],
    submit: CareForm["submit"],
    medicines = false,
  ) {
    this.emit({
      form: { id: ++this.formSequence, title, fields, submit, medicines },
      image: null,
    });
  }
  dismiss() {
    if (!this.view.busy) this.emit({ form: null, image: null });
  }
  hidePrivateCode() {
    if (this.view.privateCode) this.emit({ privateCode: null, notice: "Code hidden. It cannot be displayed again." });
  }
  async submit(values: Record<string, string>, formId = this.view.form?.id) {
    const form = this.view.form;
    if (!form || form.id !== formId || this.view.paused) return;
    await this.act(async () => {
      for (const field of form.fields) {
        if (!field.optional && field.type !== "check")
          required(values, field.key);
        if (
          field.type === "check" &&
          !field.optional &&
          values[field.key] !== "true"
        )
          throw new CareFailure(400);
      }
      await form.submit(values);
      this.emit({ form: null, notice: "সংরক্ষিত · Saved" });
    });
  }
  refresh() {
    if (this.view.form || this.view.videoCall) return;
    return this.act(this.liveList?.reload ?? (() => this.home()));
  }
  disconnect() {
    if (!this.view.profile || this.view.videoCall) return;
    this.revisions.disconnect();
    this.emit({ paused: true });
  }
  syncIntervalMs(): number {
    return this.revisions.pollIntervalMs(this.liveList?.timeSensitive === true);
  }
  sync(force = false) {
    const userId = this.view.profile?.userId;
    if (!userId || this.view.videoCall) return;
    return this.revisions.poll({
      workspace: this.syncWorkspace,
      connection: paused => {
        if (paused !== !!this.view.paused) this.emit({ paused });
      },
      userId,
      force: force || this.liveList?.timeSensitive === true,
      refresh: async () => {
        if (this.view.form || this.view.image || this.view.privateCode) return false;
        const reload = this.view.section
          ? () => this.home()
          : this.liveList?.title === this.view.title ? this.liveList.reload : undefined;
        if (!reload) return false;
        let refreshed = false;
        await this.act(async () => {
          await reload();
          refreshed = true;
        }, true);
        return refreshed;
      },
      clear: reload => {
        this.clear();
        if (reload) void this.act(() => this.home());
      },
    });
  }
  async joinVideo(appointmentId: string) {
    try {
      const connection = await this.write<Omit<CareVideoCall, "appointmentId">>(
        `/consultations/${appointmentId}/video`,
      );
      this.emit({ videoCall: { appointmentId, ...connection } });
    } catch (error) {
      if (error instanceof CareFailure && error.status === 409) {
        this.emit({ notice: "Video opens five minutes before an approved visit. Check the visit time and care consent." });
        return;
      }
      throw error;
    }
  }

  leaveVideo(notice = "") {
    this.emit({ videoCall: null, notice });
  }

  watchVideoAccess(call: CareVideoCall) {
    let stopped = false;
    let checkTimer: ReturnType<typeof setTimeout> | undefined;
    const controller = new AbortController();
    const check = async () => {
      if (stopped || this.view.videoCall !== call) return;
      const timeLeft = Date.parse(call.closesAt) - Date.now();
      const deadline = setTimeout(() => controller.abort(), Math.max(0, Math.min(timeLeft, 6_000)));
      try {
        const access = await this.transport<{ allowed: boolean }>(
          `/consultations/${call.appointmentId}/video/${call.roomId}`,
          { signal: controller.signal },
        );
        if (stopped || this.view.videoCall !== call) return;
        if (!access.allowed || timeLeft <= 0 || controller.signal.aborted) throw new CareFailure(403);
        checkTimer = setTimeout(check, Math.min(3_000, Date.parse(call.closesAt) - Date.now()));
      } catch (error) {
        if (stopped || this.view.videoCall !== call) return;
        if (error instanceof CareFailure && error.status === 401) this.clear();
        this.leaveVideo("ভিডিও বন্ধ হয়েছে · Video access ended. Reopen the appointment to join again.");
      } finally {
        clearTimeout(deadline);
      }
    };
    void check();
    return () => {
      stopped = true;
      controller.abort();
      clearTimeout(checkTimer);
    };
  }
  protected watchList(reload: () => Promise<void>, timeSensitive = false) {
    this.liveList = { title: this.view.title, reload, timeSensitive };
  }
  async home(section: CareSection = this.section) {
    if (this.inboxOnly) return this.notifications();
    this.section = section;
    const {
      profile,
      isVet,
      showAnimals,
      showVisits,
      farms,
      animals,
      appointments,
      reminders,
      prescriptions,
    } = await this.authenticated(async (read, profile) => {
      const isVet = profile.memberships.some(
        (membership) => membership.role === "VET",
      );
      const showAnimals =
        !isVet && (section === "animals" || section === "home");
      const showVisits = section === "home" || section === "visits";
      const [farms, animals, appointments, reminders, prescriptions] =
        await Promise.all([
          showAnimals ? this.all<CareFarm>("/farms", read) : [],
          showAnimals || (section === "visits" && !isVet)
            ? this.all<CareAnimal>("/animals", read)
            : [],
          showVisits ? this.all<CareAppointment>("/appointments", read) : [],
          showVisits && !isVet
            ? this.all<CareReminder>("/reminders", read)
            : [],
          section === "prescriptions"
            ? this.all<CarePrescriptionSummary>("/prescriptions", read)
            : [],
        ]);
      return {
        profile,
        isVet,
        showAnimals,
        showVisits,
        farms,
        animals,
        appointments,
        reminders,
        prescriptions,
      };
    });
    const requests = appointments.filter(visit => visit.status === "REQUESTED").length;
    const needsUrgentReview = (visit: CareAppointment) =>
      visit.urgent && visit.status === "REQUESTED" && visit.consentActive !== false &&
      (!visit.endsAt || Date.parse(visit.endsAt) > Date.now());
    const urgent = appointments.filter(needsUrgentReview)
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
    const activeVisits = appointments.filter(visit => ["ACCEPTED", "IN_PROGRESS"].includes(visit.status)).length;
    const overview: CareMetric[] = isVet
      ? [
          { kind: "request", label: "নতুন অনুরোধ · Visit requests", value: requests },
          { kind: "visit", label: "চলমান ভিজিট · Active visits", value: activeVisits },
        ]
      : [
          { kind: "farm", label: "আমার খামার · Farms", value: farms.length },
          { kind: "animal", label: "সক্রিয় পশু · Active animals", value: animals.filter(animal => animal.status === "ACTIVE").length },
          { kind: "visit", label: "খোলা ভিজিট · Open visits", value: requests + activeVisits },
        ];
    const regularAppointments = appointments.filter(row => !needsUrgentReview(row));
    const visibleAnimals = showAnimals
      ? section === "home"
        ? animals.slice(0, 4)
        : animals
      : [];
    const visibleAppointments =
      section === "home" ? regularAppointments.slice(0, 4) : regularAppointments;
    const moreAnimalsCount =
      section === "home" && showAnimals && animals.length > visibleAnimals.length
        ? animals.length - visibleAnimals.length
        : 0;
    const moreVisitsCount =
      section === "home" && regularAppointments.length > visibleAppointments.length
        ? regularAppointments.length - visibleAppointments.length
        : 0;

    this.returnTo = () => this.home();
    this.emit({
      section,
      profile,
      overview: section === "home" ? overview : undefined,
      title:
        section === "home"
          ? isVet
            ? "পশুচিকিৎসক ড্যাশবোর্ড · Vet dashboard"
            : "খামারি ড্যাশবোর্ড · Farmer dashboard"
          : careSections.find((tab) => tab.id === section)!.label,
      image: null,
      form: null,
      uploadAnimalId: null,
      notice: "",
      actions: [
        ...(showVisits && !isVet && profile.features?.appointmentBooking && animals.some(a => a.status === "ACTIVE")
          ? [{ ...this.action("জরুরি ভিজিট · Urgent visit", () => this.urgentPatients(animals)), urgent: true }]
          : []),
        ...(moreAnimalsCount > 0
          ? [this.action(`সব পশু দেখুন (${animals.length}) · View all animals`, () => this.home("animals"))]
          : []),
        ...(moreVisitsCount > 0
          ? [this.action(`সব ভিজিট দেখুন (${regularAppointments.length}) · View all visits`, () => this.home("visits"))]
          : []),
        ...(showAnimals
          ? [
              this.action("খামার যোগ · Add farm", async () => this.farmForm()),
              this.action("পশু নিবন্ধন · Register animal", async () =>
                this.animalForm(farms),
              ),
              ...(profile.features?.calves
                ? [
                    this.action("বাছুর যোগ করুন · Add calf", async () =>
                      this.animalForm(farms, animals),
                    ),
                  ]
                : []),
            ]
          : []),
        ...(showVisits && !isVet
          ? [
              this.action("পশু চিকিৎসক · Find a vet", () =>
                this.directory(animals),
              ),
            ]
          : []),
        ...(showVisits && isVet
          ? [
              this.action("Professional profile", () =>
                this.professionalForm(),
              ),
              this.action("আমার সময়সূচি · My availability", () =>
                this.schedule(),
              ),
            ]
          : []),
        ...(section === "home"
          ? [
              ...(profile.features?.vaccines && !isVet
                ? [
                    this.action("টিকার তালিকা · Vaccine schedule", () =>
                      this.vaccineSchedule(),
                    ),
                  ]
                : []),
              ...(profile.features?.alerts
                ? [
                    this.action("রোগের সতর্কতা · Disease alerts", () =>
                      this.areaWarnings(),
                    ),
                    this.action("আমার এলাকা · Set area", () =>
                      this.chooseArea(),
                    ),
                  ]
                : []),
              this.action("সহায়তা · Help & support", () => this.supportHistory()),
              this.action("বিজ্ঞপ্তি · Notifications", () =>
                this.notifications(),
              ),
              ...(profile.features?.telemetry || profile.features?.extensionsSandbox
                ? !isVet
                  ? [this.action("সেন্সর সতর্কতা · Sensor alerts", () => this.sensorAlerts())]
                  : []
                : []),
              this.action("বিজ্ঞপ্তি পছন্দ · Notification prefs", () =>
                this.preferencesForm(),
              ),
              ...(profile.features?.vetAdvisory && !isVet
                ? [this.action("এআই পশু পরিচর্যা · Veterinary advisory", () => this.vetAdvisories())]
                : []),
              ...(profile.features?.educationalContent || profile.features?.extensionsSandbox
                ? [this.action("তথ্যভাণ্ডার · Published content", () => this.publishedContent())]
                : []),
              ...(profile.features?.extensionsSandbox
                ? [
                    ...(animals.length && !profile.features?.vetAdvisory
                      ? [
                          this.action("এআই সহায়তা · AI triage (sandbox)", () =>
                            this.aiTriageForm(animals),
                          ),
                        ]
                      : []),
                    this.action("ফার্মেসি ও অর্ডার · Pharmacy & orders", () =>
                      this.pharmacyCatalog(),
                    ),
                  ]
                : []),
            ]
          : []),
      ],
      cards: [
        ...urgent.map(row => ({
          ...this.appointmentCard(row, profile),
          urgent: true,
          group: "জরুরি অনুরোধ · Urgent requests",
        })),
        ...farms.map((farm) => {
          const farmAnimalCount =
            farm.activeAnimalCount ??
            animals.filter((a) => a.farmId === farm.id && a.status === "ACTIVE")
              .length;
          return {
            id: farm.id,
            group: "আমার খামার · Farms",
            title: farm.name,
            photoPath:
              farm.hasPhoto && farm.photoVersion
                ? `/farms/${farm.id}/photo?v=${farm.photoVersion}`
                : undefined,
            lines: [
              farm.district,
              farm.address,
              `${farm.areaAcres} acres`,
              `Active animals: ${farmAnimalCount}`,
            ],
            actions: [
              this.action("খামার দেখুন · View farm", () =>
                this.farmDetail(farm.id),
              ),
              this.action("পশু যোগ করুন · Add animal", async () =>
                this.animalForm(farms, undefined, farm.id),
              ),
              this.action("খামার সম্পাদনা · Edit farm", async () =>
                this.farmForm(farm),
              ),
            ],
          };
        }),
        ...visibleAnimals.map((animal) => {
          const animalFarm = farms.find((farm) => farm.id === animal.farmId);
          return {
            id: animal.id,
            group:
              section === "home"
                ? "সক্রিয় পশু · Herd preview"
                : "খামারের পশু · Animals",
            title: `${animal.name} · ${animal.tag}`,
            photoPath: animal.photoFileId
              ? `/files/${animal.photoFileId}/download`
              : undefined,
            lines: [
              `${animal.species} · ${animal.status}`,
              `${animal.weightKg} kg`,
              ...(animalFarm ? [animalFarm.name] : []),
            ],
            actions: [
              this.action("পাসপোর্ট · Passport", () =>
                this.passport(animal.id),
              ),
              ...(animal.status === "ACTIVE"
                ? [
                    this.action("Edit animal", async () =>
                      this.editAnimal(animal),
                    ),
                    this.action("Archive animal", async () =>
                      this.form(
                        `Archive animal · ${animal.name} · ${animal.tag}`,
                        [
                          f("reason", "Reason"),
                          f(
                            "confirm",
                            "Remove this animal from the active herd",
                            "false",
                            "check",
                          ),
                        ],
                        async (v) => {
                          await this.write(
                            `/animals/${animal.id}/archive`,
                            { reason: v.reason },
                            animal.version,
                          );
                          await this.home();
                        },
                      ),
                    ),
                  ]
                : []),
            ],
          };
        }),
        ...visibleAppointments.map(row => ({
          ...this.appointmentCard(row, profile),
          group: section === "home" ? "সাম্প্রতিক ভিজিট · Recent visits" : "ভিজিট · Visits",
        })),
        ...prescriptions.map((row) => ({
          id: row.id,
          group: "স্বাক্ষরিত প্রেসক্রিপশন · Signed prescriptions",
          title: `${row.animalName} · ${row.animalTag}`,
          lines: [careTime(row.signedAt)],
          actions: [
            this.action("প্রেসক্রিপশন দেখুন · View signed prescription", () =>
              this.prescription(row.id),
            ),
          ],
        })),
        ...reminders.map((row) => ({
          ...this.reminderCard(row, animals.find(animal => animal.id === row.animalId)),
          group: "পরবর্তী চিকিৎসা · Follow-up reminders",
        })),
      ],
    });
  }

  private reminderCard(row: CareReminder, animal?: Pick<CareAnimal, "name" | "tag">): CareCard {
    const patient = animal ? `${animal.name} · ${animal.tag}` : "Animal details unavailable";
    const date = careDhakaDate();
    const recorded = row.adherenceEvents?.find(event => event.localDate.slice(0, 10) === date);
    return {
      id: row.id,
      title: `পরবর্তী চিকিৎসা · Follow-up · ${patient}`,
      lines: [
        careTime(row.dueAt),
        row.enabled ? "Reminder enabled" : "Reminder disabled",
        ...(row.escalatedAt
          ? [`Escalated at ${careTime(row.escalatedAt)}`]
          : row.dispatchedAt
            ? [`Dispatched at ${careTime(row.dispatchedAt)}`]
            : []),
        ...(row.adherenceEvents?.length
          ? [
              `Latest adherence: ${row.adherenceEvents[0]!.status} (${row.adherenceEvents[0]!.localDate.slice(0, 10)})`,
            ]
          : []),
      ],
      actions: [
        this.action(
          row.enabled ? "Disable reminder" : "Enable reminder",
          async () => {
            await this.write(
              `/reminders/${row.id}`,
              { enabled: !row.enabled },
              row.version,
              "PATCH",
            );
            await this.home();
          },
        ),
        ...(!recorded && animal ? (["taken", "skipped"] as const).map(status => {
          const label = status === "taken" ? "Taken today" : "Skipped today";
          return this.action(label, async () => this.form(
            `${label} · ${patient} · ${date} (Dhaka)`,
            [f("confirm", `Record as ${status}. Only one entry is allowed per day for this follow-up.`, "false", "check")],
            async () => {
              if (date !== careDhakaDate()) throw new Error("The date has changed. Close this form and refresh.");
              await this.write(`/reminders/${row.id}/adherence-events`, { status, localDate: date });
              await this.home();
            },
          ));
        }) : []),
      ],
    };
  }
  private farmForm(farm?: CareFarm, afterSave?: () => Promise<void>) {
    this.form(
      farm ? `খামার সম্পাদনা · Edit farm · ${farm.name}` : "খামার যোগ · Add farm",
      [
        f("name", "খামারের নাম · Farm name", farm?.name),
        f("district", "জেলা · District", farm?.district),
        f("address", "ঠিকানা · Address", farm?.address, "multiline"),
        f("areaAcres", "জমি · Area (acres)", farm?.areaAcres, "number"),
      ],
      async (v) => {
        await this.write(
          farm ? `/farms/${farm.id}` : "/farms",
          v,
          farm?.version,
          farm ? "PATCH" : "POST",
        );
        if (afterSave) await afterSave();
        else await this.home();
      },
    );
  }
  async farmDetail(id: string) {
    const detail = await this.request<{
      farm: CareFarm;
      animals: CareAnimal[];
      summary: {
        totalAnimalCount: number;
        activeAnimalCount: number;
        archivedAnimalCount: number;
        speciesBreakdown: Record<string, number>;
        totalEstimateMinor: string;
        openVisitCount: number;
      };
    }>(`/farms/${id}`);
    const profile =
      this.view.profile ?? (await this.request<CareProfile>("/me"));
    let farmPhoto: string | null = null;
    if (detail.farm.hasPhoto) {
      try {
        const versionQuery = detail.farm.photoVersion
          ? `?v=${encodeURIComponent(detail.farm.photoVersion)}`
          : "";
        const bytes = await this.request<ArrayBuffer>(
          `/farms/${id}/photo${versionQuery}`,
          { binary: true },
        );
        farmPhoto = `data:image/jpeg;base64,${careBase64(new Uint8Array(bytes))}`;
      } catch {
        farmPhoto = null;
      }
    }
    const { farm, animals, summary } = detail;
    const speciesPairs = Object.entries(summary.speciesBreakdown)
      .filter(([, count]) => count > 0)
      .map(([species, count]) => `${species}: ${count}`);
    const overviewLines = [
      `District: ${farm.district}`,
      `Address: ${farm.address}`,
      `Area: ${farm.areaAcres} acres`,
      `Active animals: ${summary.activeAnimalCount} (Total: ${summary.totalAnimalCount})`,
      ...(speciesPairs.length ? [`Species: ${speciesPairs.join(", ")}`] : []),
      ...(summary.totalEstimateMinor && summary.totalEstimateMinor !== "0"
        ? [
            `Est. herd value: ${formatDisplayBdt(summary.totalEstimateMinor, { comma: true })}`,
          ]
        : []),
      ...(summary.openVisitCount > 0
        ? [`Open visits: ${summary.openVisitCount}`]
        : []),
      ...(farm.createdAt ? [`Registered: ${careTime(farm.createdAt)}`] : []),
    ];
    this.returnTo = () => this.farmDetail(id);
    this.emit({
      section: null,
      profile,
      title: `${farm.name} · খামারের বিবরণ`,
      form: null,
      image: null,
      uploadAnimalId: null,
      uploadFarmId: id,
      farmPhoto,
      farmHasPhoto: !!farm.hasPhoto,
      uploadOwner: true,
      notice: "",
      actions: [
        this.action("সব খামার · Back to farms", () => this.home("animals")),
        this.action("পশু যোগ করুন · Add animal", async () =>
          this.animalForm([farm], undefined, farm.id, () =>
            this.farmDetail(farm.id),
          ),
        ),
        ...(profile.features?.calves
          ? [
              this.action("বাছুর যোগ করুন · Add calf", async () =>
                this.animalForm([farm], animals, farm.id, () =>
                  this.farmDetail(farm.id),
                ),
              ),
            ]
          : []),
        this.action("খামার সম্পাদনা · Edit farm", async () =>
          this.farmForm(farm, () => this.farmDetail(farm.id)),
        ),
      ],
      cards: [
        {
          id: `farm-overview-${farm.id}`,
          group: "খামারের তথ্য · Farm overview",
          title: farm.name,
          photoPath:
            farm.hasPhoto && farm.photoVersion
              ? `/farms/${farm.id}/photo?v=${farm.photoVersion}`
              : undefined,
          lines: overviewLines,
          actions: [
            this.action("পশু যোগ করুন · Add animal", async () =>
              this.animalForm([farm], undefined, farm.id, () =>
                this.farmDetail(farm.id),
              ),
            ),
            this.action("খামার সম্পাদনা · Edit farm", async () =>
              this.farmForm(farm, () => this.farmDetail(farm.id)),
            ),
          ],
        },
        ...(animals.length > 0
          ? animals.map((animal) => ({
              id: animal.id,
              group: "এই খামারের পশু · Farm animals",
              title: `${animal.name} · ${animal.tag}`,
              photoPath: animal.photoFileId
                ? `/files/${animal.photoFileId}/download`
                : undefined,
              lines: [
                `${animal.species} · ${animal.breed} · ${animal.status}`,
                `${animal.weightKg} kg · ${animal.sex}`,
                ...(animal.estimateMinor && animal.estimateMinor !== "0"
                  ? [
                      `Est. value: ${formatDisplayBdt(animal.estimateMinor, { comma: true })}`,
                    ]
                  : []),
              ],
              actions: [
                this.action("পাসপোর্ট · Passport", () =>
                  this.passport(animal.id),
                ),
                ...(animal.status === "ACTIVE"
                  ? [
                      this.action("Edit animal", async () =>
                        this.editAnimal(animal, () => this.farmDetail(farm.id)),
                      ),
                      this.action("Archive animal", async () =>
                        this.form(
                          `Archive animal · ${animal.name} · ${animal.tag}`,
                          [
                            f("reason", "Reason"),
                            f(
                              "confirm",
                              "Remove this animal from the active herd",
                              "false",
                              "check",
                            ),
                          ],
                          async (v) => {
                            await this.write(
                              `/animals/${animal.id}/archive`,
                              { reason: v.reason },
                              animal.version,
                            );
                            await this.farmDetail(farm.id);
                          },
                        ),
                      ),
                    ]
                  : []),
              ],
            }))
          : [
              {
                id: `farm-animals-empty-${farm.id}`,
                group: "এই খামারের পশু · Farm animals",
                title: "এখনো কোনো পশু যোগ করা হয়নি · No animals added yet",
                lines: [
                  "এই খামারে প্রথম পশু নিবন্ধন করে ডিজিটাল স্বাস্থ্য পাসপোর্ট শুরু করুন। · Register your first animal in this farm to start its digital health passport.",
                ],
                actions: [
                  this.action("পশু যোগ করুন · Add animal", async () =>
                    this.animalForm([farm], undefined, farm.id, () =>
                      this.farmDetail(farm.id),
                    ),
                  ),
                ],
              },
            ]),
      ],
    });
    this.watchList(() => this.farmDetail(id));
  }
  async uploadFarmPhoto(
    farmId: string,
    bytes: ArrayBuffer,
    contentType: string,
  ) {
    const cleanType = contentType.split(";")[0]?.trim().toLowerCase() ?? "";
    if (
      !["image/png", "image/jpeg", "image/webp"].includes(cleanType) ||
      bytes.byteLength < 64 ||
      bytes.byteLength > 4194304
    ) {
      throw new Error(
        "সর্বোচ্চ ৪ এমবি PNG, JPEG বা WebP ছবি নির্বাচন করুন। · Choose a PNG, JPEG, or WebP image up to 4 MB.",
      );
    }
    await this.request(`/farms/${farmId}/photo`, {
      method: "PUT",
      raw: bytes,
      contentType: cleanType,
    });
    await this.farmDetail(farmId);
    this.emit({ notice: "খামারের ছবি সংরক্ষিত হয়েছে · Farm photo saved." });
  }
  async deleteFarmPhoto(farmId: string) {
    await this.request(`/farms/${farmId}/photo`, { method: "DELETE" });
    await this.farmDetail(farmId);
    this.emit({ notice: "খামারের ছবি সরানো হয়েছে · Farm photo removed." });
  }
  private animalForm(
    farms: CareFarm[],
    herd?: CareAnimal[],
    defaultFarmId?: string,
    afterSave?: () => Promise<void>,
  ) {
    if (!farms.length)
      throw new Error("Add a farm before registering an animal.");
    const selectedFarmId =
      defaultFarmId && farms.some((farm) => farm.id === defaultFarmId)
        ? defaultFarmId
        : farms[0]!.id;
    this.form(
      herd ? "বাছুর যোগ করুন · Add calf" : "পশু নিবন্ধন · Register animal",
      [
        select(
          "farmId",
          "খামার · Farm",
          farms.map((farm) => ({ value: farm.id, label: farm.name })),
          selectedFarmId,
        ),
        ...(herd
          ? [
              select("calfOrigin", "উৎস · Origin", [
                { value: "born", label: "খামারে জন্ম · Born here" },
                { value: "purchased", label: "কেনা · Purchased" },
              ]),
              select("motherId", "মা · Mother", [
                { value: "none", label: "অজানা · Unknown" },
                ...herd
                  .filter(
                    (a) =>
                      a.status === "ACTIVE" &&
                      a.sex === "female" &&
                      ["cattle", "buffalo"].includes(a.species),
                  )
                  .map((a) => ({
                    value: a.id,
                    label:
                      a.name +
                      " · " +
                      a.tag +
                      " · " +
                      farms.find((farm) => farm.id === a.farmId)?.name,
                  })),
              ]),
              f(
                "birthWeightKg",
                "জন্মের ওজন · Birth weight (kg)",
                "",
                "number",
                true,
              ),
            ]
          : []),
        f("name", "পশুর নাম · Animal name"),
        select(
          "species",
          "প্রজাতি · Species",
          (herd
            ? ["cattle", "buffalo"]
            : ["cattle", "goat", "buffalo", "sheep"]
          ).map((value) => ({
            value,
            label: value,
          })),
        ),
        f("breed", "জাত · Breed"),
        select(
          "sex",
          "লিঙ্গ · Sex",
          ["female", "male", "unknown"].map((value) => ({
            value,
            label: value,
          })),
        ),
        f("birthDate", "জন্ম · Birth date (YYYY-MM-DD)", "", "date"),
        f("weightKg", "ওজন · Weight (kg)", "", "number"),
        f("estimateMinor", "Estimate (poisha; 100 = BDT 1)", "", "number"),
        f("tag", "Tag (optional; generated if blank)", "", "text", true),
      ],
      async (v) => {
        await this.write("/animals", {
          ...v,
          ...(herd
            ? {
                motherId: v.motherId === "none" ? undefined : v.motherId,
                birthWeightKg: v.birthWeightKg || undefined,
              }
            : {}),
          ...(!v.tag ? { tag: undefined } : {}),
        });
        if (afterSave) await afterSave();
        else await this.home();
      },
    );
  }
  private editAnimal(animal: CareAnimal, afterSave?: () => Promise<void>) {
    this.form(
      `পশু সম্পাদনা · Edit animal · ${animal.name} · ${animal.tag}`,
      [
        f("name", "Animal name", animal.name),
        f("breed", "Breed", animal.breed),
        f("weightKg", "Weight (kg)", animal.weightKg, "number"),
        f(
          "estimateMinor",
          "Estimate (poisha; 100 = BDT 1)",
          animal.estimateMinor,
          "number",
        ),
      ],
      async (v) => {
        await this.write(`/animals/${animal.id}`, v, animal.version, "PATCH");
        if (afterSave) await afterSave();
        else await this.home();
      },
    );
  }
  async passport(id: string, cursor?: string) {
    const [passport, records, files] = await Promise.all([
      this.request<{
        animal: CareAnimal;
        vaccines?: {
          id: string;
          vaccine: string;
          verified: boolean;
          administered: string | null;
          due: string | null;
          enabled: boolean | null;
        }[];
        calf?: {
          origin: string;
          mother: string | null;
          birthWeight: string | null;
          maturedAt: string | null;
        };
        growth?: { kg: string; measuredAt: string }[];
        offspring?: { id: string; name: string }[];
        farm: { name: string; district: string; address: string };
      }>(`/animals/${id}/passport`),
      this.request<CarePage<CareRecord>>(
        `/animals/${id}/records?limit=25${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      ),
      this.all<{ id: string; purpose: string; createdAt: string }>(
        `/animals/${id}/files`,
      ),
    ]);
    const owner = passport.animal;
    const profile =
      this.view.profile ?? (await this.request<CareProfile>("/me"));
    this.returnTo = () => this.passport(id);
    this.emit({
      section: null,
      title: `${passport.animal.name} · পাসপোর্ট`,
      form: null,
      image: null,
      uploadAnimalId: id,
      uploadOwner: owner.ownerId === profile.userId,
      actions: [
        this.action("সব খামার · Back to workspace", () => this.home()),
        ...(owner.ownerId === profile.userId
          ? [
              ...((profile.features?.telemetry || profile.features?.extensionsSandbox) && owner.status === "ACTIVE"
                ? [this.action("পশুর সেন্সর · Animal sensor", () => this.animalSensor(id, owner.name))] : []),
              ...(passport.vaccines && owner.status === "ACTIVE"
                ? [
                    this.action(
                      "পুরোনো টিকা জানান · Report previous dose",
                      async () =>
                        this.form(
                          "খামারির তথ্য · Unverified history",
                          [
                            f("vaccine", "টিকার নাম · Vaccine"),
                            f(
                              "administeredOn",
                              "টিকার তারিখ · Given on (YYYY-MM-DD)",
                              "",
                              "date",
                            ),
                          ],
                          async (values) => {
                            await this.write(
                              `/animals/${id}/vaccinations/reports`,
                              values,
                            );
                            await this.passport(id);
                          },
                        ),
                    ),
                  ]
                : []),
              this.action("নতুন পর্যবেক্ষণ · Add observation", async () =>
                this.form(
                  "Farmer observation",
                  [
                    f(
                      "note",
                      "Observation (not a signed diagnosis)",
                      "",
                      "multiline",
                    ),
                  ],
                  async (v) => {
                    await this.write(`/animals/${id}/observations`, v);
                    await this.passport(id);
                  },
                ),
              ),
            ]
          : []),
        ...(records.nextCursor
          ? [
              this.action("Older / next records", () =>
                this.passport(id, records.nextCursor!),
              ),
            ]
          : []),
      ],
      cards: [
        {
          id,
          group: "পাসপোর্ট সারাংশ · Passport summary",
          title: `${passport.animal.name} · ${passport.animal.tag}`,
          lines: [
            `${owner.species} · ${owner.breed} · ${owner.sex} · ${owner.status}`,
            `Born ${owner.birthDate.slice(0, 10)} · ${(() => {
              const months = Math.max(
                0,
                Math.floor(
                  (Date.now() - Date.parse(owner.birthDate)) / (30.4375 * 86400000),
                ),
              );
              const yrs = Math.floor(months / 12);
              const rem = months % 12;
              return yrs > 0 ? `${yrs} yr ${rem} mo` : `${rem} mo`;
            })()} · ${owner.weightKg} kg`,
            ...(owner.estimateMinor
              ? [`Estimated value: ${formatDisplayBdt(owner.estimateMinor, { comma: true })}`]
              : []),
            `${passport.farm.name} · ${passport.farm.district}`,
            passport.farm.address,
            ...(passport.calf
              ? [
                  passport.calf.maturedAt
                    ? "প্রাপ্তবয়স্ক · Adult"
                    : "বাছুর · Calf",
                  "বয়স · Age (days) " +
                    Math.max(
                      0,
                      Math.floor(
                        (Date.now() + 21600000 - Date.parse(owner.birthDate)) /
                          86400000,
                      ),
                    ),
                  "উৎস · " +
                    (passport.calf.origin === "born" ? "খামারে জন্ম" : "কেনা"),
                  "মা · Mother " + (passport.calf.mother ?? "—"),
                  "জন্মের ওজন · Birth weight " +
                    (passport.calf.birthWeight
                      ? passport.calf.birthWeight + " kg"
                      : "—"),
                  ...(passport.growth ?? []).map(
                    (g) => careTime(g.measuredAt) + " · " + g.kg + " kg",
                  ),
                ]
              : []),
          ],
          actions: [
            ...(passport.offspring ?? []).map((child) =>
              this.action("সন্তান · " + child.name, () =>
                this.passport(child.id),
              ),
            ),
            ...(passport.calf &&
            !passport.calf.maturedAt &&
            owner.status === "ACTIVE"
              ? [
                  this.action("প্রাপ্তবয়স্ক করুন · Mark as adult", async () =>
                    this.form(
                      "প্রাপ্তবয়স্ক করুন · Mark as adult",
                      [
                        f(
                          "confirm",
                          "নিশ্চিত করুন · Confirm",
                          "false",
                          "check",
                        ),
                      ],
                      async (v) => {
                        if (v.confirm !== "true") throw new CareFailure(400);
                        const { name, breed, weightKg, estimateMinor } = owner;
                        await this.write(
                          `/animals/${id}`,
                          {
                            name,
                            breed,
                            weightKg,
                            estimateMinor,
                            mature: true,
                          },
                          owner.version,
                          "PATCH",
                        );
                        await this.passport(id);
                      },
                    ),
                  ),
                ]
              : []),
          ],
        },
        ...(passport.vaccines
          ? [
              {
                id: "vaccine-card",
                group: "পাসপোর্ট সারাংশ · Passport summary",
                title: "টিকা কার্ড · Vaccinations",
                lines: passport.vaccines.length
                  ? passport.vaccines.flatMap((v) => [
                      v.vaccine +
                        " · " +
                        (v.verified
                          ? "চিকিৎসক · Vet signed"
                          : "খামারি · Unverified"),
                      ...(v.administered
                        ? ["দেওয়া হয়েছে · Given " + v.administered]
                        : []),
                      ...(v.due
                        ? [
                            (v.enabled === false
                              ? "নিষ্ক্রিয় · Inactive"
                              : Date.parse(v.due) < Date.now()
                                ? "সময় পেরিয়েছে · Overdue"
                                : "পরবর্তী · Upcoming") +
                              " · " +
                              careTime(v.due),
                          ]
                        : []),
                    ])
                  : ["টিকার তথ্য নেই · No recorded doses"],
                actions: [],
              },
            ]
          : []),
        ...records.items.map((row) => ({
          id: row.id,
          group: "চিকিৎসা ইতিহাস · Clinical records",
          title: `${row.kind} · ${row.source === "VET" ? "Signed veterinary record" : "Farmer observation"}`,
          lines: [
            careTime(row.createdAt),
            row.note,
            ...(row.amendsId ? [`Amends record ${row.amendsId}`] : []),
          ],
          actions: [
            ...(row.prescription
              ? [
                  this.action("প্রেসক্রিপশন · Prescription", () =>
                    this.prescription(row.prescription!.id),
                  ),
                ]
              : []),
            ...(row.vetId === profile.userId
              ? [
                  this.action("Append correction", async () =>
                    this.form(
                      "Clinical correction (original remains unchanged)",
                      [
                        f("note", "Correction", "", "multiline"),
                        f("reason", "Reason"),
                      ],
                      async (v) => {
                        await this.write(`/records/${row.id}/amendments`, v);
                        await this.passport(id);
                      },
                    ),
                  ),
                ]
              : []),
          ],
        })),
        ...files.map((file) => ({
          id: file.id,
          group: "সংযুক্ত ছবি ও প্রমাণ · Photos & evidence",
          title: file.purpose,
          lines: [
            file.purpose === "animal-photo"
              ? "পশুর ছবি · Animal photo"
              : file.purpose === "clinical-evidence"
                ? "চিকিৎসার প্রমাণ · Clinical evidence"
                : file.purpose,
            careTime(file.createdAt),
          ],
          actions: [
            this.action("View private image", () => this.viewFile(file.id)),
          ],
        })),
      ],
    });
    this.watchList(() => this.passport(id, cursor));
  }
  async animalSensor(animalId: string, name: string) {
    const sensor = await this.request<SensorView>(`/animals/${animalId}/telemetry`);
    const binding = sensor.activeBinding;
    const statuses: Record<SensorView["status"], string> = {
      UNPAIRED: "সেন্সর যুক্ত নেই · No sensor paired",
      WAITING: "প্রথম রিডিংয়ের অপেক্ষায় · Waiting for the first reading",
      CONNECTED: "সাম্প্রতিক রিডিং পাওয়া গেছে · Recent reading received",
      DISCONNECTED: "নতুন রিডিং আসছে না · Sensor readings have stopped",
    };
    const pair = async () => this.form("সেন্সর যুক্ত করুন · Pair sensor", [
      { ...f("deviceId", "ডিভাইস আইডি · Device ID"), maxLength: 36 },
      { ...f("pairingCode", "একবার ব্যবহারযোগ্য কোড · One-time pairing code", "", "secret"), maxLength: 64 },
    ], async values => {
      const deviceId = required(values, "deviceId");
      const provisioningSecret = required(values, "pairingCode");
      if (!/^[a-f0-9]{64}$/.test(provisioningSecret)) throw new CareFailure(400);
      await this.write(`/animals/${animalId}/device-bindings`, { deviceId, provisioningSecret });
      await this.animalSensor(animalId, name);
    });
    const unpair = async () => this.form("সেন্সর বিচ্ছিন্ন করুন · Unpair sensor", [
      f("confirm", "আবার যুক্ত করতে নতুন কোড লাগবে · Pairing again requires a new code", "false", "check"),
    ], async () => {
      await this.write(`/device-bindings/${binding!.id}`, {}, undefined, "DELETE");
      await this.animalSensor(animalId, name);
    });
    this.emit({ section: null, title: `${name} · সেন্সর / Sensor`, form: null, image: null, uploadAnimalId: null,
      actions: [this.action("পাসপোর্ট · Back to passport", () => this.passport(animalId)),
        this.action("সেন্সর সতর্কতা · Sensor alerts", () => this.sensorAlerts()),
        binding ? this.action("বিচ্ছিন্ন করুন · Unpair", unpair) : this.action("যুক্ত করুন · Pair sensor", pair)],
      cards: [{ id: "sensor-status", title: statuses[sensor.status], lines: binding ? [
        binding.device.serialNumber,
        ...(binding.lastObservedAt ? [`সর্বশেষ · Last reading ${careTime(binding.lastObservedAt)}`] : []),
        `গত সর্বোচ্চ ৭ দিনে · Readings in up to 7 days ${sensor.sampleCount}`,
        ...(sensor.missingSampleRatio !== null ? [`প্রত্যাশিত রিডিং অনুপস্থিত · Missed intervals ${Math.round(sensor.missingSampleRatio * 100)}%`] : []),
      ] : [], actions: [] }, ...sensor.items.map(item => ({ id: item.id, title: careTime(item.observedAt), lines: [
        `সেন্সরের তাপমাত্রা · Sensor temperature ${item.temperatureC} °C`,
        `হৃদস্পন্দন · Heart rate ${item.heartRateBpm} bpm`,
        `চলাচল সূচক · Activity index ${item.activityIndex}/100`,
        `ব্যাটারি · Battery ${item.batteryPct}%`,
      ], actions: [] }))],
    });
    this.watchList(() => this.animalSensor(animalId, name));
  }

  async sensorAlerts(cursor?: string) {
    const alerts = await this.request<CarePage<SensorAlert>>(`/alerts${cursor ? `?cursor=${encodeURIComponent(cursor)}` : ""}`);
    this.emit({ section: null, title: "সেন্সর সতর্কতা · Sensor alerts", form: null, image: null, uploadAnimalId: null,
      actions: [this.action("ফিরে যান · Back to workspace", () => this.home()),
        ...(alerts.nextCursor ? [this.action("পরবর্তী · Next", () => this.sensorAlerts(alerts.nextCursor!))] : [])],
      cards: alerts.items.length ? alerts.items.map(alert => this.sensorAlertCard(alert, () => this.sensorAlerts(cursor)))
        : [{ id: "sensor-alert-empty", title: "কোনো সেন্সর সতর্কতা নেই · No sensor alerts", lines: [], actions: [] }],
    });
    this.watchList(() => this.sensorAlerts(cursor));
  }

  private sensorAlertCard(alert: SensorAlert, refresh: () => Promise<void>): CareCard {
    const animal = alert.animal;
    return { id: alert.id, title: alert.title, lines: [...(animal ? [`${animal.name} · ${animal.tag}`] : []), alert.summary, careTime(alert.createdAt),
      alert.status === "ACKNOWLEDGED" ? "স্বীকৃত · Acknowledged" : "পর্যালোচনা বাকি · Needs review"],
      actions: [...(animal ? [this.action("পশুর সেন্সর · Animal sensor", () => this.animalSensor(animal.id, animal.name))] : []),
        ...(alert.status === "ACKNOWLEDGED" ? [] : [this.action("স্বীকার করুন · Acknowledge", async () => {
        await this.write(`/alerts/${alert.id}/acknowledgement`, {}, alert.version);
        await refresh();
      })])] };
  }

  async upload(animalId: string, bytes: ArrayBuffer, contentType: string, evidence = false) {
    const purpose = this.view.uploadOwner && !evidence ? "animal-photo" : "clinical-evidence";
    if (
      !["image/png", "image/jpeg"].includes(contentType) ||
      !bytes.byteLength ||
      bytes.byteLength > 1048576
    )
      throw new Error("Choose a PNG or JPEG image up to 1 MiB.");
    const fingerprint = `upload:${animalId}:${purpose}:${bytes.byteLength}:${Array.from(new Uint8Array(bytes)).join(",")}`;
    let key = this.keys.get(fingerprint);
    if (!key) {
      key = this.newKey();
      this.keys.set(fingerprint, key);
    }
    const file = await this.request<{ id: string }>(`/files/uploads`, {
      method: "POST",
      key,
      body: {
        animalId,
        purpose,
        contentType,
        sizeBytes: bytes.byteLength,
      },
    });
    const state = await this.request<{ status: string; sha256: string | null }>(
      `/files/${file.id}`,
    );
    let sha256 = state.sha256;
    if (state.status === "PENDING")
      sha256 = (
        await this.request<{ sha256: string }>(`/files/${file.id}/content`, {
          method: "PUT",
          raw: bytes,
          contentType,
        })
      ).sha256;
    if (state.status !== "READY")
      await this.write(`/files/${file.id}/completion`, { sha256 });
    this.keys.delete(fingerprint);
    if (purpose === "clinical-evidence") {
      await this.passport(animalId);
      return;
    }
    const { animal } = await this.request<{ animal: CareAnimal }>(
      `/animals/${animalId}/passport`,
    );
    if (animal.ownerId === this.identity)
      await this.write(
        `/animals/${animalId}`,
        {
          name: animal.name,
          breed: animal.breed,
          weightKg: animal.weightKg,
          estimateMinor: animal.estimateMinor,
          photoFileId: file.id,
        },
        animal.version,
        "PATCH",
      );
    await this.passport(animalId);
  }
  async viewFile(id: string) {
    const data = await this.request<ArrayBuffer>(`/files/${id}/download`, {
      binary: true,
    });
    this.emit({
      image: `data:image/png;base64,${careBase64(new Uint8Array(data))}`,
    });
  }
  private async prescription(id: string) {
    const rx = await this.request<CarePrescription>(`/prescriptions/${id}`);
    this.emit({
      section: null,
      title: "প্রেসক্রিপশন · Signed prescription",
      uploadAnimalId: null,
      form: null,
      cards: [
        {
          id: rx.id,
          title: careTime(rx.signedAt),
          lines: [
            rx.advice,
            ...rx.items.map(
              (m) =>
                `${m.medicineName} · ${m.dose} · ${m.frequency} · ${m.days} day(s)`,
            ),
          ],
          actions: [],
        },
      ],
      actions: [this.action("ফিরে যান · Back", this.returnTo)],
    });
    this.watchList(() => this.prescription(id));
  }
  async directory(animals: CareAnimal[], query = "") {
    const vets = await this.all<{
      id: string;
      displayName: string;
      professional: { district: string; species: string[]; bio: string } | null;
    }>(`/vets${query}`);
    this.emit({
      section: null,
      title: "যাচাইকৃত পশু চিকিৎসক · Verified vets",
      uploadAnimalId: null,
      form: null,
      cards: vets.map((v) => ({
        id: v.id,
        title: v.displayName,
        lines: [
          "Verified credential",
          ...(v.professional
            ? [
                v.professional.district,
                v.professional.species.join(", "),
                v.professional.bio,
              ]
            : ["Practice details not supplied"]),
        ],
        actions: this.view.profile?.features?.appointmentBooking ? [
          this.action("Available times", () =>
            this.bookingSlots(v.id, animals, undefined, v.displayName),
          ),
        ] : [],
      })),
      actions: [
        this.action("Back to workspace", () => this.home()),
        this.action("Search vets", async () =>
          this.form(
            "Find a verified vet",
            [
              f("search", "Vet name", "", "text", true),
              f("district", "District", "", "text", true),
              {
                ...select("species", "Species", [
                  { value: "", label: "All species" },
                  ...["cattle", "goat", "buffalo", "sheep"].map((value) => ({
                    value,
                    label: value,
                  })),
                ]),
                optional: true,
              },
            ],
            async (v) => {
              const values = Object.entries(v)
                .filter(([, value]) => !!value)
                .map(
                  ([k, value]) =>
                    `${encodeURIComponent(k)}=${encodeURIComponent(value)}`,
                )
                .join("&");
              await this.directory(animals, values ? `?${values}` : "");
            },
          ),
        ),
      ],
    });
    this.watchList(async () => this.directory(await this.all<CareAnimal>("/animals"), query));
  }
  private async professionalForm() {
    const profile = await this.request<{
      professional: {
        district: string;
        species: string[];
        bio: string;
        version: number;
      } | null;
    }>(`/vets/${this.view.profile!.userId}`);
    const current = profile.professional;
    this.form(
      "Professional profile (self-reported practice details)",
      [
        f("district", "District", current?.district),
        f("bio", "Practice description", current?.bio, "multiline"),
        ...["cattle", "goat", "buffalo", "sheep"].map((value) =>
          f(
            value,
            `Treats ${value}`,
            String(current?.species.includes(value) ?? false),
            "check",
            true,
          ),
        ),
      ],
      async (v) => {
        const species = ["cattle", "goat", "buffalo", "sheep"].filter(
          (value) => v[value] === "true",
        );
        if (!species.length) throw new CareFailure(400);
        await this.write(
          "/vets/me/profile",
          { district: v.district, bio: v.bio, species },
          current?.version ?? 0,
          "PUT",
        );
        await this.home();
      },
    );
  }

  private async urgentPatients(animals: CareAnimal[]) {
    const active = animals.filter(animal => animal.status === "ACTIVE");
    this.emit({
      section: null, title: "জরুরি ভিজিট · Choose an animal", form: null, image: null, uploadAnimalId: null,
      notice: active.length ? "If your animal needs immediate help, contact a local veterinarian directly. A request does not guarantee a response." : "No active animals are available.",
      actions: [this.action("Back to visits", () => this.home("visits"))],
      cards: active.map(animal => ({
        id: animal.id, title: `${animal.name} · ${animal.tag}`, lines: [animal.species],
        actions: [this.action("জরুরি সময় দেখুন · Check urgent times", () => this.urgentTimes(animal))],
      })),
    });
    this.watchList(async () => this.urgentPatients(await this.all<CareAnimal>("/animals")));
  }

  private async urgentTimes(animal: CareAnimal) {
    const { items, windowMinutes } = await this.request<{
      items: (CareSlot & { vetName: string; district: string })[]; windowMinutes: number;
    }>(`/animals/${animal.id}/urgent-slots`);
    const patient = `${animal.name} · ${animal.tag}`;
    this.emit({
      section: null, title: `জরুরি ভিজিট · ${patient}`, form: null, image: null, uploadAnimalId: null,
      notice: items.length
        ? `Open times in your district within ${windowMinutes} minutes. The vet must accept your request. Arrival time is not guaranteed.`
        : `No matching vet has an open time in the next ${windowMinutes} minutes. No request was sent. Contact a local veterinarian directly.`,
      actions: [
        this.action("Back to visits", () => this.home("visits")),
        this.action("Find a vet", async () => this.directory(await this.all<CareAnimal>("/animals"))),
      ],
      cards: items.map(slot => ({
        id: slot.id, title: slot.vetName, lines: [slot.district, careTime(slot.startsAt), "Farm visit · BDT 0"],
        actions: [this.action("জরুরি অনুরোধ · Request urgent visit", async () => {
          this.form(`Urgent visit · ${patient} · ${slot.vetName} · ${careTime(slot.startsAt)} · BDT 0`, [
            f("reason", "কারণ · Reason", "", "multiline"),
            f("consent", CONSENT, "false", "check"),
          ], async values => {
            try {
              await this.write("/appointments", {
                animalId: animal.id, slotId: slot.id, mode: "visit", urgent: true,
                reason: values.reason, consent: true, consentVersion: "care-v1",
              });
            } catch (error) {
              if (!(error instanceof CareFailure) || error.status !== 409) throw error;
              await this.urgentTimes(animal);
              throw new Error("This time is no longer available. No request was sent. Check the updated times or contact a local veterinarian directly.");
            }
            await this.home("visits");
          });
        })],
      })),
    });
    // Time itself changes which slots qualify, even if nobody edits the schedule.
    this.watchList(() => this.urgentTimes(animal), true);
  }

  private async bookingSlots(
    vetId: string,
    animals: CareAnimal[],
    appointment?: CareAppointment,
    vetName?: string,
  ) {
    const slots = await this.request<{ items: CareSlot[] }>(
      `/vets/${vetId}/slots`,
    );
    this.emit({
      section: null,
      title: ["সময় নির্বাচন · Available times", vetName].filter(Boolean).join(" · "),
      notice: slots.items.length ? "" : "No open times. Choose another veterinarian or check again later.",
      uploadAnimalId: null,
      form: null,
      actions: [this.action("Back to workspace", () => this.home())],
      cards: slots.items.map((slot) => ({
        id: slot.id,
        title: careTime(slot.startsAt),
        lines: ["30 minutes · BDT 0", ...(appointment?.urgent ? ["Rescheduling changes this to a regular visit."] : [])],
        actions: [
          this.action(
            appointment ? "Reschedule here" : "Book this time",
            async () => {
              if (!appointment && !animals.some((a) => a.status === "ACTIVE"))
                throw new Error("Register an active animal first.");
              this.form(
                appointment
                  ? `Reschedule${appointment.urgent ? " as a regular visit" : ""} · ${appointment.animal?.name ?? "Appointment"} · ${careTime(slot.startsAt)} (vet must accept again)`
                  : `বুকিং · Book care · ${vetName ?? "Veterinarian"} · ${careTime(slot.startsAt)}`,
                appointment
                  ? [f("consent", CONSENT, "false", "check")]
                  : [
                      select(
                        "animalId",
                        "Animal",
                        animals
                          .filter((a) => a.status === "ACTIVE")
                          .map((a) => ({
                            value: a.id,
                            label: `${a.name} · ${a.tag}`,
                          })),
                      ),
                      select("mode", "Appointment type", [
                        { value: "visit", label: "Farm visit" },
                        {
                          value: "video",
                          label:
                            "Remote consultation (vet coordinates the call)",
                        },
                      ]),
                      f("reason", "কারণ · Reason", "", "multiline"),
                      f("consent", CONSENT, "false", "check"),
                    ],
                async (v) => {
                  if (appointment)
                    await this.write(
                      `/appointments/${appointment.id}/reschedule`,
                      { slotId: slot.id, consent: true },
                      appointment.version,
                    );
                  else
                    await this.write("/appointments", {
                      animalId: v.animalId,
                      slotId: slot.id,
                      mode: v.mode,
                      reason: v.reason,
                      consent: true,
                      consentVersion: "care-v1",
                    });
                  await this.home();
                },
              );
            },
          ),
        ],
      })),
    });
    this.watchList(async () => this.bookingSlots(
      vetId, appointment ? [] : await this.all<CareAnimal>("/animals"), appointment, vetName,
    ));
  }
  private appointmentCard(
    row: CareAppointment,
    profile: CareProfile,
  ): CareCard {
    const owner = row.farmerId === profile.userId;
    const vet =
      row.vetId === profile.userId &&
      profile.memberships.some((m) => m.role === "VET");
    const active = ["REQUESTED", "ACCEPTED"].includes(row.status);
    const consent = row.consentActive !== false;
    const expiredRequest = row.urgent && row.status === "REQUESTED" && Date.parse(row.endsAt) <= Date.now();
    const patient = row.animal ? `${row.animal.name} · ${row.animal.tag}` : "";
    const visit = [patient, owner ? row.vetName : row.farmer?.displayName, careTime(row.startsAt)].filter(Boolean).join(" · ");
    return {
      id: row.id,
      title: `${row.urgent ? "জরুরি ভিজিট · Urgent visit" : "ভিজিট · Appointment"}${patient ? " · " + patient : ""}`,
      lines: [
        row.status,
        ...(!consent ? ["এই ভিজিটের অনুমতি নেই · Vet access for this appointment has ended."] : []),
        ...(expiredRequest ? ["This time has passed without acceptance. Contact a local veterinarian directly."] : []),
        ...(row.urgent && row.status === "REQUESTED" && owner && consent && !expiredRequest
          ? ["Awaiting the vet’s acceptance. For immediate help contact a local veterinarian directly."] : []),
        ...(owner && row.vetName ? [`পশু চিকিৎসক · ${row.vetName}`] : []),
        ...(row.farmer ? [row.farmer.displayName] : []),
        careTime(row.startsAt),
        `${row.mode} · ${row.reason}`,
        ...(row.decisionNote ? [row.decisionNote] : []),
      ],
      actions: [
        this.action("Patient passport", () => this.passport(row.animalId)),
        ...(consent && profile.features?.consultationVideo && row.mode === "video" &&
          (owner || vet) && ["ACCEPTED", "IN_PROGRESS"].includes(row.status)
          ? [this.action("ভিডিওতে যোগ দিন · Join video consultation", () => this.joinVideo(row.id))]
          : []),
        ...(active
          ? [
              this.action("Cancel appointment", async () =>
                this.form(
                  `Cancel appointment · ${visit}`,
                  [f("reason", "Reason"), f("confirm", "Cancel this appointment", "false", "check")],
                  async (v) => {
                    await this.write(
                      `/appointments/${row.id}/cancellation`,
                      { reason: v.reason },
                      row.version,
                    );
                    await this.home();
                  },
                ),
              ),
            ]
          : []),
        ...(owner && consent
          ? [
              this.action("Withdraw vet access", async () =>
                this.form(
                  `Withdraw access immediately · ${visit}`,
                  [
                    f(
                      "confirm",
                      "I want to withdraw this vet’s access.",
                      "false",
                      "check",
                    ),
                  ],
                  async () => {
                    await this.write(
                      `/appointments/${row.id}/consent-withdrawal`,
                    );
                    await this.home();
                  },
                ),
              ),
              ...(active
                ? [
                    this.action("Reschedule", () =>
                      this.bookingSlots(row.vetId, [], row),
                    ),
                  ]
                : []),
            ]
          : []),
        ...(vet && row.status === "REQUESTED"
          ? (["accept", "reject"] as const).filter(decision => !expiredRequest || decision === "reject").map((decision) =>
              this.action(
                decision === "accept"
                  ? "Accept appointment"
                  : "Reject appointment",
                async () =>
                  this.form(
                    `${decision === "accept" ? "ভিজিট গ্রহণ · Accept appointment" : "ভিজিট প্রত্যাখ্যান · Reject appointment"} · ${visit}`,
                    [
                      f("note", "সিদ্ধান্তের কারণ · Decision note"),
                      f("confirm", "এই ভিজিটের সিদ্ধান্ত নিশ্চিত করুন · Confirm this decision for the appointment above", "false", "check"),
                    ],
                    async (v) => {
                      await this.write(
                        `/appointments/${row.id}/decision`,
                        { decision, note: v.note },
                        row.version,
                      );
                      await this.home();
                    },
                  ),
              ),
            )
          : []),
        ...(vet && row.status === "ACCEPTED"
          ? [
              this.action("Start consultation", async () => {
                await this.write(
                  `/appointments/${row.id}/consultations`,
                  {},
                  row.version,
                );
                await this.home();
                this.emit({
                  notice:
                    "চিকিৎসা শুরু হয়েছে — এখন টিকা রেকর্ড বা প্রেসক্রিপশন স্বাক্ষর করুন · Consultation started — record vaccination or sign prescription.",
                });
              }),
            ]
          : []),
        ...(vet && row.status === "IN_PROGRESS"
          ? [
              ...(profile.features?.vaccines
                ? [
                    this.action("টিকা · Vaccination visit", async () =>
                      this.form(
                        "টিকার তথ্য স্বাক্ষর করুন · Sign vaccination visit",
                        [
                          f("vaccine", "টিকার নাম · Vaccine"),
                          select("mode", "অবস্থা · Status", [
                            {
                              value: "schedule",
                              label: "সময় নির্ধারণ · Schedule only",
                            },
                            {
                              value: "given",
                              label: "আজ দেওয়া হয়েছে · Given today",
                            },
                          ]),
                          f(
                            "due",
                            "পরবর্তী তারিখ · Next dose (YYYY-MM-DD, 09:00 Bangladesh)",
                            "",
                            "date",
                            true,
                          ),
                          f(
                            "confirm",
                            "তথ্য নিশ্চিত করুন · Confirm and complete visit",
                            "false",
                            "check",
                          ),
                        ],
                        async (v) => {
                          if (v.mode === "schedule" && !v.due)
                            throw new CareFailure(400);
                          await this.write(
                            `/consultations/${row.id}/vaccinations`,
                            {
                              vaccine: v.vaccine,
                              administered: v.mode === "given",
                              ...(v.due
                                ? { nextDue: v.due + "T03:00:00Z" }
                                : {}),
                            },
                            row.version,
                          );
                          await this.home();
                        },
                      ),
                    ),
                  ]
                : []),
              this.action("Sign consultation & prescription", async () =>
                this.completion(row),
              ),
            ]
          : []),
      ],
    };
  }
  private completion(row: CareAppointment) {
    this.form(
      "Consultation · sign once, correct by amendment",
      [
        select(
          "kind",
          "Record type",
          ["checkup", "vaccination", "treatment"].map((value) => ({
            value,
            label: value,
          })),
        ),
        f("diagnosis", "Clinical finding", "", "multiline"),
        f("advice", "Advice", "", "multiline"),
        f(
          "followUpAt",
          "Follow-up UTC (optional, e.g. 2030-01-01T10:00:00Z)",
          "",
          "text",
          true,
        ),
      ],
      async (v) => {
        const medicines = [];
        for (let i = 0; v[`medicine${i}Name`] !== undefined; i++) {
          const days = Number(required(v, `medicine${i}Days`));
          if (!Number.isInteger(days) || days < 1 || days > 365)
            throw new CareFailure(400);
          medicines.push({
            name: required(v, `medicine${i}Name`),
            dose: required(v, `medicine${i}Dose`),
            frequency: required(v, `medicine${i}Frequency`),
            days,
          });
        }
        const rawFollowUp = v.followUpAt?.trim();
        const followUpAt = rawFollowUp
          ? /^\d{4}-\d{2}-\d{2}$/.test(rawFollowUp)
            ? `${rawFollowUp}T03:00:00Z`
            : rawFollowUp
          : undefined;
        const result = await this.write<{ prescriptionId: string }>(
          `/consultations/${row.id}/completion`,
          {
            kind: v.kind,
            diagnosis: v.diagnosis,
            advice: v.advice,
            medicines,
            ...(followUpAt ? { followUpAt } : {}),
          },
          row.version,
        );
        await this.home();
        this.returnTo = () => this.passport(row.animalId);
        await this.prescription(result.prescriptionId);
      },
      true,
    );
  }
  async openSchedule() {
    return this.schedule();
  }
  async openDiseaseAlerts() {
    return this.areaWarnings();
  }
  async openProfessionalProfile() {
    return this.professionalForm();
  }
  async openVetDirectory() {
    const animals = await this.all<CareAnimal>("/animals");
    return this.directory(animals);
  }
  async openVetAdvisories() {
    return this.vetAdvisories();
  }
  private async schedule(after?: string) {
    const endpoint = "/vets/me/availability";
    const schedule = await this.request<{ version: number; items: CareSlot[]; nextAfter?: string }>(
      endpoint + (after ? "?after=" + encodeURIComponent(after) : ""),
    );
    const change = async (action: "add" | "withdraw", startsAt: string[]) => {
      try {
        await this.write(endpoint, { action, startsAt }, schedule.version, "PATCH");
      } catch (error) {
        if (!(error instanceof CareFailure) || error.status !== 409) throw error;
        await this.schedule(after);
        throw new Error("The schedule changed or these times overlap. Check the latest times before trying again.");
      }
      await this.schedule(action === "withdraw" ? after : undefined);
    };
    this.emit({
      title: "আমার সময়সূচি · My availability", section: null, form: null, image: null, uploadAnimalId: null,
      notice: schedule.items.length ? "" : "No upcoming times on this page.",
      actions: [
        this.action("Back to visits", () => this.home("visits")),
        this.action("সময় যোগ করুন · Add visit times", async () => {
          this.form("৩০ মিনিটের ভিজিট · Add 30-minute visits within 90 days", [
            f("date", "তারিখ · Date (YYYY-MM-DD)", careDhakaDate(), "date"),
            f("time", "শুরুর সময় · Bangladesh time (HH:MM)", "", "time"),
            select("count", "পরপর ভিজিট · Consecutive visits",
              Array.from({ length: 8 }, (_, i) => ({ value: String(i + 1), label: `${i + 1} · ${(i + 1) * 30} min` }))),
            f("confirm", "Publish these times for farmers to book", "false", "check"),
          ], async values => change("add", visitStartTimes(values.date!, values.time!, values.count!)));
        }),
        ...(after ? [this.action("First page", () => this.schedule())] : []),
        ...(schedule.nextAfter ? [this.action("Next times", () => this.schedule(schedule.nextAfter))] : []),
      ],
      cards: schedule.items.map(slot => ({
        id: slot.id, title: careTime(slot.startsAt),
        lines: [slot.status === "OPEN" ? "খালি · Open" : "সংরক্ষিত · Booked", "30 minutes"],
        actions: slot.status === "OPEN" ? [
          this.action("সময় সরান · Withdraw time", async () => {
            this.form(`Withdraw · ${careTime(slot.startsAt)}`, [
              f("confirm", "Remove only this open time", "false", "check"),
            ], async () => change("withdraw", [slot.startsAt]));
          }),
        ] : [],
      })),
    });
    this.watchList(() => this.schedule(after));
  }
  async registerPhone(token: string, spoken: boolean, projectId: string, previousHandle?: string) {
    return this.write<{ handle: string }>("/me/push-device", { token, spoken, enabled: true, projectId, previousHandle });
  }

  async revokePhone(handle: string) {
    await this.write("/me/push-device/revoke", { handle });
  }
  async spokenNavigation(command: string) {
    if (!this.view.profile?.features?.voice || this.view.form) return;
    const features = this.view.profile.features;
    const isVet = this.view.profile.memberships.some((m) => m.role === "VET");
    await this.act(async () => {
      switch (command) {
        case "home":
          return this.home();
        case "animals":
          return this.home("animals");
        case "visits":
          return this.home("visits");
        case "prescriptions":
          return this.home("prescriptions");
        case "inbox":
          return this.notifications("", true);
        case "support":
          return this.supportHistory();
        case "findVet":
          if (!isVet) {
            return this.directory(await this.all<CareAnimal>("/animals"));
          }
          break;
        case "urgent":
          if (!isVet && features.appointmentBooking) {
            return this.urgentPatients(await this.all<CareAnimal>("/animals"));
          }
          break;
        case "alerts":
          if (features.alerts) return this.areaWarnings();
          break;
        case "calf":
          if (features.calves) {
            const [farms, animals] = await Promise.all([
              this.all<CareFarm>("/farms"),
              this.all<CareAnimal>("/animals"),
            ]);
            return this.animalForm(farms, animals);
          }
          break;
        case "vaccines":
          if (features.vaccines) {
            return this.vaccineSchedule();
          }
          break;
        case "advisory":
          if (features.vetAdvisory && !isVet) return this.vetAdvisories();
          if (features.extensionsSandbox && !isVet) {
            const animals = await this.all<CareAnimal>("/animals");
            if (animals.length) return this.aiTriageForm(animals);
          }
          break;
        case "pharmacy":
          if (features.extensionsSandbox) return this.pharmacyCatalog();
          break;
        case "content":
          if (features.educationalContent || features.extensionsSandbox) {
            return this.publishedContent();
          }
          break;
      }
      throw new Error("এই নির্দেশটি এখন ব্যবহার করা যাচ্ছে না।");
    });
  }
  private async vaccineSchedule() {
    const page = await this.request<{
      items: { id: string; name: string; vaccine: string; due: string }[];
    }>("/vaccination-schedule");
    this.emit({
      section: null,
      title: "পরবর্তী টিকা · Vaccination schedule",
      form: null,
      image: null,
      uploadAnimalId: null,
      actions: [this.action("ফিরুন · Back", () => this.home())],
      notice: page.items.length ? "" : "নির্ধারিত টিকা নেই",
      cards: page.items.map((r, i) => ({
        id: r.id + "-" + i,
        title: r.name,
        lines: [r.vaccine, careTime(r.due)],
        actions: [this.action("টিকা কার্ড · Card", () => this.passport(r.id))],
      })),
    });
    this.watchList(() => this.vaccineSchedule());
  }
  private async chooseArea() {
    const list = await this.request<AreaList>("/local-areas");
    const districts = [...new Set(list.items.map((a) => a.district))].sort(
      (a, b) => a.localeCompare(b, "bn"),
    );
    this.emit({
      section: null,
      title: "জেলা নির্বাচন করুন · Select district",
      form: null,
      image: null,
      uploadAnimalId: null,
      actions: [this.action("ফিরুন · Back", () => this.home())],
      cards: districts.map((district) => ({
        id: district,
        title: district,
        lines: [],
        actions: [
          this.action("উপজেলা বাছুন · Select upazila", async () =>
            this.form(
              district,
              [
                select(
                  "area",
                  "উপজেলা · Alert area",
                  list.items
                    .filter((a) => a.district === district)
                    .map((a) => ({ label: a.upazila, value: a.code })),
                ),
                f(
                  "confirm",
                  "এই এলাকার খবর চাই · Confirm area",
                  "false",
                  "check",
                ),
              ],
              async (v) => {
                await this.write("/me/area", {
                  area: v.area,
                  version: list.current?.version ?? 0,
                });
                await this.home();
              },
            ),
          ),
        ],
      })),
    });
  }
  async areaWarnings() {
    const [areas, warnings] = await Promise.all([
      this.request<AreaList>("/local-areas"),
      this.request<{ items: WarningRow[] }>("/area-warnings"),
    ]);
    const local = areas.items.find((a) => a.code === areas.current?.area);
    const vet = this.view.profile?.memberships.some((m) => m.role === "VET");
    const editor = (area: LocalArea, row?: WarningRow) => {
      const choice = (key: keyof WarningRow, label: string, values: string[]) =>
        select(
          key,
          label,
          values.map((value) => ({
            value,
            label: warningLabels[value] + " · " + value,
          })),
          String(row?.[key] ?? values[0]),
        );
      this.form(
        "সতর্কতা · " + area.upazila + ", " + area.district,
        [
          ...(!row
            ? [
                select("reach", "বিস্তার · Reach", [
                  { value: "local", label: area.upazila },
                  { value: "wide", label: "সমগ্র জেলা · " + area.district },
                ]),
              ]
            : []),
          choice(
            "state",
            "অবস্থা · Status",
            row
              ? ["suspected", "confirmed", "resolved", "withdrawn"]
              : ["suspected", "confirmed"],
          ),
          choice("disease", "রোগ · Disease", [
            "FMD",
            "LSD",
            "PPR",
            "anthrax",
            "other",
          ]),
          choice("species", "পশু · Species", [
            "cattle",
            "buffalo",
            "goat",
            "sheep",
            "all",
          ]),
          choice("severity", "মাত্রা · Severity", [
            "moderate",
            "high",
            "critical",
          ]),
          choice("precaution", "পরামর্শ · Precaution", [
            "contactVet",
            "contactOffice",
          ]),
          f(
            "finding",
            "গোপন পর্যবেক্ষণ · Private finding or revision reason",
            "",
            "multiline",
          ),
          f(
            "confirm",
            "এলাকার সবাইকে জানান · Confirm area broadcast",
            "false",
            "check",
          ),
        ],
        async (v) => {
          await this.write(
            "/area-warnings" + (row ? "/" + row.id : ""),
            {
              area: area.code,
              districtWide: row?.districtWide ?? v.reach === "wide",
              finding: v.finding,
              disease: v.disease,
              species: v.species,
              severity: v.severity,
              state: v.state,
              precaution: v.precaution,
            },
            row?.version,
            row ? "PATCH" : "POST",
          );
          await this.areaWarnings();
        },
      );
    };
    this.returnTo = () => this.areaWarnings();
    this.emit({
      section: null,
      title:
        "রোগের সতর্কতা · " +
        (local ? local.upazila + ", " + local.district : "এলাকা নির্বাচন করুন"),
      form: null,
      image: null,
      uploadAnimalId: null,
      actions: [
        this.action("ফিরুন · Back", () => this.home()),
        this.action("আমার এলাকা · Set area", () => this.chooseArea()),
        ...(vet && local
          ? [
              this.action("সতর্কতা জারি · Issue alert", async () =>
                editor(local),
              ),
            ]
          : []),
      ],
      cards: warnings.items.map((row) => {
        const area = areas.items.find((a) => a.code === row.area)!;
        return {
          id: row.id,
          title: warningLabels[row.disease] + " · " + warningLabels[row.state],
          lines: [
            (row.districtWide ? "সমগ্র জেলা" : area.upazila) +
              ", " +
              area.district,
            warningLabels[row.species] + " · " + warningLabels[row.severity],
            careTime(row.issuedAt),
            ...(["resolved", "withdrawn"].includes(row.state)
              ? []
              : [warningLabels[row.precaution]!]),
          ],
          actions:
            row.mine && vet && !["resolved", "withdrawn"].includes(row.state)
              ? [
                  this.action("হালনাগাদ · Update or close", async () =>
                    editor(area, row),
                  ),
                ]
              : [],
        };
      }),
    });
    this.watchList(() => this.areaWarnings());
  }
  private async supportHistory(cursor = "") {
    const page = await this.request<CarePage<SupportRequest>>(
      "/me/support-requests?limit=25" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""),
    );
    this.returnTo = () => this.supportHistory(cursor);
    this.emit({
      section: null, title: "আমার সহায়তা অনুরোধ · My support requests",
      uploadAnimalId: null, form: null, image: null,
      notice: page.items.length ? "" : "এখনও কোনো অনুরোধ নেই · No support requests yet.",
      actions: [
        this.action(this.inboxOnly ? "ইনবক্সে ফিরুন · Back to inbox" : "Back to workspace", () => this.home()),
        this.action("সহায়তা চান · Request help", async () => this.form(
          "পালিতো সহায়তা · Contact Palito support",
          [
            { ...f("message", "সমস্যা লিখুন · Describe the issue. Leave out passwords, codes and payment details.", "", "multiline"), maxLength: 2000 },
            f("confirm", "পাঠাতে সম্মত · Share with Palito administrators for help. This is not emergency care.", "false", "check"),
          ],
          async values => {
            await this.write("/me/support-requests", { message: values.message!.trim() });
            this.emit({ form: null });
            await this.supportHistory();
          },
        )),
        ...(page.nextCursor ? [this.action("Older requests", () => this.supportHistory(page.nextCursor!))] : []),
        ...(cursor ? [this.action("Latest requests", () => this.supportHistory())] : []),
      ],
      cards: page.items.map(row => this.supportCard(row)),
    });
    this.watchList(() => this.supportHistory(cursor));
  }

  private supportCard(row: SupportRequest): CareCard {
    return {
      id: row.id, privateLines: true,
      title: (row.answeredAt ? "উত্তর এসেছে · Answered" : "অপেক্ষমাণ · Awaiting reply") + " · " + row.id.slice(0, 8),
      lines: [careTime(row.createdAt), row.message,
        ...(row.answeredAt && row.reply ? ["Palito support · " + careTime(row.answeredAt), row.reply] : [])],
      actions: [],
    };
  }

  private async notificationDetail(kind: "appointment" | "reminder" | "support_request", id: string) {
    const { card, profile } = await this.authenticated(async (read, profile) => {
      if (kind === "support_request") {
        const request = await read<SupportRequest>("/me/support-requests/" + id);
        return { card: this.supportCard(request), profile };
      }
      if (kind === "reminder") {
        const reminder = await read<CareReminder & { animal: Pick<CareAnimal, "name" | "tag"> }>("/reminders/" + id);
        return { card: this.reminderCard(reminder, reminder.animal), profile };
      }
      const appointment = await read<CareAppointment>("/appointments/" + id);
      return { card: this.appointmentCard(appointment, profile), profile };
    });
    this.emit({
      profile, section: null, title: "বিজ্ঞপ্তির বিস্তারিত · Notification details",
      actions: [this.action("ইনবক্সে ফিরুন · Back to inbox", this.returnTo)],
      cards: [card], form: null, notice: "", image: null, uploadAnimalId: null,
    });
    this.watchList(() => this.notificationDetail(kind, id));
  }

  private notificationActions(item: CareNotification, profile: CareProfile, reload: () => Promise<void>) {
    const actions: CareAction[] = [];
    const read = () => this.write("/notifications/read", { ids: [item.id] });
    const open = (label: string, load: () => Promise<void>) => {
      actions.push(this.action(label, async () => {
        try {
          await load();
        } catch (error) {
          if (!(error instanceof CareFailure) || error.status !== 404) throw error;
          this.emit({ notice: "রেকর্ডটি আর দেখা যাচ্ছে না · This record is no longer available." });
          return;
        }
        if (!item.readAt) await read();
      }));
    };
    const id = item.linkId;
    if (id && /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(id)) {
      switch (item.linkKind) {
        case "support_request":
          open("উত্তর দেখুন · Read reply", () => this.notificationDetail("support_request", id));
          break;
        case "appointment":
          open("ভিজিট দেখুন · View visit", () => this.notificationDetail("appointment", id));
          break;
        case "reminder":
          open("অনুস্মারক দেখুন · View reminder", () => this.notificationDetail("reminder", id));
          break;
        case "prescription":
          open("প্রেসক্রিপশন দেখুন · View prescription", () => this.prescription(id));
          break;
        case "animal":
          open("পাসপোর্ট দেখুন · View passport", () => this.passport(id));
          break;
        case "outbreak":
          if (profile.features?.alerts) open("বিস্তারিত · View alerts", () => this.areaWarnings());
          break;
        case "device_alert":
          if (profile.features?.telemetry || profile.features?.extensionsSandbox) open("সেন্সর সতর্কতা · View sensor alerts", () => this.sensorAlerts());
          break;
      }
    }
    if (!item.readAt) actions.push(this.action("পড়া হয়েছে · Mark read", async () => {
      await read();
      await reload();
    }));
    return actions;
  }

  async notifications(cursor = "", unreadOnly = false) {
    const { profile, page } = await this.authenticated(async (read, profile) => ({
      profile, page: await read<CarePage<CareNotification> & { unreadCount?: number }>(
        `/notifications?limit=25&newestFirst=true${unreadOnly ? "&unreadOnly=true" : ""}${cursor ? "&cursor=" + encodeURIComponent(cursor) : ""}`,
      ),
    }));
    const unreadIds = page.items.filter(n => !n.readAt).map(n => n.id);
    const count = page.unreadCount ?? unreadIds.length;
    const reload = () => this.notifications(cursor, unreadOnly);
    this.returnTo = reload;
    this.emit({
      section: null, profile,
      title: `বিজ্ঞপ্তি · Notifications (${count} unread)`,
      uploadAnimalId: null, form: null, image: null,
      notice: page.items.length ? "" : cursor ? "No more messages on this page."
        : unreadOnly ? "অপঠিত বার্তা নেই · No unread messages." : "কোনো বিজ্ঞপ্তি নেই · No notifications yet.",
      actions: [
        ...(!this.inboxOnly ? [this.action("Back to workspace", () => this.home())] : []),
        this.action(unreadOnly ? "সব বার্তা · All messages" : "শুধু অপঠিত · Unread only",
          () => this.notifications("", !unreadOnly)),
        this.action("বিজ্ঞপ্তি পছন্দ · Notification preferences", () => this.preferencesForm()),
        this.action("সহায়তা · Help & support", () => this.supportHistory()),
        ...(cursor ? [this.action("সর্বশেষ বার্তা · Latest messages", () => this.notifications("", unreadOnly))] : []),
        ...(page.nextCursor ? [this.action("পুরোনো বার্তা · Older messages", () => this.notifications(page.nextCursor!, unreadOnly))] : []),
        ...(unreadIds.length ? [this.action(page.nextCursor || cursor || count > unreadIds.length
          ? "এই পৃষ্ঠা পড়া হয়েছে · Mark page read" : "Mark all read", async () => {
          await this.write("/notifications/read", { ids: unreadIds });
          await reload();
        })] : []),
      ],
      cards: page.items.map(item => ({
        id: item.id,
        title: `${item.title} · ${item.readAt ? "Read" : "Unread"}`,
        lines: [careTime(item.createdAt), item.body],
        actions: this.notificationActions(item, profile, reload),
      })),
    });
    this.watchList(reload);
  }
  async preferencesForm() {
    const prefs = await this.request<CareNotificationPrefs>(
      "/me/notification-preferences",
    );
    const mobilePush = this.view.profile?.features?.push === true;
    this.form(
      "বিজ্ঞপ্তি পছন্দ · Notification preferences",
      [
        f(
          "inAppEnabled",
          "Palito ইনবক্স · In-app notifications",
          String(prefs.inAppEnabled),
          "check",
          true,
        ),
        ...(mobilePush ? [f(
          "pushEnabled",
          "মোবাইল বিজ্ঞপ্তি · Mobile push and its inbox messages",
          String(prefs.pushEnabled),
          "check",
          true,
        )] : []),
      ],
      async (v) => {
        await this.write(
          "/me/notification-preferences",
          {
            inAppEnabled: v.inAppEnabled === "true",
            smsEnabled: prefs.smsEnabled,
            pushEnabled: mobilePush ? v.pushEnabled === "true" : prefs.pushEnabled,
            consentVersion: "notify-v1",
          },
          prefs.version,
          "PATCH",
        );
        await this.home();
      },
    );
  }
  async publishedContent() {
    const page = await this.request<{
      items: {
        id: string;
        slug: string;
        titleBn: string;
        titleEn: string;
        bodyBn: string;
        bodyEn: string;
        category: string;
      }[];
    }>("/content?limit=25");
    const isEn = this.view.profile?.locale === "en";
    const isVet = this.view.profile?.memberships.some((m) => m.role === "VET");
    this.returnTo = () => this.publishedContent();
    this.emit({
      section: null,
      title: "তথ্যভাণ্ডার · Published educational content",
      uploadAnimalId: null,
      form: null,
      image: null,
      notice: page.items.length
        ? ""
        : "এখনও কোনো প্রকাশিত গাইড নেই · No published educational guides yet.",
      actions: [
        this.action("Back to workspace", () => this.home()),
        ...(!isVet
          ? [
              this.action("পশু চিকিৎসক খুঁজুন · Find a vet", async () =>
                this.directory(await this.all<CareAnimal>("/animals")),
              ),
            ]
          : []),
      ],
      cards: page.items.map((item) => {
        const fullText = isEn ? item.bodyEn : item.bodyBn || item.bodyEn;
        const preview =
          fullText.length > 160
            ? `${fullText.slice(0, 157).trimEnd()}…`
            : fullText;
        return {
          id: item.id,
          title: isEn ? item.titleEn : `${item.titleBn} · ${item.titleEn}`,
          lines: [`Category: ${item.category}`, preview],
          actions: [
            this.action("সম্পূর্ণ পড়ুন · Read full guide", () =>
              this.contentDetail(item.id),
            ),
          ],
        };
      }),
    });
    this.watchList(() => this.publishedContent());
  }

  private async contentDetail(id: string) {
    const item = await this.request<{
      id: string;
      slug: string;
      titleBn: string;
      titleEn: string;
      bodyBn: string;
      bodyEn: string;
      category: string;
    }>(`/content/${id}`);
    const isVet = this.view.profile?.memberships.some((m) => m.role === "VET");
    this.emit({
      section: null,
      title: `${item.titleBn} · ${item.titleEn}`,
      uploadAnimalId: null,
      form: null,
      image: null,
      notice: "",
      actions: [
        this.action("তথ্যভাণ্ডারে ফিরুন · Back to guides", () =>
          this.publishedContent(),
        ),
        ...(!isVet
          ? [
              this.action("পশু চিকিৎসক খুঁজুন · Ask a veterinarian", async () =>
                this.directory(await this.all<CareAnimal>("/animals")),
              ),
            ]
          : []),
      ],
      cards: [
        {
          id: item.id,
          title: `${item.category} · ${item.slug}`,
          lines: [item.bodyBn, item.bodyEn],
          actions: [],
        },
      ],
    });
    this.watchList(() => this.contentDetail(id));
  }
  async aiTriageForm(animals: CareAnimal[]) {
    this.form(
      "এআই সহায়তা · Bounded AI triage (advisory only, sandbox)",
      [
        select(
          "animalId",
          "Animal",
          animals.map((a) => ({ value: a.id, label: `${a.name} (${a.tag})` })),
        ),
        select("modality", "Input modality", [
          { value: "TEXT", label: "Text prompt" },
          { value: "VOICE", label: "Confirmed voice transcript" },
          { value: "PHOTO", label: "READY private animal photo" },
        ]),
        f("promptText", "Describe symptoms or question", "", "multiline"),
      ],
      async (v) => {
        const res = await this.write<{
          guidanceText: string;
          uncertaintyNote: string;
        }>("/ai/requests", {
          animalId: v.animalId,
          modality: v.modality,
          promptText: v.promptText,
          ...(v.modality === "VOICE"
            ? { transcriptText: v.promptText, transcriptConfirmed: true }
            : {}),
          locale: this.view.profile?.locale ?? "bn",
        });
        this.emit({
          section: null,
          title: "এআই পরামর্শ · Bounded AI triage response",
          form: null,
          actions: [this.action("Back to workspace", () => this.home())],
          cards: [
            {
              id: "ai-latest-response",
              title: "Advisory guidance (consult a verified vet)",
              lines: [res.guidanceText, res.uncertaintyNote],
              actions: [],
            },
          ],
        });
      },
    );
  }
  private async vetAdvisories() {
    const data = await this.authenticated(async (read, profile) => {
      const history = await read<{ items: VetAdvisory[] }>("/ai/requests");
      const animals = await this.all<CareAnimal>("/animals", read);
      return { profile, items: history.items, animals: animals.filter(animal => animal.status === "ACTIVE") };
    });
    this.emit({ profile: data.profile });
    this.showVetAdvisories(data.items, data.animals);
  }

  private showVetAdvisories(items: VetAdvisory[], animals: CareAnimal[]) {
    const labels = {
      QUEUED: "অপেক্ষায় · Queued",
      COMPLETED: "পরামর্শ প্রস্তুত · Guidance ready",
      UNAVAILABLE: "পরামর্শ পাওয়া যায়নি · Guidance unavailable",
    };
    this.returnTo = () => this.vetAdvisories();
    this.emit({
      section: null,
      title: "এআই পশু পরিচর্যা · Veterinary advisory",
      form: null,
      image: null,
      notice: "",
      actions: [
        this.action("কর্মক্ষেত্রে ফিরুন · Back to workspace", () => this.home("home")),
        this.action("পশু চিকিৎসক · Find a vet", () => this.directory(animals)),
        ...(animals.length
          ? [this.action("লক্ষণ লিখুন · Describe signs", async () => this.vetAdvisoryForm(items, animals, "TEXT"))]
          : []),
        ...(animals.length && this.view.profile?.features?.voice
          ? [this.action("লক্ষণ বলুন · Review dictated signs", async () => this.vetAdvisoryForm(items, animals, "VOICE"))]
          : []),
        ...(animals.some(animal => animal.photoFileId)
          ? [this.action("পশুর ছবি সংযুক্ত করুন · Use an animal photo", async () =>
              this.vetAdvisoryForm(items, animals, "PHOTO"))]
          : []),
      ],
      cards: items.map(item => ({
        id: item.id,
        title: labels[item.status],
        lines: [careTime(item.createdAt), item.guidanceText, item.uncertaintyNote],
        actions: [],
      })),
    });
    this.watchList(() => this.vetAdvisories());
  }

  private vetAdvisoryForm(items: VetAdvisory[], activeAnimals: CareAnimal[], modality: "TEXT" | "VOICE" | "PHOTO") {
    const options = modality === "PHOTO" ? activeAnimals.filter(animal => animal.photoFileId) : activeAnimals;
    const disclosure = modality === "PHOTO"
      ? "পশুটির সংরক্ষিত ছবি ও লিখিত লক্ষণ OpenAI-কে পাঠাতে সম্মত। · I agree to send the animal’s saved photo and observations to OpenAI. Use a photo showing the animal only."
      : "এই লক্ষণগুলো OpenAI-কে পাঠাতে সম্মত। · I agree to send these observations to OpenAI. Include animal signs only.";
    this.form(
      "এআই পরামর্শের অনুরোধ · Request veterinary advisory",
      [
        select("animalId", "পশু · Animal", options.map(animal => ({ value: animal.id, label: animal.name }))),
        { ...f("observations", "পশুর লক্ষণ · Animal signs", "", "multiline"), maxLength: 2000 },
        ...(modality === "VOICE"
          ? [f("confirmed", "লেখাটি যাচাই করেছি · I reviewed the transcript", "false", "check")]
          : []),
        f("consent", disclosure, "false", "check"),
      ],
      async values => {
        const animal = options.find(candidate => candidate.id === values.animalId);
        if (!animal) throw new CareFailure(400);
        const item = await this.write<VetAdvisory>("/ai/requests", {
          animalId: animal.id, modality, promptText: values.observations,
          locale: this.view.profile?.locale ?? "bn", providerConsentVersion: "openai-advisory-v1",
          ...(modality === "VOICE" ? { transcriptText: values.observations, transcriptConfirmed: true } : {}),
          ...(modality === "PHOTO" ? { mediaFileId: animal.photoFileId } : {}),
        });
        this.showVetAdvisories([item, ...items.filter(previous => previous.id !== item.id)], activeAnimals);
      },
    );
  }

  async pharmacyCatalog() {
    const formatBdt = (minor: string) => {
      try {
        const value = BigInt(minor);
        const whole = (value / 100n)
          .toString()
          .replace(/\B(?=(\d{3})+(?!\d))/g, ",");
        const frac = (value % 100n).toString().padStart(2, "0");
        return `৳${whole}.${frac}`;
      } catch {
        return `৳${minor}`;
      }
    };
    const [productsPage, cartData, ordersPage, prescriptionsPage] =
      await Promise.all([
        this.request<{
          items: {
            id: string;
            sku: string;
            nameBn: string;
            nameEn: string;
            category: string;
            requiresPrescription: boolean;
            matchedMedicineName?: string | null;
            unitPriceMinor: string;
            stockQuantity: number;
          }[];
        }>("/products?limit=25"),
        this.request<{
          items: {
            id: string;
            productId: string;
            quantity: number;
            prescriptionId?: string | null;
            product: {
              id: string;
              sku: string;
              nameBn: string;
              nameEn: string;
              unitPriceMinor: string;
            };
          }[];
        }>("/me/cart").catch(() => ({ items: [] })),
        this.request<{
          items: {
            id: string;
            status: string;
            totalMinor: string;
            shippingAddress?: string;
            paymentIntentId?: string | null;
            version?: number;
            createdAt: string;
          }[];
        }>("/orders?limit=25"),
        this.request<CarePage<CarePrescriptionSummary>>(
          "/prescriptions?limit=25",
        ).catch(() => ({ items: [], nextCursor: null })),
      ]);

    const cartTotalMinor = cartData.items.reduce((sum, item) => {
      try {
        return sum + BigInt(item.product.unitPriceMinor) * BigInt(item.quantity);
      } catch {
        return sum;
      }
    }, 0n);

    const openPlaceOrderForm = () => {
      this.form(
        `অর্ডার নিশ্চিত করুন · Place pharmacy order (${formatBdt(cartTotalMinor.toString())})`,
        [
          f("shippingAddress", "ডেলিভারি ঠিকানা · Shipping address", "", "multiline"),
          select("provider", "পেমেন্ট মাধ্যম · Payment method", [
            { value: "SANDBOX_SIMULATOR", label: "Sandbox payment simulator" },
            { value: "WALLET", label: "Sandbox wallet balance" },
          ]),
          f("confirm", "অর্ডার নিশ্চিত করছি · Confirm pharmacy order", "false", "check"),
        ],
        async (v) => {
          await this.write("/orders", {
            shippingAddress: v.shippingAddress!.trim(),
            provider: v.provider,
          });
          await this.pharmacyCatalog();
        },
      );
    };

    this.returnTo = () => this.pharmacyCatalog();
    this.emit({
      section: null,
      title: "ফার্মেসি ও অর্ডার · Verified veterinary pharmacy (sandbox)",
      uploadAnimalId: null,
      form: null,
      image: null,
      notice:
        productsPage.items.length || ordersPage.items.length
          ? ""
          : "এখনও কোনো ফার্মেসি পণ্য নেই · No pharmacy products available yet.",
      actions: [
        this.action("Back to workspace", () => this.home()),
        ...(cartData.items.length
          ? [
              this.action("অর্ডার নিশ্চিত করুন · Place order", async () =>
                openPlaceOrderForm(),
              ),
            ]
          : []),
      ],
      cards: [
        ...(cartData.items.length
          ? [
              {
                id: "active-cart",
                group: "সক্রিয় কার্ট · Active cart",
                title: `কার্ট সারাংশ · Active cart (${cartData.items.length} items) · ${formatBdt(cartTotalMinor.toString())}`,
                lines: cartData.items.map(
                  (item) =>
                    `${item.product.nameBn} · ${item.product.nameEn} × ${item.quantity} (${formatBdt((BigInt(item.product.unitPriceMinor) * BigInt(item.quantity)).toString())})`,
                ),
                actions: [
                  this.action("অর্ডার নিশ্চিত করুন · Place order", async () =>
                    openPlaceOrderForm(),
                  ),
                  ...cartData.items.map((item) =>
                    this.action(`সরান · Remove ${item.product.sku}`, async () => {
                      await this.write(
                        `/me/cart/items/${item.productId}`,
                        { quantity: 0 },
                        undefined,
                        "PUT",
                      );
                      await this.pharmacyCatalog();
                    }),
                  ),
                ],
              },
            ]
          : []),
        ...productsPage.items.map((p) => ({
          id: p.id,
          group: "ফার্মেসি পণ্য · Pharmacy catalog",
          title: `${p.nameBn} · ${p.nameEn} (${p.sku})`,
          lines: [
            `Category: ${p.category} · Price: ${formatBdt(p.unitPriceMinor)} · Stock: ${p.stockQuantity}`,
            p.requiresPrescription
              ? `Prescription required${p.matchedMedicineName ? ` (${p.matchedMedicineName})` : " (must match signed vet Rx)"}`
              : "Over-the-counter veterinary supply",
          ],
          actions:
            p.stockQuantity > 0
              ? [
                  this.action("কার্টে যোগ করুন · Add to cart", async () => {
                    if (
                      p.requiresPrescription &&
                      !prescriptionsPage.items.length
                    ) {
                      throw new Error(
                        "প্রেসক্রিপশন প্রয়োজন · This medicine requires a signed veterinary prescription.",
                      );
                    }
                    this.form(
                      `কার্টে যোগ করুন · Add to cart · ${p.nameEn}`,
                      [
                        f("quantity", "পরিমাণ · Quantity (1-20)", "1", "number"),
                        ...(p.requiresPrescription
                          ? [
                              select(
                                "prescriptionId",
                                "যাচাইকৃত প্রেসক্রিপশন · Signed prescription",
                                prescriptionsPage.items.map((rx) => ({
                                  value: rx.id,
                                  label: `${rx.animalName} · ${rx.animalTag} (${careTime(rx.signedAt)})`,
                                })),
                              ),
                            ]
                          : []),
                      ],
                      async (v) => {
                        const quantity = Number(v.quantity);
                        if (!Number.isInteger(quantity) || quantity < 1 || quantity > 100) {
                          throw new Error("Enter a quantity between 1 and 100.");
                        }
                        await this.write(
                          `/me/cart/items/${p.id}`,
                          {
                            quantity,
                            ...(p.requiresPrescription && v.prescriptionId
                              ? { prescriptionId: v.prescriptionId }
                              : {}),
                          },
                          undefined,
                          "PUT",
                        );
                        await this.pharmacyCatalog();
                      },
                    );
                  }),
                ]
              : [],
        })),
        ...ordersPage.items.map((o) => ({
          id: o.id,
          group: "আমার অর্ডার · Orders",
          title: `অর্ডার · Order ${o.status} · ${formatBdt(o.totalMinor)}`,
          lines: [
            careTime(o.createdAt),
            ...(o.shippingAddress ? [`Delivery: ${o.shippingAddress}`] : []),
          ],
          actions: [
            ...(o.status === "PAYMENT_PENDING" && o.paymentIntentId
              ? [
                  this.action(
                    "স্যান্ডবক্স পেমেন্ট সম্পন্ন করুন · Complete sandbox payment",
                    async () => {
                      await this.write(
                        `/payment-intents/${o.paymentIntentId}/sandbox-complete`,
                        {},
                      );
                      await this.pharmacyCatalog();
                    },
                  ),
                ]
              : []),
            ...(["PAYMENT_PENDING", "PAID"].includes(o.status) &&
            typeof o.version === "number"
              ? [
                  this.action("অর্ডার বাতিল · Cancel order", async () =>
                    this.form(
                      `অর্ডার বাতিল · Cancel order #${o.id.slice(-8)}`,
                      [
                        f("reason", "বাতিলের কারণ · Cancellation reason", "", "multiline"),
                        f("confirm", "অর্ডার বাতিল নিশ্চিত করছি · Confirm cancellation", "false", "check"),
                      ],
                      async (v) => {
                        await this.write(
                          `/orders/${o.id}/cancellation`,
                          { reason: v.reason!.trim() },
                          o.version,
                        );
                        await this.pharmacyCatalog();
                      },
                    ),
                  ),
                ]
              : []),
          ],
        })),
      ],
    });
    this.watchList(() => this.pharmacyCatalog());
  }
}
/** Small portable encoder avoids Node Buffer in native/browser bundles. */
export function careBase64(bytes: Uint8Array) {
  const alphabet =
    "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
  let value = "";
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]!,
      b = bytes[i + 1],
      c = bytes[i + 2];
    const n = (a << 16) | ((b ?? 0) << 8) | (c ?? 0);
    value +=
      alphabet[(n >>> 18) & 63]! +
      alphabet[(n >>> 12) & 63]! +
      (b === undefined ? "=" : alphabet[(n >>> 6) & 63]!) +
      (c === undefined ? "=" : alphabet[n & 63]!);
  }
  return value;
}
export function careMedicineFields(count: number): CareField[] {
  return Array.from({ length: count }, (_, i) => [
    f(`medicine${i}Name`, `Medicine ${i + 1} name`),
    f(`medicine${i}Dose`, `Medicine ${i + 1} dose`),
    f(`medicine${i}Frequency`, `Medicine ${i + 1} frequency`),
    f(`medicine${i}Days`, `Medicine ${i + 1} days`, "", "number"),
  ]).flat();
}
