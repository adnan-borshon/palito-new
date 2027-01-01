/** Real API projections for M6 Lending & Ledger Sandbox. Never imports or serializes DemoState. */
import {
  CareFailure,
  careBase64,
  careTime,
  type CareAction,
  type CareAnimal,
  type CareCard,
  type CareField,
  type CareForm,
  type CarePage,
  type CareProfile,
  type CareRequest,
  type CareTransport,
} from "./care.ts";
import { formatDisplayBdt } from "./workspace-presentation.ts";
import { WorkspaceSync } from "./workspace-sync.ts";

export interface FinanceValuation {
  id: string;
  animalId: string;
  organizationId: string | null;
  assessorId: string;
  approvedById: string | null;
  version: number;
  status: string;
  amountMinor: string;
  assessedValueMinor: string;
  approvedValueMinor: string;
  maxLoanCap70Minor: string;
  currency: string;
  notes: string;
  expiresAt: string;
}

export interface FinanceEligibility {
  animalId: string;
  animalStatus: string;
  farmerEstimatedValueMinor: string;
  eligible: boolean;
  reason: string;
  hasLiveCollateralReservation: boolean;
  latestApprovedValuation: {
    id: string;
    version: number;
    organizationId: string | null;
    assessedValueMinor: string;
    approvedValueMinor: string;
    maxLoanCap70Minor: string;
    currency: string;
    expiresAt: string;
  } | null;
}

export interface FinanceQuote {
  id: string;
  animalId: string;
  valuationId: string;
  approvedValueMinor: string;
  maxPrincipalMinor: string;
  requestedPrincipalMinor: string;
  totalRepayableMinor: string;
  termMonths: number;
  termVersion: string;
  status: string;
  expiresAt: string;
}

export interface FinanceInstallment {
  id: string;
  installmentNumber: number;
  dueAt: string;
  principalMinor: string;
  feeMinor: string;
  paidMinor: string;
  status: string;
  graceReason: string | null;
  graceUntil: string | null;
  version: number;
}

type RecordSubject = {
  id: string;
  animal?: { name: string; tag: string } | null;
  farmer?: { displayName: string };
  insurer?: { name: string };
  bank?: { name: string };
};

interface ValuationRequest extends RecordSubject {
  animalId: string;
  farmerId: string;
  bankId: string;
  createdAt: string;
  animal: { name: string; tag: string; species: string; breed: string; weightKg: string };
}

interface BankValuation extends RecordSubject {
  animalId: string;
  createdAt: string;
  status: string;
  version: number;
}

function subject(row: RecordSubject) {
  return [
    row.animal && `${row.animal.name} · ${row.animal.tag}`,
    row.farmer?.displayName,
    row.insurer?.name ?? row.bank?.name,
    `#${row.id.slice(-8)}`,
  ].filter(Boolean).join(" · ");
}

export interface FinanceLoan extends RecordSubject {
  id: string;
  quoteId: string;
  animalId: string;
  farmerId: string;
  bankOrganizationId: string;
  purpose: string;
  repaymentSource: string;
  termVersion: string;
  principalMinor: string;
  totalPayableMinor: string;
  totalRepayableMinor: string;
  repaidMinor: string;
  outstandingMinor: string;
  termMonths: number;
  currency: string;
  status: string;
  decisionNote: string;
  version: number;
  createdAt: string;
  installments?: FinanceInstallment[];
}

export interface FinancePolicy extends RecordSubject {
  id: string;
  animalId: string;
  farmerId: string;
  insurerOrganizationId: string;
  evidenceFileId: string | null;
  renewedFromPolicyId: string | null;
  policyVersion: number;
  termVersion: string;
  consentVersion: string;
  coverageMinor: string;
  premiumMinor: string;
  termMonths: number;
  waitingDays: number;
  currency: string;
  status: string;
  decisionNote: string;
  startsAt: string | null;
  endsAt: string | null;
  version: number;
  createdAt: string;
}

export interface FinanceClaimReview {
  id: string;
  authorId: string;
  authorRole: string;
  kind: string;
  recommendation: string;
  notes: string;
  createdAt: string;
}

export interface FinanceClaimAllocation {
  id: string;
  claimId: string;
  loanId: string | null;
  debtAllocatedMinor: string;
  farmerAllocatedMinor: string;
  totalSettledMinor: string;
  currency: string;
}

export interface FinanceClaim extends RecordSubject {
  id: string;
  policyId: string;
  animalId: string;
  farmerId: string;
  insurerOrganizationId: string;
  incidentKind: string;
  incidentAt: string;
  description: string;
  claimedAmountMinor: string;
  approvedAmountMinor: string | null;
  currency: string;
  status: string;
  reviewTargetAt: string;
  decisionNote: string;
  version: number;
  createdAt: string;
  evidenceLinks?: { id: string; fileId: string }[];
  reviews?: FinanceClaimReview[];
  referralGrants?: { id: string; vetId: string; referredById: string; status: string; expiresAt: string }[];
  settlementAllocation?: FinanceClaimAllocation | null;
}

export interface FinanceWallet {
  accountCode: string;
  balanceMinor: string;
  currency: string;
  sandboxMode: boolean;
  withdrawable: boolean;
  disclosure: string;
  entries: {
    id: string;
    direction: string;
    amountMinor: string;
    currency: string;
    createdAt: string;
    transaction?: {
      referenceKind: string;
      description: string;
    };
  }[];
  paymentIntents: {
    id: string;
    kind: string;
    provider: string;
    status: string;
    amountMinor: string;
    currency: string;
    createdAt: string;
  }[];
}

export interface FinanceView {
  paused?: boolean;
  profile: CareProfile | null;
  title: string;
  notice: string;
  disclosure: string;
  busy: boolean;
  cards: CareCard[];
  actions: CareAction[];
  form: CareForm | null;
  evidence?: { title: string; image: string } | null;
}

const SANDBOX_DISCLOSURE =
  "স্যান্ডবক্স প্রিভিউ · Sandbox financial preview only. Displayed balances and loans are non-withdrawable ledger records; no real money is transferred.";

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

const confirm = (label: string) => f("confirm", label, "false", "check");
const policyConsent = () => f(
  "consent",
  "I agree to the displayed coverage, premium and duration under ins-sandbox-v1. I authorize the insurer to review the application and any attached evidence.",
  "false",
  "check",
);

function choose(key: string, label: string, options: { value: string; label: string }[], optional = false) {
  return {
    ...select(key, label, [{ value: "", label: optional ? "No attachment" : "Select an option" }, ...options], ""),
    optional,
  };
}

const required = (v: Record<string, string>, key: string) => {
  const value = v[key]?.trim();
  if (!value) throw new CareFailure(400);
  return value;
};

export function formatMinorBdt(minor: string): string {
  try {
    const n = BigInt(minor);
    const whole = n / 100n;
    const frac = (n % 100n).toString().padStart(2, "0");
    return `BDT ${whole.toString()}.${frac} (${minor} poisha)`;
  } catch {
    return `${minor} poisha`;
  }
}

function displayBdt(minor: string): string {
  return formatDisplayBdt(minor) || formatMinorBdt(minor);
}

export function financeInitialView(): FinanceView {
  return {
    paused: false,
    profile: null,
    title: "আর্থিক সেবা · Financial services",
    notice: "Sign in to check availability.",
    disclosure: "",
    busy: false,
    cards: [],
    actions: [],
    form: null,
    evidence: null,
  };
}

/** Memory-only lending & ledger sandbox workspace with generation fencing. */
type LoanQueue = "all" | "SUBMITTED" | "ACTIVE" | "SETTLED";
type InsuranceQueue = "all" | "SUBMITTED" | "ACTIVE" | "claims";

export class FinanceWorkspace {
  view: FinanceView = financeInitialView();
  private generation = 0;
  private formSequence = 0;
  private readonly revisions: WorkspaceSync;
  private keys = new Map<string, string>();
  private identity: string | null = null;
  private loanQueue: LoanQueue = "all";
  private insuranceQueue: InsuranceQueue = "all";
  private reload: (() => Promise<void>) | null = null;
  private readonly transport: CareTransport;
  private readonly newKey: () => string;
  private readonly changed: (view: FinanceView) => void;

  constructor(
    transport: CareTransport,
    newKey: () => string,
    changed: (view: FinanceView) => void,
  ) {
    this.transport = transport;
    this.revisions = new WorkspaceSync(transport);
    this.newKey = newKey;
    this.changed = changed;
  }

  private emit(patch: Partial<FinanceView>) {
    this.view = { ...this.view, ...patch };
    this.changed(this.view);
  }

  clear() {
    this.generation++;
    this.revisions.reset();
    this.identity = null;
    this.inFlightMe = null;
    this.activeActionEpoch = null;
    this.keys.clear();
    this.reload = null;
    this.loanQueue = "all";
    this.insuranceQueue = "all";
    this.emit({
      ...financeInitialView(),
      notice: "Reload after signing in.",
    });
  }

  private inFlightMe: { epoch: number; promise: Promise<CareProfile> } | null = null;
  private activeActionEpoch: number | null = null;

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

  private async authenticated<T>(
    work: (send: CareTransport, profile: CareProfile) => Promise<T>,
  ): Promise<T> {
    const epoch = this.generation;
    const before = await this.fetchProfile(epoch);
    if (epoch !== this.generation || (this.identity && this.identity !== before.userId))
      throw new CareFailure(401);
    if (before.features?.financeSandbox !== true) {
      throw new CareFailure(503);
    }
    this.identity = before.userId;

    const send: CareTransport = async <R>(path: string, request?: CareRequest) => {
      if (epoch !== this.generation) throw new CareFailure(401);
      if (this.view.paused && request?.method) throw new Error("Wait for Palito to reconnect.");
      const result = await this.transport<R>(path, request);
      if (epoch !== this.generation) throw new CareFailure(401);
      return result;
    };

    const result = await work(send, before);
    if (epoch !== this.generation) throw new CareFailure(401);
    const after = await this.fetchProfile(epoch);
    if (epoch !== this.generation || after.userId !== before.userId)
      throw new CareFailure(401);
    if (after.features?.financeSandbox !== true) throw new CareFailure(503);
    if (before.memberships.some((member) => !after.memberships.some(
      (current) => current.role === member.role && current.organizationId === member.organizationId,
    ))) throw new CareFailure(403);
    return result;
  }

  private async request<T>(path: string, request?: CareRequest): Promise<T> {
    if (path === "/me" && !request) {
      const epoch = this.generation;
      const before = await this.fetchProfile(epoch);
      if (epoch !== this.generation || (this.identity && this.identity !== before.userId))
        throw new CareFailure(401);
      if (before.features?.financeSandbox !== true) {
        throw new CareFailure(503);
      }
      this.identity = before.userId;
      return before as T;
    }
    return this.authenticated((send) => send<T>(path, request));
  }

  async open() {
    const result = await this.authenticated(async (send, profile) => {
      const isInsurer = profile.memberships.some((member) => member.role === "INSURER_STAFF");
      const isVet = profile.memberships.some((member) => member.role === "VET");
      const isBankOrAdmin = profile.memberships.some((member) =>
        ["BANK_STAFF", "ADMIN"].includes(member.role),
      );
      if (isInsurer) return { kind: "insurance" as const, data: await this.fetchInsuranceHome(send, profile, this.insuranceQueue) };
      if (isVet && !isBankOrAdmin) return { kind: "insurance" as const, data: await this.fetchInsuranceHome(send, profile, "claims") };
      return { kind: "home" as const, data: await this.fetchHome(send, profile, this.loanQueue) };
    });
    if (result.kind === "insurance") this.renderInsuranceHome(result.data);
    else this.renderHome(result.data);
  }

  async openTab(tab?: string | null) {
    if (!tab) return this.open();
    const profile =
      this.view.profile ??
      (await this.authenticated(async (_send, p) => p));
    if (!this.view.profile) this.emit({ profile });
    const roles = new Set(profile.memberships.map((member) => member.role));
    if (roles.has("INSURER_STAFF")) {
      const q: "all" | "SUBMITTED" | "ACTIVE" | "claims" =
        tab === "SUBMITTED" || tab === "ACTIVE" || tab === "claims" ? tab : "all";
      return this.insuranceHome(q);
    }
    if (roles.has("BANK_STAFF")) {
      if (tab === "requests") return this.openValuationRequests();
      if (tab === "valuations") return this.openBankValuations();
      const q: "all" | "SUBMITTED" | "ACTIVE" | "SETTLED" =
        tab === "SUBMITTED" || tab === "ACTIVE" || tab === "SETTLED" ? tab : "all";
      return this.home(q);
    }
    if (roles.has("ADMIN")) {
      if (tab === "insurance") return this.insuranceHome("all");
      if (tab === "reconcile") return this.openReconcile();
      return this.home("all");
    }
    if (roles.has("VET")) {
      return this.insuranceHome("claims");
    }
    // Farmer
    if (tab === "valuations") return this.openValuationRequests();
    if (tab === "insurance") return this.insuranceHome("all");
    return this.home("all");
  }

  refresh() {
    if (this.view.form) return;
    return this.act(this.reload ?? (() => this.open()));
  }

  openValuationForAnimal(animal: CareAnimal) {
    return this.act(() => this.requestValuation(animal));
  }

  openQuoteForAnimal(animal: CareAnimal, valuationId: string, maxCapMinor: string) {
    return this.act(async () => this.quoteForm(animal, valuationId, maxCapMinor));
  }

  openPolicyForAnimal(animal: CareAnimal) {
    return this.act(() => this.applyPolicyForm(animal));
  }

  disconnect() {
    if (!this.view.profile) return;
    this.revisions.disconnect();
    this.emit({ paused: true });
  }

  syncIntervalMs(): number {
    const hasPendingIntent = this.view.cards.some(
      (c) => c.id.startsWith("intent-") || c.id.startsWith("premium-intent-"),
    );
    return this.revisions.pollIntervalMs(hasPendingIntent);
  }

  sync(force = false) {
    const userId = this.view.profile?.userId;
    if (!userId) return;
    return this.revisions.poll({
      workspace: "finance",
      connection: paused => {
        if (paused !== !!this.view.paused) this.emit({ paused });
      },
      userId,
      force,
      refresh: async () => {
        const reload = this.reload;
        if (!reload || this.view.form || this.view.evidence) return false;
        let refreshed = false;
        await this.act(async () => {
          await reload();
          refreshed = true;
        }, true);
        return refreshed;
      },
      clear: reload => {
        this.clear();
        if (reload) void this.act(() => this.open());
      },
    });
  }

  // Reload the current page, including detail pages, while preserving open forms.
  private list(work: () => Promise<void>) {
    this.reload = work;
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
          [401, 403, 404, 503].includes(error.status);
        if (authFailure) {
          this.clear();
        }
        if (!silent || authFailure) {
          this.emit({
            notice:
              error instanceof Error
                ? error.message
                : "Financial services could not load. Please retry.",
          });
        }
      }
    } finally {
      if (this.activeActionEpoch === epoch) this.activeActionEpoch = null;
      if (!silent && epoch === this.generation) this.emit({ busy: false });
    }
  }

  private async write<T>(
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

  private action(label: string, work: () => Promise<void>): CareAction {
    const generation = this.generation;
    return {
      label,
      run: () => {
        if (generation !== this.generation || this.view.form || this.view.evidence || this.view.paused) return;
        void this.act(work);
      },
    };
  }

  private confirmAction(label: string, title: string, confirmation: string, work: () => Promise<void>) {
    return this.action(label, async () => this.openForm(title, [confirm(confirmation)], work));
  }

  private async options<T>(path: string) {
    const items: T[] = [];
    let cursor: string | null = null;
    do {
      const page: CarePage<T> = await this.request(
        `${path}?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      items.push(...page.items);
      cursor = page.nextCursor;
      if (cursor && items.length >= 1000) throw new Error("Too many choices. Narrow the search and try again.");
    } while (cursor);
    return items;
  }

  private async evidenceChoices(animalId: string) {
    const files = await this.options<{ id: string; purpose: string; createdAt: string }>(
      `/animals/${animalId}/files`,
    );
    return files.map((file, i) => ({
      value: file.id,
      label: `${i + 1}. ${file.purpose === "animal-photo" ? "Animal photo" : "Clinical evidence"} · ${careTime(file.createdAt)}`,
    }));
  }

  private openForm(
    title: string,
    fields: CareField[],
    submit: CareForm["submit"],
  ) {
    this.emit({ form: { id: ++this.formSequence, title, fields, submit } });
  }

  dismiss() {
    if (!this.view.busy) this.emit({ form: null, evidence: null });
  }

  async submit(values: Record<string, string>, formId = this.view.form?.id) {
    const form = this.view.form;
    if (!form || form.id !== formId || this.view.paused) return;
    await this.act(async () => {
      for (const field of form.fields) {
        if (field.optional && !values[field.key]) continue;
        if (field.type === "check") {
          if (values[field.key] !== "true") throw new Error(`Confirmation required · ${field.label}`);
        } else if (field.type === "select") {
          if (!values[field.key] || !field.options?.some(o => o.value === values[field.key]))
            throw new Error(`Choose a valid option · ${field.label}`);
        } else required(values, field.key);
      }
      await form.submit(values);
      if (this.view.form && this.view.form.id !== form.id) return;
      this.emit({ form: null, notice: "সংরক্ষিত · Saved in sandbox" });
    });
  }

  private async fetchHome(send: CareTransport, profile: CareProfile, queue: LoanQueue, cursor?: string) {
    this.loanQueue = queue;
    const isBankStaff = profile.memberships.some((m) => m.role === "BANK_STAFF");
    const isInstitution = profile.memberships.some((m) =>
      ["BANK_STAFF", "INSURER_STAFF", "ADMIN", "VET"].includes(m.role),
    );
    const isAdmin = profile.memberships.some((m) => m.role === "ADMIN");
    const query = new URLSearchParams({ limit: "25" });
    if (queue !== "all") query.set("status", queue);
    if (cursor) query.set("cursor", cursor);
    const [wallet, loansPage, animalsPage] = await Promise.all([
      isInstitution ? null : send<FinanceWallet>("/me/wallet"),
      send<CarePage<FinanceLoan>>(`/loans?${query}`),
      isInstitution ? null : send<CarePage<CareAnimal>>("/animals?limit=25"),
    ]);
    return { profile, isBankStaff, isInstitution, isAdmin, queue, cursor, wallet, loansPage, animalsPage };
  }

  async home(queue = this.loanQueue, cursor?: string) {
    const data = await this.authenticated((send, profile) =>
      this.fetchHome(send, profile, queue, cursor),
    );
    this.renderHome(data);
  }

  private renderHome(data: Awaited<ReturnType<FinanceWorkspace["fetchHome"]>>) {
    const { profile, isBankStaff, isInstitution, isAdmin, queue, cursor, wallet, loansPage, animalsPage } = data;
    this.list(() => this.home(queue, cursor));

    this.emit({
      profile,
      title: isBankStaff
        ? `ব্যাংক ড্যাশবোর্ড · Bank dashboard · ${queue === "all" ? "All loans" : queue}`
        : "স্যান্ডবক্স ঋণ ও লেজার · Lending & ledger sandbox",
      disclosure: wallet?.disclosure || SANDBOX_DISCLOSURE,
      notice: "",
      form: null,
      actions: [
        ...(isBankStaff ? [
          this.action("সব ঋণ · All loans", () => this.home("all")),
          this.action("আবেদন · Loan applications", () => this.home("SUBMITTED")),
          this.action("চলমান ঋণ · Active loans", () => this.home("ACTIVE")),
          this.action("নিষ্পত্তি · Settled loans", () => this.home("SETTLED")),
        ] : []),
        ...(loansPage.nextCursor ? [
          this.action("পরের পাতা · Next loans", () => this.home(queue, loansPage.nextCursor!)),
        ] : []),
        ...(cursor ? [this.action("প্রথম পাতা · First loans", () => this.home(queue))] : []),
        this.action(
          "বীমা ও দাবি স্যান্ডবক্স · Insurance & claims",
          () => this.insuranceHome(),
        ),
        ...(animalsPage?.items.length
          ? [
              this.action(
                "জামানত যাচাই ও ঋণ কোট · Check collateral & quote",
                () => this.eligibilityList(),
              ),
            ]
          : []),
        ...(!isInstitution || isBankStaff ? [
          this.action("মূল্যায়নের অনুরোধ · Valuation requests", () => this.requestsView()),
        ] : []),
        ...(isBankStaff
          ? [
              this.action(
                "মূল্যায়ন ও ঝুঁকি · Bank valuations",
                () => this.bankValuations(),
              ),
            ]
          : []),
        ...(isAdmin
          ? [
              this.action(
                "লেজার সমন্বয় যাচাই · Reconcile ledger",
                async () => this.reconcileView(),
              ),
            ]
          : []),
      ],
      cards: [
        ...(wallet ? [{
          id: "wallet-summary",
          group: "ওয়ালেট · Sandbox wallet",
          title: `স্যান্ডবক্স ওয়ালেট · Sandbox ledger balance: ${displayBdt(wallet.balanceMinor)}`,
          lines: [
            `Account: ${wallet.accountCode} · Withdrawable: No`,
            `Recent ledger entries: ${wallet.entries.length} · Payment intents: ${wallet.paymentIntents.length}`,
          ],
          actions: [],
        }] : []),
        ...(wallet?.paymentIntents ?? [])
          .filter((intent) => intent.status === "PENDING" && intent.provider === "SANDBOX_SIMULATOR")
          .map((intent) => ({
            id: `intent-${intent.id}`,
            group: "অপেক্ষমাণ পেমেন্ট · Pending payments",
            title: `অপেক্ষমাণ পেমেন্ট · Pending ${intent.kind} · ${displayBdt(intent.amountMinor)}`,
            lines: [
              careTime(intent.createdAt),
              `Provider: ${intent.provider} · Status: ${intent.status}`,
            ],
            actions: [
              this.action("স্যান্ডবক্স পেমেন্ট সম্পন্ন করুন · Complete sandbox payment", async () => {
                await this.write(`/payment-intents/${intent.id}/sandbox-complete`, {});
                await this.home(queue, cursor);
              }),
            ],
          })),
        ...loansPage.items.map((loan) => ({
          ...this.loanCard(loan, profile, loan.farmerId !== profile.userId && profile.memberships.some(
            m => m.role === "BANK_STAFF" && m.organizationId === loan.bankOrganizationId,
          )),
          group: "ঋণসমূহ · Loans",
        })),
        ...(wallet?.entries ?? []).slice(0, 25).map((entry) => ({
          id: entry.id,
          group: "সাম্প্রতিক লেজার · Recent ledger entries",
          title: `লেজার এন্ট্রি · ${entry.direction} · ${displayBdt(entry.amountMinor)}`,
          lines: [
            careTime(entry.createdAt),
            entry.transaction?.description ??
              entry.transaction?.referenceKind ??
              "Balanced double-entry leg",
          ],
          actions: [],
        })),
      ],
    });
  }

  private loanCard(
    loan: FinanceLoan,
    profile: CareProfile,
    isBankStaff: boolean,
  ): CareCard {
    const isBorrower = loan.farmerId === profile.userId;
    return {
      id: loan.id,
      title: `ঋণ · Loan · ${loan.status} · ${displayBdt(loan.principalMinor)}`,
      lines: [
        subject(loan),
        `Purpose: ${loan.purpose} · Term: ${loan.termMonths} month(s)`,
        `Total payable: ${displayBdt(loan.totalPayableMinor)} · Repaid: ${displayBdt(loan.repaidMinor)} · Outstanding: ${displayBdt(loan.outstandingMinor)}`,
        ...(loan.decisionNote ? [`Bank note: ${loan.decisionNote}`] : []),
      ],
      actions: [
        this.action("কিস্তির সূচি · Installments", () =>
          this.installmentsView(loan, isBankStaff),
        ),
        this.action("বীমা নিষ্পত্তি · Loan settlements", () => this.settlements(loan)),
        ...(isBankStaff && loan.status === "SUBMITTED"
          ? [
              this.action("Approve loan", async () =>
                this.decisionForm(loan, "approve"),
              ),
              this.action("Reject loan", async () =>
                this.decisionForm(loan, "reject"),
              ),
            ]
          : []),
        ...(isBankStaff && loan.status === "APPROVED"
          ? [
              this.confirmAction("Disburse (sandbox)", `Disburse loan · ${subject(loan)}`,
                `Confirm disbursement of ${displayBdt(loan.principalMinor)} in the sandbox`, async () => {
                await this.write(
                  `/loans/${loan.id}/disburse`,
                  { provider: "SANDBOX_SIMULATOR" },
                  loan.version,
                );
                await this.home();
              }),
            ]
          : []),
        ...(isBorrower && loan.status === "ACTIVE"
          ? [
              this.action("Repay from sandbox wallet", async () =>
                this.repayForm(loan, "WALLET"),
              ),
              this.action("Create sandbox repayment intent", async () =>
                this.repayForm(loan, "SANDBOX_SIMULATOR"),
              ),
            ]
          : []),
      ],
    };
  }

  openValuationRequests(cursor?: string) {
    return this.requestsView(cursor);
  }

  openBankValuations(cursor?: string) {
    return this.bankValuations(cursor);
  }

  openReconcile() {
    return this.reconcileView();
  }

  openLoanQuoteForm(animal: CareAnimal, valuationId: string, maxCapMinor: string) {
    this.quoteForm(animal, valuationId, maxCapMinor);
  }

  openRequestValuation(animal: CareAnimal) {
    return this.requestValuation(animal);
  }

  openApplyPolicyForm(animal: CareAnimal) {
    return this.applyPolicyForm(animal);
  }

  private async settlements(loan: FinanceLoan) {
    const settlements = await this.request<{ items: (FinanceClaimAllocation & { createdAt: string })[] }>(`/loans/${loan.id}/settlements`);
    this.list(() => this.settlements(loan));
    this.emit({
      title: `বীমা নিষ্পত্তি · Loan settlements · ${subject(loan)}`,
      actions: [this.action("Back to loans", () => this.home())],
      notice: settlements.items.length ? "" : "No insurance settlements for this loan.",
      cards: settlements.items.map((item) => ({
        id: item.id,
        title: displayBdt(item.debtAllocatedMinor),
        lines: [careTime(item.createdAt)],
        actions: [],
      })),
    });
  }

  private async eligibilityList(cursor?: string) {
    const { page, results } = await this.authenticated(async (send) => {
      const animalPage = await send<CarePage<CareAnimal>>(
        `/animals?limit=10${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
      );
      const enriched = await Promise.all(
        animalPage.items.map(async (animal) => ({
          animal,
          eligibility: await send<FinanceEligibility>(
            `/animals/${animal.id}/collateral-eligibility`,
          ),
        })),
      );
      return { page: animalPage, results: enriched };
    });
    this.list(() => this.eligibilityList(cursor));
    this.emit({
      title: "জামানত যোগ্যতা · Collateral eligibility (70% LTV cap)",
      form: null,
      actions: [
        this.action("Back to finance sandbox", () => this.home()),
        ...(page.nextCursor ? [this.action("Next animals", () => this.eligibilityList(page.nextCursor!))] : []),
        ...(cursor ? [this.action("First animals", () => this.eligibilityList())] : []),
      ],
      cards: results.map(({ animal, eligibility }) => ({
        id: animal.id,
        title: `${animal.name} · ${animal.tag} · ${eligibility.eligible ? "Eligible" : eligibility.reason}`,
        lines: [
          `Farmer estimate (non-authoritative): ${displayBdt(eligibility.farmerEstimatedValueMinor)}`,
          eligibility.latestApprovedValuation
            ? `Bank approved valuation: ${displayBdt(eligibility.latestApprovedValuation.approvedValueMinor)} · 70% Max Loan Cap: ${displayBdt(eligibility.latestApprovedValuation.maxLoanCap70Minor)}`
            : "No current approved bank valuation on file.",
        ],
        actions: [
          ...(animal.status === "ACTIVE" && !eligibility.hasLiveCollateralReservation && eligibility.reason !== "ANIMAL_ALREADY_COMMITTED"
            ? [this.action("Request a bank valuation", () => this.requestValuation(animal))]
            : []),
          ...(eligibility.eligible && eligibility.latestApprovedValuation
          ? [
              this.action("Request loan quote", async () =>
                this.quoteForm(
                  animal,
                  eligibility.latestApprovedValuation!.id,
                  eligibility.latestApprovedValuation!.maxLoanCap70Minor,
                ),
              ),
            ]
          : []),
        ],
      })),
    });
  }

  private quoteForm(
    animal: CareAnimal,
    valuationId: string,
    maxCapMinor: string,
  ) {
    this.openForm(
      `ঋণ কোট · Request loan quote for ${animal.name} (Max: ${maxCapMinor} poisha)`,
      [
        f(
          "requestedPrincipalMinor",
          `Requested principal in poisha (<= ${maxCapMinor})`,
          maxCapMinor,
          "number",
        ),
        select("termMonths", "Term (months)", [
          { value: "3", label: "3 months" },
          { value: "6", label: "6 months" },
          { value: "12", label: "12 months" },
        ]),
      ],
      async (v) => {
        const quote = await this.write<FinanceQuote>("/loans/quotes", {
          animalId: animal.id,
          valuationId,
          requestedPrincipalMinor: v.requestedPrincipalMinor,
          termMonths: Number(v.termMonths),
        });
        this.openForm(
          `Review loan · ${animal.name} · ${animal.tag} · ${formatMinorBdt(quote.requestedPrincipalMinor)} for ${quote.termMonths} months`,
          [
            f("purpose", "Loan purpose"),
            confirm(`I accept the total repayment of ${formatMinorBdt(quote.totalRepayableMinor)} and apply for this loan. Quote expires ${careTime(quote.expiresAt)}.`),
          ],
          async (application) => {
            if (Date.parse(quote.expiresAt) <= Date.now())
              throw new Error("This quote expired. Close the form and request a new quote.");
            await this.write("/loans", { quoteId: quote.id, purpose: application.purpose });
            await this.home();
          },
        );
      },
    );
  }

  private async requestValuation(animal: CareAnimal) {
    const banks = await this.options<{ id: string; name: string }>("/banks");
    if (!banks.length) throw new Error("No bank is available to assess this animal.");
    this.openForm(
      `ব্যাংক মূল্যায়ন · Request a valuation · ${animal.name} · ${animal.tag}`,
      [
        choose("bankId", "ব্যাংক · Bank", banks.map(bank => ({ value: bank.id, label: bank.name }))),
        f("consent", "I authorize this bank to review my name and this animal’s identification, breed and weight for an assessment. After assessment it can also see vaccination and checkup counts, collateral status and estimated value. I can withdraw before assessment.", "false", "check"),
      ],
      async values => {
        await this.write("/valuation-requests", {
          animalId: animal.id, bankId: values.bankId, consent: values.consent === "true",
        });
        await this.requestsView();
      },
    );
  }

  private async requestsView(cursor?: string) {
    const page = await this.request<CarePage<ValuationRequest>>(
      `/valuation-requests?limit=25${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    this.list(() => this.requestsView(cursor));
    this.emit({
      title: "মূল্যায়নের অনুরোধ · Open valuation requests",
      notice: page.items.length ? "" : "No requests are waiting for a bank assessment.",
      form: null,
      actions: [
        this.action("Back to loans", () => this.home()),
        ...(page.nextCursor ? [this.action("Next requests", () => this.requestsView(page.nextCursor!))] : []),
        ...(cursor ? [this.action("First requests", () => this.requestsView())] : []),
      ],
      cards: page.items.map(row => ({
        id: row.id,
        title: subject(row),
        lines: [
          `${row.animal.species} · ${row.animal.breed} · ${row.animal.weightKg} kg`,
          careTime(row.createdAt),
        ],
        actions: row.farmerId === this.identity
          ? [this.confirmAction("Withdraw request", `Withdraw request · ${subject(row)}`,
              "Withdraw this bank’s pending valuation request", async () => {
                await this.write(`/valuation-requests/${row.id}/withdraw`);
                await this.requestsView();
              })]
          : [this.action("Assess animal", async () => this.valuationForm(row))],
      })),
    });
  }

  private async bankValuations(cursor?: string) {
    const page = await this.request<CarePage<BankValuation>>(
      `/bank/valuations?limit=25${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    this.list(() => this.bankValuations(cursor));
    this.emit({
      title: "মূল্যায়ন ও ঝুঁকি · Bank valuations",
      notice: page.items.length ? "" : "No valuations recorded for your bank.",
      form: null,
      actions: [
        this.action("Back to loans", () => this.home()),
        ...(page.nextCursor ? [this.action("Next valuations", () => this.bankValuations(page.nextCursor!))] : []),
        ...(cursor ? [this.action("First valuations", () => this.bankValuations())] : []),
      ],
      cards: page.items.map(row => ({
        id: row.id,
        title: subject(row),
        lines: [`Valuation v${row.version} · ${row.status} · ${careTime(row.createdAt)}`],
        actions: row.animal ? [this.action("Review valuation and risk", () => this.animalValuationsView(row.animalId))] : [],
      })),
    });
  }

  private valuationForm(request: ValuationRequest) {
    this.openForm(
      `নতুন জামানত মূল্যায়ন · Draft valuation · ${subject(request)}`,
      [
        f(
          "assessedValueMinor",
          "Assessed value in poisha (100 = BDT 1)",
          "",
          "number",
        ),
        f(
          "approvedValueMinor",
          "Proposed value in poisha (up to assessed value)",
          "",
          "number",
        ),
        f("notes", "Inspection & valuation notes", "", "multiline"),
        f("expiresAt", "Valid through (YYYY-MM-DD, Bangladesh)", "", "date"),
        confirm("Record this inspection and send the valuation for independent approval"),
      ],
      async (v) => {
        const expires = new Date(`${v.expiresAt}T23:59:59.999+06:00`);
        if (!Number.isFinite(expires.getTime()) || expires.getTime() <= Date.now() ||
            new Date(expires.getTime() + 6 * 3600000).toISOString().slice(0, 10) !== v.expiresAt)
          throw new Error("Choose a valid expiry date in Bangladesh.");
        await this.write("/valuations", {
          requestId: request.id,
          animalId: request.animalId,
          assessedValueMinor: v.assessedValueMinor,
          approvedValueMinor: v.approvedValueMinor,
          notes: v.notes,
          expiresAt: expires.toISOString(),
        });
        await this.animalValuationsView(request.animalId);
      },
    );
  }

  private async animalValuationsView(animalId: string) {
    const [valuations, risk] = await Promise.all([
      this.request<{ items: FinanceValuation[] }>(
        `/animals/${animalId}/valuations`,
      ),
      this.request<{
        animalId: string;
        name: string;
        tag: string;
        species: string;
        breed: string;
        status: string;
        weightKg: string;
        verifiedVetVaccinationCount: number;
        verifiedVetCheckupCount: number;
        hasLiveCollateralReservation: boolean;
        clinicalDetailsRedacted: boolean;
      }>(`/animals/${animalId}/collateral-risk`),
    ]);
    this.list(() => this.animalValuationsView(animalId));
    this.emit({
      title: `পশুর জামানত ও ঝুঁকি · Collateral & risk · ${risk.name} · ${risk.tag}`,
      form: null,
      actions: [this.action("Back to valuations", () => this.bankValuations()), this.action("Back to loans", () => this.home())],
      cards: [
        {
          id: `risk-${animalId}`,
          title: `Redacted risk summary · ${risk.species} (${risk.breed})`,
          lines: [
            `Status: ${risk.status} · Weight: ${risk.weightKg} kg`,
            `Verified vet vaccinations: ${risk.verifiedVetVaccinationCount} · Checkups: ${risk.verifiedVetCheckupCount}`,
            `Live collateral reservation: ${risk.hasLiveCollateralReservation ? "Yes" : "No"} · Clinical notes redacted: ${risk.clinicalDetailsRedacted ? "Yes" : "No"}`,
          ],
          actions: [],
        },
        ...valuations.items.map((val) => ({
          id: val.id,
          title: `Valuation v${val.version} · ${val.status} · ${displayBdt(val.approvedValueMinor)}`,
          lines: [
            `70% LTV Cap: ${displayBdt(val.maxLoanCap70Minor)} · Expires: ${careTime(val.expiresAt)}`,
            val.notes,
          ],
          actions:
            val.status === "DRAFT" && val.assessorId !== this.identity
              ? [
                  this.confirmAction(
                    "Approve valuation (maker/checker)",
                    `Approve valuation v${val.version} · ${risk.name} · ${risk.tag}`,
                    `I reviewed and approve the value of ${displayBdt(val.approvedValueMinor)}`,
                    async () => {
                      await this.write(
                        `/valuations/${val.id}/approve`,
                        {},
                        val.version,
                      );
                      await this.animalValuationsView(animalId);
                    },
                  ),
                ]
              : [],
        })),
      ],
    });
  }

  private decisionForm(loan: FinanceLoan, decision: "approve" | "reject") {
    this.openForm(
      `${decision === "approve" ? "Approve" : "Reject"} loan application · ${subject(loan)}`,
      [f("note", "Decision note", "", "multiline"),
        confirm(`Confirm the decision on ${formatMinorBdt(loan.principalMinor)}`)],
      async (v) => {
        await this.write(
          `/loans/${loan.id}/decision`,
          { decision, note: v.note },
          loan.version,
        );
        await this.home();
      },
    );
  }

  private repayForm(
    loan: FinanceLoan,
    provider: "WALLET" | "SANDBOX_SIMULATOR",
  ) {
    this.openForm(
      `কিস্তি পরিশোধ · Repay loan (${provider}) · ${subject(loan)}`,
      [
        f(
          "amountMinor",
          `Amount in poisha (<= ${loan.outstandingMinor})`,
          loan.outstandingMinor,
          "number",
        ),
        confirm("Confirm repayment of the amount entered above"),
      ],
      async (v) => {
        await this.write(`/loans/${loan.id}/repayment-intents`, {
          amountMinor: v.amountMinor,
          provider,
        });
        await this.home();
      },
    );
  }

  private async installmentsView(loan: FinanceLoan, isBankStaff: boolean) {
    const schedule = await this.request<{
      loanId: string;
      version: number;
      status: string;
      totalRepayableMinor: string;
      repaidMinor: string;
      outstandingMinor: string;
      items: FinanceInstallment[];
    }>(`/loans/${loan.id}/installments`);

    this.list(() => this.installmentsView(loan, isBankStaff));
    this.emit({
      title: `কিস্তির সূচি · Installments (${schedule.status}) · ${subject(loan)}`,
      form: null,
      actions: [this.action("Back to finance sandbox", () => this.home())],
      cards: schedule.items.map((inst) => ({
        id: inst.id,
        title: `Installment #${inst.installmentNumber} · ${inst.status}`,
        lines: [
          `Due: ${careTime(inst.dueAt)}`,
          `Principal due: ${displayBdt(inst.principalMinor)} · Paid: ${displayBdt(inst.paidMinor)}`,
          ...(inst.graceReason ? [`Grace reason: ${inst.graceReason}`] : []),
        ],
        actions:
          isBankStaff && schedule.status === "ACTIVE" && inst.status !== "PAID"
            ? [
                this.action("Grant grace extension", async () =>
                  this.openForm(
                    `Grant grace on installment #${inst.installmentNumber} · ${subject(loan)}`,
                    [
                      f("graceDays", "Grace days (1-90)", "14", "number"),
                      f(
                        "reason",
                        "Reviewed production-drop reason",
                        "",
                        "multiline",
                      ),
                    ],
                    async (v) => {
                      await this.write(
                        `/loans/${loan.id}/grace`,
                        {
                          installmentId: inst.id,
                          graceDays: Number(v.graceDays),
                          reason: v.reason,
                        },
                        schedule.version,
                      );
                      await this.installmentsView(loan, isBankStaff);
                    },
                  ),
                ),
              ]
            : [],
      })),
    });
  }

  private async reconcileView() {
    const report = await this.request<{
      balanced: boolean;
      transactionCount: number;
      entryCount: number;
      totalDebitMinor: string;
      totalCreditMinor: string;
      unbalancedTransactionIds: string[];
    }>("/admin/ledger/reconciliation");
    this.list(() => this.reconcileView());
    this.emit({
      title: "লেজার সমন্বয় · Admin ledger reconciliation",
      form: null,
      actions: [this.action("Back to finance sandbox", () => this.home())],
      cards: [
        {
          id: "reconciliation",
          title: report.balanced
            ? "Balanced: All ledger transactions sum to zero"
            : "Unbalanced ledger detected",
          lines: [
            `Transactions: ${report.transactionCount} · Entries: ${report.entryCount}`,
            `Total debits: ${displayBdt(report.totalDebitMinor)} · Total credits: ${displayBdt(report.totalCreditMinor)}`,
          ],
          actions: [],
        },
      ],
    });
  }

  private async fetchInsuranceHome(
    send: CareTransport,
    profile: CareProfile,
    queue: InsuranceQueue,
    cursor?: string,
    claimCursor?: string,
  ) {
    this.insuranceQueue = queue;
    const query = new URLSearchParams({ limit: "25" });
    if (queue === "SUBMITTED" || queue === "ACTIVE") query.set("status", queue);
    if (cursor) query.set("cursor", cursor);
    const isInsurerStaff = profile.memberships.some((m) => m.role === "INSURER_STAFF");
    const isVet = profile.memberships.some((m) => m.role === "VET");
    const isFarmer = !isInsurerStaff && !isVet && !profile.memberships.length;
    const [policiesPage, claimsPage, farmerWallet] = await Promise.all([
      queue === "claims" ? null : send<CarePage<FinancePolicy>>(`/policies?${query}`),
      queue === "all" || queue === "claims"
        ? send<CarePage<FinanceClaim>>(`/claims?limit=25${claimCursor ? `&cursor=${encodeURIComponent(claimCursor)}` : ""}`)
        : null,
      isFarmer
        ? send<FinanceWallet>("/me/wallet").catch(() => null)
        : null,
    ]);
    return { profile, queue, cursor, claimCursor, isInsurerStaff, isVet, isFarmer, policiesPage, claimsPage, farmerWallet };
  }

  async insuranceHome(queue = this.insuranceQueue, cursor?: string, claimCursor?: string) {
    const data = await this.authenticated((send, profile) =>
      this.fetchInsuranceHome(send, profile, queue, cursor, claimCursor),
    );
    this.renderInsuranceHome(data);
  }

  private renderInsuranceHome(data: Awaited<ReturnType<FinanceWorkspace["fetchInsuranceHome"]>>) {
    const { profile, queue, cursor, claimCursor, isInsurerStaff, isVet, isFarmer, policiesPage, claimsPage, farmerWallet } = data;
    const pendingPremiumIntents = (farmerWallet?.paymentIntents ?? []).filter(
      (intent) =>
        intent.kind === "POLICY_PREMIUM" &&
        intent.status === "PENDING" &&
        intent.provider === "SANDBOX_SIMULATOR",
    );
    this.list(() => this.insuranceHome(queue, cursor, claimCursor));

    const canViewLending =
      isFarmer ||
      profile.memberships.some((m) =>
        ["BANK_STAFF", "ADMIN"].includes(m.role),
      );
    this.emit({
      disclosure: SANDBOX_DISCLOSURE,
      evidence: null,
      profile,
      title: isInsurerStaff
        ? `বীমা ড্যাশবোর্ড · Insurer dashboard · ${queue === "all" ? "Overview" : queue}`
        : isVet
          ? "বীমা দাবি ক্লিনিক্যাল পর্যালোচনা · Vet claim clinical review"
          : "স্যান্ডবক্স বীমা ও দাবি · Insurance & claim settlement sandbox",
      notice: "",
      form: null,
      actions: [
        ...(canViewLending
          ? [this.action("Back to finance sandbox", () => this.home())]
          : []),
        this.action("বীমা সারাংশ · Insurance overview", () => this.insuranceHome("all")),
        this.action("আবেদন · Policy applications", () => this.insuranceHome("SUBMITTED")),
        this.action("সক্রিয় পলিসি · Active policies", () => this.insuranceHome("ACTIVE")),
        this.action("দাবি · Claims", () => this.insuranceHome("claims")),
        ...(policiesPage?.nextCursor ? [this.action("Next policies", () => this.insuranceHome(queue, policiesPage.nextCursor!, claimCursor))] : []),
        ...(claimsPage?.nextCursor ? [this.action("Next claims", () => this.insuranceHome(queue, cursor, claimsPage.nextCursor!))] : []),
        ...(cursor || claimCursor ? [this.action("First page", () => this.insuranceHome(queue))] : []),
        ...(isFarmer
          ? [this.action("নতুন বীমা আবেদন · Apply for policy", () => this.policyAnimals())] : []),
      ],
      cards: [
        ...pendingPremiumIntents.map((intent) => ({
          id: `premium-intent-${intent.id}`,
          group: "অপেক্ষমাণ প্রিমিয়াম · Pending premiums",
          title: `প্রিমিয়াম পেমেন্ট অপেক্ষমাণ · Pending policy premium · ${displayBdt(intent.amountMinor)}`,
          lines: [
            careTime(intent.createdAt),
            "Complete this sandbox payment to activate the approved insurance policy.",
          ],
          actions: [
            this.action("স্যান্ডবক্স পেমেন্ট সম্পন্ন করুন · Complete sandbox payment", async () => {
              await this.write(`/payment-intents/${intent.id}/sandbox-complete`, {});
              await this.insuranceHome(queue, cursor, claimCursor);
            }),
          ],
        })),
        ...(policiesPage?.items ?? []).map((policy) => ({
          ...this.policyCard(policy, profile, policy.farmerId !== profile.userId && profile.memberships.some(
            m => m.role === "INSURER_STAFF" && m.organizationId === policy.insurerOrganizationId,
          )),
          group: "বীমা পলিসি · Policies",
        })),
        ...(claimsPage?.items ?? []).map((claim) => ({
          ...this.claimCard(claim, profile, claim.farmerId !== profile.userId && profile.memberships.some(
            m => m.role === "INSURER_STAFF" && m.organizationId === claim.insurerOrganizationId,
          ), isVet),
          group: "বীমা দাবি · Claims",
        })),
      ],
    });
  }

  private policyCard(
    policy: FinancePolicy,
    profile: CareProfile,
    isInsurerStaff: boolean,
  ): CareCard {
    const isOwner = policy.farmerId === profile.userId;
    return {
      id: policy.id,
      title: `বীমা পলিসি · Policy v${policy.policyVersion} · ${policy.status} · Coverage ${displayBdt(policy.coverageMinor)}`,
      lines: [
        subject(policy),
        `Premium: ${displayBdt(policy.premiumMinor)} · Term: ${policy.termMonths} month(s)`,
        policy.startsAt && policy.endsAt
          ? `Active window: ${careTime(policy.startsAt)} → ${careTime(policy.endsAt)}`
          : "Coverage window activates only after premium confirmation.",
        ...(policy.decisionNote ? [`Insurer note: ${policy.decisionNote}`] : []),
      ],
      actions: [
        ...(isInsurerStaff && policy.status === "SUBMITTED"
          ? [
              this.action("Approve policy (awaiting premium)", async () =>
                this.decidePolicyForm(policy, "approve"),
              ),
              this.action("Reject policy", async () =>
                this.decidePolicyForm(policy, "reject"),
              ),
            ]
          : []),
        ...(isOwner && policy.status === "APPROVED_AWAITING_PREMIUM"
          ? [
              this.confirmAction("Pay premium from sandbox wallet", `Pay premium · ${subject(policy)}`,
                `Confirm payment of ${displayBdt(policy.premiumMinor)} from the sandbox wallet`, async () => {
                await this.write(
                  `/policies/${policy.id}/premium-intents`,
                  { provider: "WALLET" },
                  policy.version,
                );
                await this.insuranceHome();
              }),
              this.confirmAction("Create sandbox premium intent", `Request premium payment · ${subject(policy)}`,
                `Request a payment of ${displayBdt(policy.premiumMinor)} in the sandbox`, async () => {
                await this.write(
                  `/policies/${policy.id}/premium-intents`,
                  { provider: "SANDBOX_SIMULATOR" },
                  policy.version,
                );
                await this.insuranceHome();
              }),
            ]
          : []),
        ...(isOwner && policy.status === "ACTIVE"
          ? [
              this.action("Submit death claim", async () =>
                this.submitClaimForm(policy),
              ),
            ]
          : []),
        ...(isOwner && policy.status === "EXPIRED"
          ? [
              this.action("Renew policy", async () =>
                this.renewPolicyForm(policy),
              ),
            ]
          : []),
      ],
    };
  }

  private claimCard(
    claim: FinanceClaim,
    profile: CareProfile,
    isInsurerStaff: boolean,
    isVet: boolean,
  ): CareCard {
    const alloc = claim.settlementAllocation;
    const reviewedByMe = claim.reviews?.some(
      review => review.authorRole === "INSURER_STAFF" && review.authorId === profile.userId,
    ) || claim.referralGrants?.some(grant => grant.referredById === profile.userId);
    const referred = isVet && claim.referralGrants?.some(
      grant => grant.vetId === profile.userId && grant.status === "ACTIVE" && Date.parse(grant.expiresAt) > Date.now(),
    );
    return {
      id: claim.id,
      title: `বীমা দাবি · Claim (${claim.incidentKind}) · ${claim.status} · Claimed ${displayBdt(claim.claimedAmountMinor)}`,
      lines: [
        subject(claim),
        `Incident: ${careTime(claim.incidentAt)} · Review target: ${careTime(claim.reviewTargetAt)}`,
        `Description: ${claim.description}`,
        `Evidence files: ${claim.evidenceLinks?.length ?? 0} · Reviews/opinions: ${claim.reviews?.length ?? 0}`,
        ...(claim.reviews ?? []).map(review => `${careTime(review.createdAt)} · ${review.recommendation} · ${review.notes}`),
        ...(claim.decisionNote ? [claim.decisionNote] : []),
        ...(isInsurerStaff && reviewedByMe && ["UNDER_REVIEW", "VET_REVIEWED"].includes(claim.status)
          ? ["A different insurer officer must approve this claim."] : []),
        ...(claim.approvedAmountMinor
          ? [`Approved payout: ${displayBdt(claim.approvedAmountMinor)}`]
          : []),
        ...(alloc
          ? [
              `Debt-first settlement: Loan debt paid ${displayBdt(alloc.debtAllocatedMinor)} · Farmer remainder ${displayBdt(alloc.farmerAllocatedMinor)}`,
            ]
          : []),
      ],
      actions: [
        ...(isInsurerStaff || referred || claim.farmerId === profile.userId
          ? (claim.evidenceLinks ?? []).map((link, index) =>
              this.action(`View evidence ${index + 1}`, async () => {
                const data = await this.request<ArrayBuffer>(`/files/${link.fileId}/download`, { binary: true });
                this.emit({ evidence: {
                  title: `Evidence ${index + 1} · ${subject(claim)}`,
                  image: `data:image/png;base64,${careBase64(new Uint8Array(data))}`,
                } });
              }))
          : []),
        ...(isInsurerStaff &&
        ["SUBMITTED", "UNDER_REVIEW"].includes(claim.status)
          ? [
              this.action("Run advisory review check", async () => {
                await this.write(
                  `/claims/${claim.id}/review-requests`,
                  {},
                  claim.version,
                );
                await this.insuranceHome();
              }),
              this.action("Refer claim to verified vet", async () =>
                this.referClaimForm(claim),
              ),
            ]
          : []),
        ...(referred && claim.status === "REFERRED_TO_VET"
          ? [
              this.action("Submit vet clinical opinion", async () =>
                this.vetOpinionForm(claim),
              ),
            ]
          : []),
        ...(isInsurerStaff &&
        ["UNDER_REVIEW", "VET_REVIEWED"].includes(claim.status)
          ? [
              ...(!reviewedByMe ? [this.action("Approve claim (maker/checker)", async () =>
                this.decideClaimForm(claim, "approve"),
              )] : []),
              this.action("Reject claim", async () =>
                this.decideClaimForm(claim, "reject"),
              ),
            ]
          : []),
        ...(isInsurerStaff && claim.status === "APPROVED"
          ? [
              this.confirmAction("Settle claim (debt-first ledger)", `Settle claim · ${subject(claim)}`,
                `Settle ${formatMinorBdt(claim.approvedAmountMinor!)}. Outstanding debt is paid before the farmer receives the remainder.`, async () => {
                await this.write(
                  `/claims/${claim.id}/settlements`,
                  { provider: "WALLET" },
                  claim.version,
                );
                await this.insuranceHome();
              }),
            ]
          : []),
      ],
    };
  }

  private async policyAnimals(cursor?: string) {
    const page = await this.request<CarePage<CareAnimal>>(
      `/animals?limit=25${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`,
    );
    this.list(() => this.policyAnimals(cursor));
    this.emit({
      title: "পশু বাছাই · Choose an animal to insure",
      notice: page.items.length ? "Only active animals can be insured." : "Add your animal in Care before applying.",
      actions: [
        this.action("Back to insurance", () => this.insuranceHome()),
        ...(page.nextCursor ? [this.action("Next animals", () => this.policyAnimals(page.nextCursor!))] : []),
        ...(cursor ? [this.action("First animals", () => this.policyAnimals())] : []),
      ],
      cards: page.items.map(animal => ({
        id: animal.id,
        title: `${animal.name} · ${animal.tag}`,
        lines: [animal.species, animal.status],
        actions: animal.status === "ACTIVE"
          ? [this.action("Choose this animal", () => this.applyPolicyForm(animal))]
          : [],
      })),
    });
  }

  private async applyPolicyForm(animal: CareAnimal) {
    const [insurers, files] = await Promise.all([
      this.options<{ id: string; name: string }>("/insurers"),
      this.evidenceChoices(animal.id),
    ]);
    if (!insurers.length) throw new Error("No active insurer is accepting applications.");
    this.openForm(
      `নতুন বীমা আবেদন · Apply for insurance · ${animal.name} · ${animal.tag}`,
      [
        choose("insurerOrganizationId", "বীমা প্রতিষ্ঠান · Insurer", insurers.map(row => ({ value: row.id, label: row.name }))),
        f("coverageMinor", "Coverage amount in poisha", "", "number"),
        f("premiumMinor", "Premium amount in poisha", "", "number"),
        select("termMonths", "Coverage term (months)", [
          { value: "6", label: "6 months" },
          { value: "12", label: "12 months" },
        ]),
        ...(files.length ? [choose("evidenceFileId", "Optional private evidence", files, true)] : []),
        policyConsent(),
      ],
      async (v) => {
        await this.write("/policies", {
          animalId: animal.id,
          insurerOrganizationId: v.insurerOrganizationId,
          coverageMinor: v.coverageMinor,
          premiumMinor: v.premiumMinor,
          termMonths: Number(v.termMonths),
          ...(files.length && v.evidenceFileId?.trim()
            ? { evidenceFileId: v.evidenceFileId.trim() }
            : {}),
          consent: v.consent === "true",
          consentVersion: "ins-sandbox-v1",
        });
        await this.insuranceHome();
      },
    );
  }

  private decidePolicyForm(
    policy: FinancePolicy,
    decision: "approve" | "reject",
  ) {
    this.openForm(
      `${decision === "approve" ? "Approve" : "Reject"} insurance policy · ${subject(policy)}`,
      [f("note", "Decision note", "", "multiline"),
        confirm(`Confirm the decision on coverage of ${formatMinorBdt(policy.coverageMinor)}`)],
      async (v) => {
        await this.write(
          `/policies/${policy.id}/decision`,
          { decision, note: v.note },
          policy.version,
        );
        await this.insuranceHome();
      },
    );
  }

  private renewPolicyForm(policy: FinancePolicy) {
    this.openForm(
      `পলিসি নবায়ন · Renew expired insurance policy · ${subject(policy)}`,
      [
        f(
          "coverageMinor",
          "Coverage amount in poisha",
          policy.coverageMinor,
          "number",
        ),
        f(
          "premiumMinor",
          "Premium amount in poisha",
          policy.premiumMinor,
          "number",
        ),
        select("termMonths", "Coverage term (months)", [
          { value: "6", label: "6 months" },
          { value: "12", label: "12 months" },
        ], String(policy.termMonths)),
        policyConsent(),
      ],
      async (v) => {
        await this.write(`/policies/${policy.id}/renewals`, {
          coverageMinor: v.coverageMinor,
          premiumMinor: v.premiumMinor,
          termMonths: Number(v.termMonths),
          consent: v.consent === "true",
          consentVersion: "ins-sandbox-v1",
        });
        await this.insuranceHome();
      },
    );
  }

  private async submitClaimForm(policy: FinancePolicy) {
    const files = await this.evidenceChoices(policy.animalId);
    if (!files.length) throw new Error(
      `Open the animal’s passport in Care and upload clinical evidence before submitting this claim · ${subject(policy)}`,
    );
    this.openForm(
      `বীমা দাবি জমা · Submit mortality claim · ${subject(policy)}`,
      [
        f(
          "incidentAt",
          "Incident date in Bangladesh (YYYY-MM-DD)",
          "",
          "date",
        ),
        f("incidentTime", "Incident time in Bangladesh (HH:mm, 24 hours)", "", "time"),
        f(
          "claimedAmountMinor",
          `Claimed amount in poisha (<= ${policy.coverageMinor})`,
          policy.coverageMinor,
          "number",
        ),
        choose("evidenceFileId", "Private evidence for this animal", files),
        f("description", "Incident description", "", "multiline"),
        confirm("I confirm this mortality report and authorize review of the selected evidence by the insurer and a referred veterinarian."),
      ],
      async (v) => {
        const local = `${v.incidentAt}T${v.incidentTime}`;
        const incident = new Date(`${local}:00+06:00`);
        if (!Number.isFinite(incident.getTime()) ||
          new Date(incident.getTime() + 6 * 3600000).toISOString().slice(0, 16) !== local ||
          incident.getTime() > Date.now() ||
            (policy.startsAt && incident.getTime() < Date.parse(policy.startsAt)) ||
          (policy.endsAt && incident.getTime() >= Date.parse(policy.endsAt))) {
          throw new Error("Enter the incident date and time within active coverage, no later than now.");
        }
        await this.write("/claims", {
          policyId: policy.id,
          incidentKind: "DEATH",
          incidentAt: incident.toISOString(),
          claimedAmountMinor: v.claimedAmountMinor,
          description: v.description,
          evidenceFileIds: [v.evidenceFileId!.trim()],
        });
        await this.insuranceHome();
      },
    );
  }

  private async referClaimForm(claim: FinanceClaim) {
    const vets = (await this.options<{ id: string; displayName: string; professional?: { district: string } }>("/vets"))
      .filter(vet => vet.id !== claim.farmerId);
    if (!vets.length) throw new Error("No verified veterinarian is available for this referral.");
    this.openForm(
      `পশুচিকিৎসকের কাছে রেফার · Refer claim · ${subject(claim)}`,
      [
        choose("vetId", "Verified veterinarian", vets.map(vet => ({
          value: vet.id,
          label: [vet.displayName, vet.professional?.district].filter(Boolean).join(" · "),
        }))),
        f("note", "Referral scope and instruction", "", "multiline"),
        confirm("Authorize this veterinarian to review private claim evidence for up to 72 hours"),
      ],
      async (v) => {
        await this.write(
          `/claims/${claim.id}/referrals`,
          { vetId: v.vetId, note: v.note, expiresInHours: 72 },
          claim.version,
        );
        await this.insuranceHome();
      },
    );
  }

  private vetOpinionForm(claim: FinanceClaim) {
    this.openForm(
      `ক্লিনিক্যাল মতামত · Submit clinical opinion · ${subject(claim)}`,
      [
        choose("recommendation", "Clinical recommendation", [
          { value: "CONFIRM_MORTALITY", label: "Confirm mortality evidence" },
          { value: "INCONCLUSIVE", label: "Inconclusive evidence" },
          { value: "REJECT_EVIDENCE", label: "Reject inconsistent evidence" },
        ]),
        f("clinicalOpinion", "Signed clinical assessment", "", "multiline"),
        confirm("Sign this clinical opinion for the selected claim"),
      ],
      async (v) => {
        await this.write(
          `/claims/${claim.id}/opinions`,
          {
            recommendation: v.recommendation,
            clinicalOpinion: v.clinicalOpinion,
          },
          claim.version,
        );
        await this.insuranceHome();
      },
    );
  }

  private decideClaimForm(
    claim: FinanceClaim,
    decision: "approve" | "reject",
  ) {
    this.openForm(
      `${decision === "approve" ? "Approve" : "Reject"} insurance claim · ${subject(claim)}`,
      [
        ...(decision === "approve"
          ? [
              f(
                "approvedAmountMinor",
                `Approved payout in poisha (<= ${claim.claimedAmountMinor})`,
                claim.claimedAmountMinor,
                "number",
              ),
            ]
          : []),
        f("reason", "Decision reason", "", "multiline"),
        confirm("Confirm this claim decision after reviewing the evidence"),
      ],
      async (v) => {
        await this.write(
          `/claims/${claim.id}/decision`,
          {
            decision,
            ...(decision === "approve"
              ? { approvedAmountMinor: v.approvedAmountMinor }
              : {}),
            reason: v.reason,
          },
          claim.version,
        );
        await this.insuranceHome();
      },
    );
  }
}
