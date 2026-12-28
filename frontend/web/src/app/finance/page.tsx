"use client";
import { BanglaVoice, Dictate } from "@/features/bangla-voice";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  WORKSPACE_SYNC_MS,
  SYNC_PAUSED,
  CareFailure,
  type CareForm,
  type CareTransport,
} from "@palito/shared/care";
import {
  FinanceWorkspace,
  financeInitialView,
  type FinanceView,
} from "@palito/shared/finance-workspace";
import { csrf } from "@/lib/csrf";
import { WorkspaceActions, WorkspaceLayout, WorkspaceRecords } from "@/features/workspace-layout";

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

function EntryForm({
  form,
  workspace,
  busy,
}: {
  form: CareForm;
  workspace: FinanceWorkspace;
  busy: boolean;
}) {
  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(form.fields.map((f) => [f.key, f.value])),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <form
      className="rounded-2xl border border-amber-300 bg-white p-5 space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        void workspace.submit(values, form.id);
      }}
    >
      <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold">{form.title}</h2>
      {form.fields.map((field) => (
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
              id={`field-${field.key}`}
              className="block size-6 accent-emerald-800"
              type="checkbox"
              disabled={busy}
              required={!field.optional}
              checked={values[field.key] === "true"}
              onChange={(e) => setValues({ ...values, [field.key]: String(e.target.checked) })}
            />
          ) : field.type === "select" ? (
            <select
              id={`field-${field.key}`}
              required={!field.optional}
              disabled={busy}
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
              id={`field-${field.key}`}
              disabled={busy}
              className="block rounded border p-3 w-full"
              required={!field.optional}
              maxLength={4000}
              rows={4}
              value={values[field.key] ?? ""}
              onChange={(e) =>
                setValues({ ...values, [field.key]: e.target.value })
              }
            />
          ) : (
            <input
              id={`field-${field.key}`}
              className="block rounded border p-3 w-full"
              required={!field.optional}
              type={field.type === "date" || field.type === "time" ? field.type : "text"}
              disabled={busy}
              inputMode={field.type === "number" ? "numeric" : "text"}
              maxLength={4000}
              value={values[field.key] ?? ""}
              onChange={(e) =>
                setValues({ ...values, [field.key]: e.target.value })
              }
            />
          )}
        </div>
      ))}
      <div className="flex flex-wrap gap-4">
        <button
          className="rounded bg-emerald-800 text-white px-5 py-3"
          disabled={busy}
          type="submit"
        >
          সংরক্ষণ · Submit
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

  return (
    <WorkspaceLayout area="finance" profile={view.profile} title={view.title} busy={view.busy || !!view.paused || !!view.form || !!view.evidence}
      refresh={{
        label: "তথ্য আনুন · Refresh financial services",
        run: () => void workspace.refresh(),
      }}
    >
        {view.disclosure && <div
          role="note"
          className="rounded-xl border border-amber-400 bg-amber-100 p-4 text-sm font-medium text-amber-950"
        >
          {view.disclosure}
        </div>}
        {view.paused && <p role="alert" className="rounded-xl bg-amber-100 p-4 text-amber-950">{SYNC_PAUSED}</p>}
        {!view.paused && view.profile?.features?.voice && (
          <BanglaVoice view={view} operations />
        )}
        <p role="status" className="rounded-xl bg-white p-4">
          {view.busy ? "অপেক্ষা করুন · Please wait…" : view.notice}
        </p>
        {view.evidence && (
          <section className="rounded-2xl bg-white p-4 space-y-3">
            <h2 ref={preview} tabIndex={-1} className="font-semibold">{view.evidence.title}</h2>
            <Image unoptimized alt="Private claim evidence" src={view.evidence.image} width={768} height={768}
              className="h-auto max-h-[65vh] w-full object-contain" />
            <button className="rounded border px-4 py-3" type="button" onClick={() => workspace.dismiss()}>Close evidence</button>
          </section>
        )}
        <WorkspaceActions actions={view.actions} busy={view.busy || !!view.paused || !!view.form || !!view.evidence} />
        {view.form && (
          <EntryForm
            key={view.form.id}
            form={view.form}
            workspace={workspace}
            busy={view.busy || !!view.paused}
          />
        )}
        {view.profile && !view.busy && !view.cards.length && !view.form && (
          <p>কোনো রেকর্ড নেই · No records to show.</p>
        )}
        <WorkspaceRecords cards={view.cards} busy={view.busy || !!view.paused || !!view.form || !!view.evidence} />
    </WorkspaceLayout>
  );
}
