"use client";
import { BanglaVoice } from "./bangla-voice";
import Image from "next/image";
import Link from "next/link";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  CareWorkspace,
  WORKSPACE_SYNC_MS,
  SYNC_PAUSED,
  careDisplayGroups,
  careSections,
  careInitialView,
  CareFailure,
  type CareAction,
  type CareSection,
  type CareTransport,
  type CareView,
} from "@palito/shared/care";
import { AdminWorkspace } from "@palito/shared/admin-workspace";
import { classifyActionPresentation } from "@palito/shared/workspace-presentation";
import { csrf } from "@/lib/csrf";
import {
  Button,
  EmptyWorkspaceState,
  KpiCard,
  WebIcon,
  type IconName,
} from "@/components/ui";
import { WorkbenchForm } from "@/components/workbench-form";
import {
  WorkspaceActions,
  WorkspaceLayout,
  WorkspaceOverview,
  WorkspaceRecords,
  WorkspaceTabs,
} from "./workspace-layout";

const ConsultationVideo = lazy(() => import("./consultation-video"));

const sectionIcons: Record<CareSection, IconName> = {
  home: "layout-dashboard",
  animals: "paw",
  visits: "calendar",
  prescriptions: "file-check",
};

const adminTabPattern =
  /(Overview|Support inbox|Users & access|Content|Pharmacy & orders|Audit log|Reports)/i;

const inboxTabPattern =
  /(All messages|Unread only|Help & support|Notification preferences|Back to inbox)/i;

const transport: CareTransport = async <T,>(path: string, request = {}) => {
  const r = request as Parameters<CareTransport>[1];
  const headers: Record<string, string> = {};
  if (r?.method && r.method !== "GET") {
    headers["X-CSRF-Token"] = await csrf();
    if (r.key) headers["Idempotency-Key"] = r.key;
    if (r.version !== undefined) headers["If-Match"] = String(r.version);
  }
  if (r?.body !== undefined) headers["Content-Type"] = "application/json";
  if (r?.contentType) headers["Content-Type"] = r.contentType;
  const response = await fetch(`/api/v1${path}`, {
    method: r?.method ?? "GET",
    signal: r?.signal,
    headers,
    credentials: "same-origin",
    cache: "no-store",
    body:
      r?.raw ?? (r?.body === undefined ? undefined : JSON.stringify(r.body)),
  });
  if (!response.ok) throw new CareFailure(response.status);
  return (
    r?.binary ? await response.arrayBuffer() : await response.json()
  ) as T;
};

export function CareDashboard({
  operations = false,
  inboxOnly = false,
}: {
  operations?: boolean;
  inboxOnly?: boolean;
}) {
  const [view, setView] = useState<CareView>(() => careInitialView(inboxOnly));
  const [workspace] = useState(
    () =>
      new (operations ? AdminWorkspace : CareWorkspace)(
        transport,
        () => crypto.randomUUID(),
        (v) => setView(v),
        inboxOnly,
      ),
  );
  useEffect(() => {
    const load = () => {
      if (document.visibilityState === "visible" && !workspace.view.videoCall)
        void workspace.act(() => workspace.home());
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
    const onVisibility = () => {
      if (document.visibilityState === "hidden") clear();
      else load();
    };
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", clear);
    window.addEventListener("pageshow", load);
    window.addEventListener("focus", refresh);
    window.addEventListener("offline", offline);
    window.addEventListener("online", reconnect);
    const interval = window.setInterval(refresh, WORKSPACE_SYNC_MS);
    load();
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", clear);
      window.removeEventListener("pageshow", load);
      window.removeEventListener("focus", refresh);
      window.removeEventListener("offline", offline);
      window.removeEventListener("online", reconnect);
      window.clearInterval(interval);
      clear();
    };
  }, [workspace]);
  const leaveVideo = useCallback(
    (notice?: string) => workspace.leaveVideo(notice),
    [workspace],
  );
  const secretHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!view.privateCode) return;
    secretHeading.current?.focus();
    const timer = window.setTimeout(() => workspace.hidePrivateCode(), 120_000);
    return () => window.clearTimeout(timer);
  }, [view.privateCode, workspace]);
  useEffect(
    () => (view.videoCall ? workspace.watchVideoAccess(view.videoCall) : undefined),
    [view.videoCall, workspace],
  );

  const { urgentActions, otherActions, urgentCards, otherCards } =
    careDisplayGroups(view);
  const controlsDisabled = view.busy || !!view.paused || !!view.form;
  const isVet = !!view.profile?.memberships.some((m) => m.role === "VET");

  // Promote Admin console tabs and Inbox filter tabs into horizontal WorkspaceTabs
  const promotedTabActions: CareAction[] = [];
  const railActions: CareAction[] = [];
  for (const action of otherActions) {
    if (operations && adminTabPattern.test(action.label)) {
      promotedTabActions.push(action);
    } else if (inboxOnly && inboxTabPattern.test(action.label)) {
      promotedTabActions.push(action);
    } else {
      railActions.push(action);
    }
  }

  // Extract System Health KPI tiles on Admin Overview
  const healthCard = operations
    ? view.cards.find((card) => card.id === "health")
    : undefined;
  const adminKpis = healthCard
    ? healthCard.lines
        .map((line) => {
          const match = /^([A-Za-z_ ]+):\s*(\d+)$/.exec(line.trim());
          return match ? { label: match[1]!.trim(), value: Number(match[2]) } : null;
        })
        .filter((item): item is { label: string; value: number } => item !== null)
        .slice(0, 4)
    : [];

  // Pre-Nov 29 desktop illustrated launch cards (uses non-colliding accessible names
  // so Playwright strict-mode button selectors on rail actions remain unique)
  const farmerShowcase =
    !operations && !inboxOnly && !isVet && view.section === "home" && !view.form
      ? [
          {
            key: "vet",
            image: "/images/vet-consultation.png",
            title: "ভেট পরামর্শ · Tele-Vet",
            subtitle: "Verified clinics & slots",
            action: railActions.find((a) => /Find a vet/i.test(a.label)),
          },
          {
            key: "pharmacy",
            image: "/images/medication.png",
            title: "ওষুধ ও টিকা · Medicine",
            subtitle: "Pharmacy & vaccines",
            action:
              railActions.find((a) => /Pharmacy/i.test(a.label)) ??
              railActions.find((a) => /Vaccine schedule/i.test(a.label)),
          },
          {
            key: "alerts",
            image: "/images/disease-awareness.png",
            title: "স্বাস্থ্য নজরদারি · Biosecurity",
            subtitle: "Area alerts & sensors",
            action:
              railActions.find((a) => /Disease alerts/i.test(a.label)) ??
              railActions.find((a) => /Sensor alerts/i.test(a.label)),
          },
          {
            key: "guides",
            image: "/images/article-farm.jpg",
            title: "খামার নির্দেশিকা · Guides",
            subtitle: "Bilingual care handbook",
            action: railActions.find((a) => /Published content/i.test(a.label)),
          },
        ].filter((item): item is typeof item & { action: CareAction } => !!item.action)
      : [];

  const vetShowcase =
    !operations && !inboxOnly && isVet && view.section === "home" && !view.form
      ? [
          {
            key: "slots",
            image: "/images/vet-consultation.png",
            title: "চেম্বার সময়সূচি · Clinic Slots",
            subtitle: "Open 30-min visit slots",
            action: railActions.find((a) => /My availability/i.test(a.label)),
          },
          {
            key: "profile",
            image: "/images/vet-avatar-1.png",
            title: "চিকিৎসক পরিচয় · Practice Info",
            subtitle: "District & species scope",
            action: railActions.find((a) => /Professional profile/i.test(a.label)),
          },
          {
            key: "guides",
            image: "/images/article-cattle.jpg",
            title: "তথ্য ও গাইড · Clinical Guides",
            subtitle: "Published reference hub",
            action: railActions.find((a) => /Published content/i.test(a.label)),
          },
        ].filter((item): item is typeof item & { action: CareAction } => !!item.action)
      : [];

  const hasVoice =
    !view.paused && !view.privateCode && !!view.profile?.features?.voice;
  const hasRail = railActions.length > 0 || hasVoice;

  if (view.videoCall) {
    return (
      <Suspense
        fallback={
          <div className="p-6">
            <Button variant="outline" onClick={() => leaveVideo()}>
              Cancel video connection
            </Button>
          </div>
        }
      >
        <ConsultationVideo call={view.videoCall} leave={leaveVideo} />
      </Suspense>
    );
  }

  return (
    <WorkspaceLayout
      area={operations ? "operations" : inboxOnly ? "inbox" : "care"}
      profile={view.profile}
      title={view.title}
      busy={controlsDisabled}
      paused={!!view.paused}
      priorityActions={urgentActions}
      refresh={{
        label: operations
          ? "তথ্য আনুন · Refresh administration"
          : inboxOnly
            ? "তথ্য আনুন · Refresh inbox"
            : "তথ্য আনুন · Load / refresh care",
        run: () => void workspace.refresh(),
      }}
    >
      {view.paused && (
        <div
          role="alert"
          className="flex items-center gap-3 rounded-[14px] border border-[#FDE68A] bg-[#FFFBEB] p-4 text-sm font-semibold text-[#92400E]"
        >
          <WebIcon name="alert" className="h-5 w-5 shrink-0" />
          <span>{SYNC_PAUSED}</span>
        </div>
      )}

      {/* Top KPI Row (Farmer & Vet Overview) */}
      {view.section === "home" && !operations && !view.form && view.overview && (
        <WorkspaceOverview metrics={view.overview} />
      )}

      {/* Admin System Health KPI Strip */}
      {operations && adminKpis.length > 0 && !view.form && (
        <section
          aria-label="System health metrics"
          className="grid grid-cols-2 lg:grid-cols-4 gap-3"
        >
          {adminKpis.map((item) => (
            <KpiCard
              key={item.label}
              label={item.label}
              value={item.value}
              icon="activity"
              tone={/dead|fail/i.test(item.label) && item.value > 0 ? "danger" : "brand"}
            />
          ))}
        </section>
      )}

      {/* Care Section Bar (Farmer & Vet) */}
      {view.profile && !operations && !inboxOnly && (
        <WorkspaceTabs
          label="Care dashboard sections"
          busy={controlsDisabled}
          items={careSections.map((section) => ({
            key: section.id,
            label: section.label,
            icon: sectionIcons[section.id],
            active: view.section === section.id,
            onSelect: () => void workspace.act(() => workspace.home(section.id)),
          }))}
        />
      )}

      {/* Admin Operations & Inbox Horizontal Console Tabs */}
      {view.profile && promotedTabActions.length > 0 && (
        <WorkspaceTabs
          label={operations ? "Administration sections" : "Inbox filters"}
          busy={controlsDisabled}
          items={promotedTabActions.map((action) => ({
            key: action.label,
            label: action.label,
            icon: classifyActionPresentation(action).icon,
            active: view.title.includes(action.label),
            onSelect: action.run,
          }))}
        />
      )}

      {/* Pre-Nov 29 Desktop Illustrated Quick-Launch Strip (Farmer Home) */}
      {farmerShowcase.length > 0 && (
        <section
          aria-label="Featured farm services"
          className="hidden lg:grid lg:grid-cols-4 gap-3.5"
        >
          {farmerShowcase.map((card) => (
            <button
              key={card.key}
              type="button"
              disabled={controlsDisabled}
              onClick={card.action.run}
              className="group flex items-center gap-3 rounded-[16px] border border-[#E2E8F0] bg-white p-3.5 text-left shadow-2xs transition-all hover:border-[#15803D] hover:bg-[#EBF4EE]/35 cursor-pointer disabled:opacity-50"
            >
              <Image
                unoptimized
                src={card.image}
                alt=""
                width={56}
                height={56}
                className="h-14 w-14 shrink-0 rounded-[12px] border border-[#D8E9DE] object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#1F2937] group-hover:text-[#0F602D] truncate">
                  {card.title}
                </div>
                <div className="text-xs text-[#64748B] truncate mt-0.5">
                  {card.subtitle}
                </div>
              </div>
              <WebIcon
                name="chevron-right"
                className="h-4 w-4 shrink-0 text-[#94A3B8] group-hover:text-[#15803D]"
              />
            </button>
          ))}
        </section>
      )}

      {/* Pre-Nov 29 Desktop Clinical Command Strip (Veterinarian Home) */}
      {vetShowcase.length > 0 && (
        <section
          aria-label="Clinical shortcuts"
          className="hidden lg:grid lg:grid-cols-4 gap-3.5"
        >
          {vetShowcase.map((card) => (
            <button
              key={card.key}
              type="button"
              disabled={controlsDisabled}
              onClick={card.action.run}
              className="group flex items-center gap-3 rounded-[16px] border border-[#E2E8F0] bg-white p-3.5 text-left shadow-2xs transition-all hover:border-[#15803D] hover:bg-[#EBF4EE]/35 cursor-pointer disabled:opacity-50"
            >
              <Image
                unoptimized
                src={card.image}
                alt=""
                width={56}
                height={56}
                className="h-14 w-14 shrink-0 rounded-[12px] border border-[#D8E9DE] object-cover"
              />
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#1F2937] group-hover:text-[#0F602D] truncate">
                  {card.title}
                </div>
                <div className="text-xs text-[#64748B] truncate mt-0.5">
                  {card.subtitle}
                </div>
              </div>
            </button>
          ))}
          {view.profile?.features?.financeSandbox && (
            <Link
              href="/finance"
              prefetch={false}
              className="group flex items-center gap-3 rounded-[16px] border border-[#D8E9DE] bg-[#EBF4EE]/55 p-3.5 text-left shadow-2xs transition-all hover:border-[#15803D]"
            >
              <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-[12px] bg-white border border-[#D8E9DE] text-[#15803D]">
                <WebIcon name="shield-check" className="h-6 w-6" />
              </span>
              <div className="min-w-0 flex-1">
                <div className="text-sm font-bold text-[#0A401E] truncate">
                  বীমা দাবি রিভিউ · Claim Reviews
                </div>
                <div className="text-xs text-[#0F602D] truncate mt-0.5">
                  Open referred claims
                </div>
              </div>
              <WebIcon name="chevron-right" className="h-4 w-4 shrink-0 text-[#15803D]" />
            </Link>
          )}
        </section>
      )}

      {/* 12-Column Asymmetric Hallmark Workbench (8-Col Records/Forms + 4-Col Quick Actions & Voice Rail) */}
      <div
        className={
          hasRail
            ? "grid grid-cols-1 lg:grid-cols-12 gap-5 lg:gap-6 items-start"
            : "space-y-5"
        }
      >
        <div className={hasRail ? "lg:col-span-8 min-w-0 space-y-5" : "min-w-0 space-y-5"}>
          {urgentCards.length > 0 && (
            <WorkspaceRecords cards={urgentCards} busy={controlsDisabled} />
          )}

          {operations && view.privateCode && (
            <section className="space-y-3 rounded-[16px] border border-[#D8E9DE] bg-[#EBF4EE]/60 p-5 shadow-2xs">
              <div className="flex items-center gap-2.5">
                <WebIcon name="shield-check" className="h-5 w-5 text-[#15803D]" />
                <h2
                  className="text-lg font-bold text-[#0A401E]"
                  ref={secretHeading}
                  tabIndex={-1}
                >
                  {view.privateCode.label}
                </h2>
              </div>
              <p className="text-sm text-[#475569]">
                This code is shown once and will be hidden in two minutes. Expires{" "}
                {view.privateCode.expiresAt}.
              </p>
              <label
                className="block text-sm font-semibold text-[#1F2937]"
                htmlFor="operations-one-time-code"
              >
                One-time code
              </label>
              <textarea
                id="operations-one-time-code"
                className="block w-full rounded-[10px] border border-[#CBD5E1] bg-white p-3 font-mono text-sm text-[#0A401E]"
                autoComplete="off"
                spellCheck={false}
                readOnly
                value={view.privateCode.value}
                rows={3}
              />
              <Button
                type="button"
                variant="outline"
                icon="close"
                className="min-h-11"
                onClick={() => workspace.hidePrivateCode()}
              >
                Hide code
              </Button>
            </section>
          )}

          {(view.busy || view.notice) && (
            <div
              role="status"
              className="flex items-center gap-2.5 rounded-[14px] border border-[#D8E9DE] bg-white px-4 py-3 text-sm font-medium text-[#1F2937] shadow-2xs"
            >
              <WebIcon
                name={view.busy ? "clock" : "check"}
                className="h-4 w-4 shrink-0 text-[#15803D]"
              />
              <span className="min-w-0 break-words">
                {view.busy ? "অপেক্ষা করুন · Please wait…" : view.notice}
              </span>
            </div>
          )}

          {view.form && (
            <WorkbenchForm
              key={view.form.id}
              form={view.form}
              profile={view.profile}
              busy={view.busy || !!view.paused}
              submitting={view.busy}
              submitLabel="সংরক্ষণ · Save"
              onSubmit={(values, formId) => void workspace.submit(values, formId)}
              onDismiss={() => workspace.dismiss()}
            />
          )}

          {view.uploadAnimalId && !view.form && (
            <div className="grid gap-3 sm:grid-cols-2">
              {(view.uploadOwner ? [false, true] : [true]).map((evidence) => (
                <label
                  key={String(evidence)}
                  className="flex min-h-11 flex-col gap-2 rounded-[16px] border border-dashed border-[#15803D]/40 bg-white p-4 text-sm font-semibold text-[#1F2937] shadow-2xs cursor-pointer hover:bg-[#EBF4EE]/40"
                >
                  <span className="flex items-center gap-2 text-[#0F602D]">
                    <WebIcon name="plus" className="h-4 w-4 shrink-0" />
                    {!evidence
                      ? "পশুর ছবি · Upload animal photo"
                      : "Upload clinical evidence"}{" "}
                    (PNG / JPEG, up to 1 MiB)
                  </span>
                  <input
                    className="block max-w-full text-xs text-[#475569] file:mr-3 file:rounded-lg file:border-0 file:bg-[#EBF4EE] file:px-3 file:py-2 file:text-xs file:font-semibold file:text-[#0F602D]"
                    type="file"
                    accept="image/png,image/jpeg"
                    disabled={view.busy || !!view.paused}
                    onChange={(e) => {
                      const file = e.target.files?.[0],
                        animalId = view.uploadAnimalId;
                      e.target.value = "";
                      if (file && animalId)
                        void workspace.act(async () =>
                          workspace.upload(
                            animalId,
                            await file.arrayBuffer(),
                            file.type,
                            evidence,
                          ),
                        );
                    }}
                  />
                </label>
              ))}
            </div>
          )}

          {view.image && (
            <section className="space-y-3 rounded-[16px] border border-[#E2E8F0] bg-white p-5 shadow-2xs">
              <Image
                unoptimized
                src={view.image}
                alt="Authorized private animal image"
                width={600}
                height={600}
                className="max-h-96 w-auto rounded-[12px] border border-[#E2E8F0] object-contain"
              />
              <Button
                type="button"
                variant="outline"
                icon="close"
                className="min-h-11"
                onClick={() => workspace.dismiss()}
              >
                Close image
              </Button>
            </section>
          )}

          {view.section &&
            !view.busy &&
            !view.notice &&
            !view.cards.length &&
            !view.form && (
              <EmptyWorkspaceState
                title="এই তালিকা খালি · No records to show."
                description="নতুন তথ্য যোগ করতে পাশের প্যানেল থেকে অ্যাকশন বেছে নিন বা অন্য বিভাগ দেখুন।"
              />
            )}

          <WorkspaceRecords cards={otherCards} busy={controlsDisabled} />
        </div>

        {/* Right 4-Column Sticky Quick Actions & Voice Rail */}
        {hasRail && (
          <div className="lg:col-span-4 min-w-0 space-y-4 lg:sticky lg:top-20">
            {railActions.length > 0 && (
              <WorkspaceActions
                actions={railActions}
                busy={controlsDisabled}
                layout="rail"
                heading={
                  operations
                    ? "প্রশাসন টুলস · Admin Actions"
                    : inboxOnly
                      ? "ইনবক্স ও সহায়তা · Inbox Controls"
                      : isVet
                        ? "চিকিৎসক কার্যক্রম · Clinical Tools"
                        : "দ্রুত সেবা ও কাজ · Quick Actions"
                }
              />
            )}
            {hasVoice && (
              <BanglaVoice
                workspace={workspace}
                view={view}
                operations={operations || inboxOnly}
              />
            )}
          </div>
        )}
      </div>
    </WorkspaceLayout>
  );
}
