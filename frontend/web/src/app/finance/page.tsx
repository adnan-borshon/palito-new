"use client";
import { BanglaVoice } from "@/features/bangla-voice";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  WORKSPACE_SYNC_MS,
  SYNC_PAUSED,
  CareFailure,
  type CareAction,
  type CareTransport,
} from "@palito/shared/care";
import {
  FinanceWorkspace,
  financeInitialView,
  type FinanceView,
} from "@palito/shared/finance-workspace";
import {
  classifyActionPresentation,
  resolveLiveRoleMeta,
} from "@palito/shared/workspace-presentation";
import { csrf } from "@/lib/csrf";
import { Button, EmptyWorkspaceState, KpiCard, WebIcon } from "@/components/ui";
import { WorkbenchForm } from "@/components/workbench-form";
import {
  WorkspaceActions,
  WorkspaceLayout,
  WorkspaceRecords,
  WorkspaceTabs,
} from "@/features/workspace-layout";

const financeQueueTabPattern =
  /(All loans|Loan applications|Active loans|Settled loans|Insurance & claims|Insurance overview|Policy applications|Active policies|Claims|Valuation requests|Bank valuations|Back to finance|Back to loans|Back to insurance)/i;

const transport: CareTransport = async <T,>(path: string, request = {}) => {
  const r = request as Parameters<CareTransport>[1];
  const headers: Record<string, string> = {};
  if (r?.method && r.method !== "GET") {
    headers["X-CSRF-Token"] = await csrf();
    if (r.key) headers["Idempotency-Key"] = r.key;
    if (r.version !== undefined) headers["If-Match"] = String(r.version);
  }
  if (r?.body !== undefined) headers["Content-Type"] = "application/json";
  const response = await fetch(`/api/v1${path}`, {
    method: r?.method ?? "GET",
    signal: r?.signal,
    headers,
    credentials: "same-origin",
    cache: "no-store",
    body: r?.body === undefined ? undefined : JSON.stringify(r.body),
  });
  if (!response.ok) throw new CareFailure(response.status);
  return (r?.binary ? await response.arrayBuffer() : await response.json()) as T;
};

export default function FinancePage() {
  const [view, setView] = useState<FinanceView>(financeInitialView);
  const preview = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (view.evidence) preview.current?.focus();
  }, [view.evidence]);
  const [workspace] = useState(
    () =>
      new FinanceWorkspace(
        transport,
        () => crypto.randomUUID(),
        (v) => setView(v),
      ),
  );
  useEffect(() => {
    const load = () => {
      if (document.visibilityState === "visible")
        void workspace.act(() => workspace.open());
    };
    const refresh = () => {
      if (document.visibilityState === "visible") void workspace.sync();
    };
    const offline = () => workspace.disconnect();
    const reconnect = () => {
      if (document.visibilityState !== "visible") return;
      if (workspace.view.profile) void workspace.sync(true);
      else load();
    };
    const clear = () => workspace.clear();
    const visibility = () =>
      document.visibilityState === "hidden" ? clear() : load();
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", load);
    window.addEventListener("focus", refresh);
    window.addEventListener("offline", offline);
    window.addEventListener("online", reconnect);
    const interval = window.setInterval(refresh, WORKSPACE_SYNC_MS);
    load();
    return () => {
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", load);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", reconnect);
      window.clearInterval(interval);
      clear();
    };
  }, [workspace]);

  const controlsDisabled =
    view.busy || !!view.paused || !!view.form || !!view.evidence;
  const roleMeta = resolveLiveRoleMeta(view.profile);

  // Split queue switcher tabs vs contextual right-rail actions
  const queueTabs: CareAction[] = [];
  const railActions: CareAction[] = [];
  for (const action of view.actions) {
    if (financeQueueTabPattern.test(action.label)) {
      queueTabs.push(action);
    } else {
      railActions.push(action);
    }
  }

  // Live role-scoped KPI summary derived strictly from loaded server records
  const walletCard = view.cards.find((card) => card.id === "wallet-summary");
  const walletBalanceMatch = walletCard?.title.match(/BDT\s+[0-9.,]+/);
  const pendingCount = view.cards.filter((card) =>
    /\b(SUBMITTED|PENDING|UNDER_REVIEW|REFERRED_TO_VET|APPROVED_AWAITING_PREMIUM)\b/i.test(
      `${card.title} ${card.lines.join(" ")}`,
    ),
  ).length;
  const activeCount = view.cards.filter((card) =>
    /\b(ACTIVE|APPROVED|SETTLED|PAID)\b/i.test(card.title),
  ).length;
  const pendingPaymentsCount = view.cards.filter(
    (card) =>
      card.id.startsWith("intent-") || card.id.startsWith("premium-intent-"),
  ).length;

  const hasVoice = !view.paused && !!view.profile?.features?.voice;
  const hasRail = railActions.length > 0 || hasVoice;

  return (
    <WorkspaceLayout
      area="finance"
      profile={view.profile}
      title={view.title}
      busy={controlsDisabled}
      paused={!!view.paused}
      refresh={{
        label: "তথ্য আনুন · Refresh financial services",
        run: () => void workspace.refresh(),
      }}
    >
      {view.disclosure && (
        <div
          role="note"
          className="flex items-start gap-3 rounded-[14px] border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm font-medium text-[#92400E]"
        >
          <WebIcon name="alert" className="mt-0.5 h-5 w-5 shrink-0" />
          <span className="min-w-0 break-words">{view.disclosure}</span>
        </div>
      )}

      {view.paused && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-[14px] border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm font-semibold text-[#92400E]"
        >
          <WebIcon name="alert" className="h-5 w-5 shrink-0" />
          <span>{SYNC_PAUSED}</span>
        </div>
      )}

      {/* Role-Specific Financial KPI Strip (Matching Pre-Nov 29 Bank / Insurer / Farmer Dashboards) */}
      {view.profile && !view.form && !view.evidence && (
        <section
          aria-label="Financial summary"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {walletBalanceMatch ? (
            <KpiCard
              label="ওয়ালেট ব্যালেন্স · Ledger Balance"
              value={walletBalanceMatch[0]}
              icon="wallet"
              tone="brand"
            />
          ) : (
            <KpiCard
              label={
                roleMeta.key === "bank"
                  ? "ব্যাংক রেকর্ড · Loaded Items"
                  : roleMeta.key === "insurer"
                    ? "বীমা রেকর্ড · Loaded Items"
                    : roleMeta.key === "vet"
                      ? "রেফার্ড দাবি · Referred Claims"
                      : "মোট রেকর্ড · Total Records"
              }
              value={view.cards.length}
              icon="landmark"
              tone="brand"
            />
          )}
          <KpiCard
            label={
              roleMeta.key === "bank"
                ? "আন্ডাররাইটিং বাকি · Pending Review"
                : roleMeta.key === "insurer"
                  ? "সিদ্ধান্ত বাকি · Pending Review"
                  : roleMeta.key === "vet"
                    ? "মতামত বাকি · Awaiting Opinion"
                    : "চলমান আবেদন · Pending Items"
            }
            value={pendingCount}
            icon="clock"
            tone={pendingCount > 0 ? "warning" : "neutral"}
          />
          <KpiCard
            label={
              roleMeta.key === "insurer"
                ? "সক্রিয় ও নিষ্পত্তি · Active / Settled"
                : "অনুমোদিত ও সক্রিয় · Active / Approved"
            }
            value={activeCount}
            icon="shield-check"
            tone="success"
          />
          <KpiCard
            label={
              pendingPaymentsCount > 0
                ? "অপেক্ষমাণ পেমেন্ট · Pending Payments"
                : "মোট প্রদর্শিত · Visible Records"
            }
            value={pendingPaymentsCount > 0 ? pendingPaymentsCount : view.cards.length}
            icon={pendingPaymentsCount > 0 ? "alert" : "file-check"}
            tone={pendingPaymentsCount > 0 ? "warning" : "info"}
          />
        </section>
      )}

      {/* Horizontal Queue & Mode Filter Bar */}
      {view.profile && queueTabs.length > 0 && (
        <WorkspaceTabs
          label="Financial queues"
          busy={controlsDisabled}
          items={queueTabs.map((action) => ({
            key: action.label,
            label: action.label,
            icon: classifyActionPresentation(action).icon,
            active: view.title
              .toLowerCase()
              .includes(action.label.split(" · ").at(-1)!.toLowerCase()),
            onSelect: action.run,
          }))}
        />
      )}

      <div
        className={
          hasRail
            ? "grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start"
            : "space-y-5"
        }
      >
        <div className={hasRail ? "lg:col-span-8 min-w-0 space-y-5" : "min-w-0 space-y-5"}>
          <div
            role="status"
            className="flex items-center gap-2.5 rounded-[14px] border border-[#E2E8F0] bg-white px-4 py-3 text-sm font-medium text-[#1F2937] shadow-2xs"
          >
            <WebIcon
              name={view.busy ? "clock" : "landmark"}
              className="h-4 w-4 shrink-0 text-[#15803D]"
            />
            <span className="min-w-0 break-words">
              {view.busy ? "অপেক্ষা করুন · Please wait…" : view.notice}
            </span>
          </div>

          {view.evidence && (
            <section className="space-y-3 rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-2xs">
              <h2
                ref={preview}
                tabIndex={-1}
                className="text-lg font-bold text-[#1F2937]"
              >
                {view.evidence.title}
              </h2>
              <Image
                unoptimized
                alt="Private claim evidence"
                src={view.evidence.image}
                width={768}
                height={768}
                className="h-auto max-h-[65vh] w-full rounded-[12px] border border-[#E2E8F0] object-contain"
              />
              <Button
                variant="outline"
                icon="close"
                className="min-h-11"
                type="button"
                onClick={() => workspace.dismiss()}
              >
                Close evidence
              </Button>
            </section>
          )}

          {view.form && (
            <WorkbenchForm
              key={view.form.id}
              form={view.form}
              profile={view.profile}
              busy={view.busy || !!view.paused}
              submitting={view.busy}
              submitLabel="সংরক্ষণ · Submit"
              accent="amber"
              onSubmit={(values, formId) => void workspace.submit(values, formId)}
              onDismiss={() => workspace.dismiss()}
            />
          )}

          {view.profile && !view.busy && !view.cards.length && !view.form && (
            <EmptyWorkspaceState
              title="কোনো রেকর্ড নেই · No records to show."
              description="পাশের প্যানেল থেকে নতুন আবেদন, কোট, পলিসি বা দাবি দেখুন।"
            />
          )}

          <WorkspaceRecords cards={view.cards} busy={controlsDisabled} />
        </div>

        {hasRail && (
          <div className="lg:col-span-4 min-w-0 space-y-4 lg:sticky lg:top-20">
            {railActions.length > 0 && (
              <WorkspaceActions
                actions={railActions}
                busy={controlsDisabled}
                layout="rail"
                heading={
                  roleMeta.key === "bank"
                    ? "ব্যাংক কার্যক্রম · Underwriting Actions"
                    : roleMeta.key === "insurer"
                      ? "বীমা কার্যক্রম · Claims & Policy Actions"
                      : roleMeta.key === "vet"
                        ? "ক্লিনিক্যাল রিভিউ · Vet Claim Tools"
                        : "আর্থিক কার্যক্রম · Financial Actions"
                }
              />
            )}
            {hasVoice && <BanglaVoice view={view} operations />}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
