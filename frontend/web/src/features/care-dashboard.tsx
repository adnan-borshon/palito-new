"use client";
import { BanglaVoice, Dictate } from "./bangla-voice";
import Image from "next/image";
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import {
  CareWorkspace,
  WORKSPACE_SYNC_MS,
  SYNC_PAUSED,
  careDisplayGroups,
  careSections,
  careInitialView,
  CareFailure,
  careMedicineFields,
  type CareTransport,
  type CareView,
  type CareForm,
} from "@palito/shared/care";
import { AdminWorkspace } from "@palito/shared/admin-workspace";
import { csrf } from "@/lib/csrf";
import { WorkspaceActions, WorkspaceLayout, WorkspaceOverview, WorkspaceRecords } from "./workspace-layout";
const ConsultationVideo = lazy(() => import("./consultation-video"));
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
function EntryForm({
  form,
  workspace,
  busy,
}: {
  form: CareForm;
  workspace: CareWorkspace;
  busy: boolean;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(form.fields.map((f) => [f.key, f.value])),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  const [count, setCount] = useState(1);
  const fields = [
    ...form.fields,
    ...(form.medicines ? careMedicineFields(count) : []),
  ];
  return (
    <form
      className="rounded-2xl border border-emerald-200 bg-white p-5 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void workspace.submit(values, form.id);
      }}
    >
      <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold">{form.title}</h2>
      {fields.map((field) => (
        <div className="block space-y-1" key={field.key}>
          <label className={field.type === "check" ? "inline-flex min-h-11 items-center align-middle" : undefined} htmlFor={`field-${field.key}`}>{field.label}</label>
          {!busy && workspace.view.profile?.features?.voice &&
            ["text", "multiline", "number"].includes(field.type ?? "text") && (
              <Dictate
                label={field.label}
                numeric={field.type === "number"}
                onValue={(value) =>
                  setValues((previous) => ({ ...previous, [field.key]: value }))
                }
              />
            )}
          {field.type === "check" ? (
            <input
              disabled={busy}
              id={`field-${field.key}`}
              className="ml-2 size-6 accent-emerald-800"
              type="checkbox"
              required={!field.optional}
              checked={values[field.key] === "true"}
              onChange={(e) =>
                setValues({ ...values, [field.key]: String(e.target.checked) })
              }
            />
          ) : field.type === "select" ? (
            <select
              disabled={busy}
              id={`field-${field.key}`}
              className="block rounded border p-3 w-full"
              value={values[field.key] ?? field.value}
              onChange={(e) =>
                setValues({ ...values, [field.key]: e.target.value })
              }
            >
              {field.options?.map((o) => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          ) : field.type === "multiline" ? (
            <textarea
              disabled={busy}
              id={`field-${field.key}`}
              className="block rounded border p-3 w-full"
              required={!field.optional}
              maxLength={field.maxLength ?? 4000}
              rows={4}
              value={values[field.key] ?? ""}
              onChange={(e) =>
                setValues({ ...values, [field.key]: e.target.value })
              }
            />
          ) : (
            <input
              disabled={busy}
              id={`field-${field.key}`}
              className="block rounded border p-3 w-full"
              required={!field.optional}
              type={field.type === "secret" ? "password" : field.type === "date" || field.type === "time" ? field.type : "text"}
              autoComplete={field.type === "secret" ? "off" : undefined}
              inputMode={field.type === "number" ? "decimal" : "text"}
              maxLength={field.maxLength ?? 4000}
              value={values[field.key] ?? ""}
              onChange={(e) =>
                setValues({ ...values, [field.key]: e.target.value })
              }
            />
          )}
        </div>
      ))}
      {form.medicines && (
        <div className="flex flex-wrap gap-4">
          <button
            type="button"
            disabled={busy || count >= 20}
            onClick={() => setCount(count + 1)}
          >
            Add medicine
          </button>
          {count > 1 && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setValues(
                  Object.fromEntries(
                    Object.entries(values).filter(
                      ([k]) => !k.startsWith(`medicine${count - 1}`),
                    ),
                  ),
                );
                setCount(count - 1);
              }}
            >
              Remove last medicine
            </button>
          )}
        </div>
      )}
      <div className="flex flex-wrap gap-4">
        <button
          className="rounded bg-emerald-800 text-white px-5 py-3"
          disabled={busy}
          type="submit"
        >
          সংরক্ষণ · Save
        </button>
        <button
          disabled={workspace.view.busy}
          type="button"
          onClick={() => workspace.dismiss()}
        >
          Close form
        </button>
      </div>
    </form>
  );
}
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
  const leaveVideo = useCallback((notice?: string) => workspace.leaveVideo(notice), [workspace]);
  const secretHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!view.privateCode) return;
    secretHeading.current?.focus();
    const timer = window.setTimeout(() => workspace.hidePrivateCode(), 120_000);
    return () => window.clearTimeout(timer);
  }, [view.privateCode, workspace]);
  useEffect(() => view.videoCall ? workspace.watchVideoAccess(view.videoCall) : undefined, [view.videoCall, workspace]);
  const { urgentActions, otherActions, urgentCards, otherCards } = careDisplayGroups(view);
  const controlsDisabled = view.busy || !!view.paused || !!view.form;
  if (view.videoCall) return (
    <Suspense fallback={<button className="m-4 rounded border p-3" onClick={() => leaveVideo()}>Cancel video connection</button>}>
      <ConsultationVideo call={view.videoCall} leave={leaveVideo} />
    </Suspense>
  );
  return (
    <WorkspaceLayout
      area={operations ? "operations" : inboxOnly ? "inbox" : "care"} profile={view.profile} title={view.title} busy={controlsDisabled}
      refresh={{
        label: operations ? "তথ্য আনুন · Refresh administration" :
            inboxOnly ? "তথ্য আনুন · Refresh inbox" : "তথ্য আনুন · Load / refresh care",
        run: () => void workspace.refresh(),
      }}
    >
        {view.paused && <p role="alert" className="rounded-xl bg-amber-100 p-4 text-amber-950">{SYNC_PAUSED}</p>}
        <WorkspaceActions actions={urgentActions} busy={controlsDisabled} />
        {view.profile && !operations && !inboxOnly && (
          <nav
            aria-label="Care dashboard sections"
            className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap"
          >
            {careSections.map((section) => (
              <button
                key={section.id}
                type="button"
                aria-pressed={view.section === section.id}
                disabled={controlsDisabled}
                className="min-w-0 rounded-lg border border-emerald-700 bg-white px-2 py-2 text-sm wrap-anywhere sm:px-4 sm:text-base aria-pressed:bg-emerald-800 aria-pressed:text-white"
                onClick={() =>
                  void workspace.act(() => workspace.home(section.id))
                }
              >
                {section.label}
              </button>
            ))}
          </nav>
        )}
        {urgentCards.length > 0 && <WorkspaceRecords cards={urgentCards} busy={controlsDisabled} />}
        {view.section === "home" && !operations && !view.form && view.overview && (
          <WorkspaceOverview metrics={view.overview} />
        )}
        {operations && view.privateCode && (
          <section className="space-y-3 rounded-xl border border-emerald-200 bg-white p-4">
            <h2 className="font-semibold" ref={secretHeading} tabIndex={-1}>{view.privateCode.label}</h2>
            <p>This code is shown once and will be hidden in two minutes. Expires {view.privateCode.expiresAt}.</p>
            <label className="block" htmlFor="operations-one-time-code">One-time code</label>
            <textarea id="operations-one-time-code" className="block w-full rounded border p-3"
              autoComplete="off" spellCheck={false} readOnly value={view.privateCode.value} rows={3} />
            <button type="button" className="rounded border px-4 py-3" onClick={() => workspace.hidePrivateCode()}>Hide code</button>
          </section>
        )}
        {!view.paused && !view.privateCode && view.profile?.features?.voice && (
          <BanglaVoice
            workspace={workspace}
            view={view}
            operations={operations || inboxOnly}
          />
        )}
        {(view.busy || view.notice) && (
          <p role="status" className="rounded-xl bg-white p-4">
            {view.busy ? "অপেক্ষা করুন · Please wait…" : view.notice}
          </p>
        )}
        {view.section && !view.busy && !view.notice && !view.cards.length && (
          <p className="rounded-xl bg-white p-4">
            এই তালিকা খালি · No records to show.
          </p>
        )}
        <WorkspaceActions actions={otherActions} busy={controlsDisabled} />
        {view.form && (
          <EntryForm
            key={view.form.id}
            form={view.form}
            workspace={workspace}
            busy={view.busy || !!view.paused}
          />
        )}
        {view.uploadAnimalId && !view.form && (view.uploadOwner ? [false, true] : [true]).map(evidence => (
          <label key={String(evidence)} className="block rounded-xl border p-4 bg-white">
            {!evidence
              ? "পশুর ছবি · Upload animal photo"
              : "Upload clinical evidence"}{" "}
            (PNG / JPEG, up to 1 MiB)
            <input
              className="block mt-2 max-w-full"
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
        {view.image && (
          <div>
            <Image
              unoptimized
              src={view.image}
              alt="Authorized private animal image"
              width={600}
              height={600}
              className="max-h-96 w-auto object-contain"
            />
            <button type="button" className="rounded border px-4 py-3" onClick={() => workspace.dismiss()}>Close image</button>
          </div>
        )}
        <WorkspaceRecords cards={otherCards} busy={controlsDisabled} />
    </WorkspaceLayout>
  );
}
