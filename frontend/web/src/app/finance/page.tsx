"use client";
import { BanglaVoice } from "@/features/bangla-voice";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  WORKSPACE_SYNC_MS,
  SYNC_PAUSED,
  CareFailure,
  type CareTransport,
} from "@palito/shared/care";
import {
  FinanceWorkspace,
  financeInitialView,
  type FinanceView,
} from "@palito/shared/finance-workspace";
import { csrf } from "@/lib/csrf";
import { Button, EmptyWorkspaceState, WebIcon } from "@/components/ui";
import { WorkbenchForm } from "@/components/workbench-form";
import {
  WorkspaceActions,
  WorkspaceLayout,
  WorkspaceRecords,
} from "@/features/workspace-layout";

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
  const hasVoice = !view.paused && !!view.profile?.features?.voice;
  const hasRail = view.actions.length > 0 || hasVoice;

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
            <WorkspaceActions
              actions={view.actions}
              busy={controlsDisabled}
              layout="rail"
              heading="আর্থিক কার্যক্রম · Financial Actions"
            />
            {hasVoice && <BanglaVoice view={view} operations />}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
