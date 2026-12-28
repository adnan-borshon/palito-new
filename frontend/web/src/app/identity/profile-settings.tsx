'use client';

import { useEffect, useRef, useState } from 'react';
import { initialProfileView, ProfileEditor, profileLabels as labels, type Profile } from '@palito/shared/profile';
import { api, csrf } from '@/lib/firebase';

export function ProfileSettings({ profile, update, busy }: {
  profile: Profile;
  update: (value: Profile | null) => void;
  busy: boolean;
}) {
  const [view, setView] = useState(initialProfileView);
  const [editor] = useState(() => new ProfileEditor(profile, async (path, init) => {
    if (init.method === 'PATCH') {
      const token = await csrf();
      return api(path, { ...init, headers: { ...init.headers, 'X-CSRF-Token': token } });
    }
    return api(path, init);
  }, () => crypto.randomUUID(), update, setView));
  const heading = useRef<HTMLHeadingElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const editing = !!view.draft;
  useEffect(() => {
    if (editing) heading.current?.focus();
    else if (wasEditing.current) edit.current?.focus();
    wasEditing.current = editing;
  }, [editing]);
  useEffect(() => {
    if (busy) return;
    const stop = editor.watch(() => document.visibilityState === "visible" && navigator.onLine);
    const pause = () => editor.disconnect();
    const refresh = () => {
      if (document.visibilityState === 'hidden' || !navigator.onLine) pause();
      else void editor.refresh();
    };
    if (!navigator.onLine) pause();
    document.addEventListener('visibilitychange', refresh);
    window.addEventListener('offline', pause);
    window.addEventListener('online', refresh);
    window.addEventListener('pageshow', refresh);
    window.addEventListener('focus', refresh);
    return () => {
      stop();
      document.removeEventListener('visibilitychange', refresh);
      window.removeEventListener('offline', pause);
      window.removeEventListener('online', refresh);
      window.removeEventListener('pageshow', refresh);
      window.removeEventListener('focus', refresh);
    };
  }, [editor, busy]);

  const disabled = busy || view.paused || view.saving || view.conflict;
  return <section className="space-y-3">
    {view.paused && <p role="alert">{labels.paused}</p>}
    {view.notice && <p role="status">{view.notice}</p>}
    {view.draft ? <form className="space-y-4 rounded-xl border border-emerald-200 bg-white p-4"
      onSubmit={e => { e.preventDefault(); void editor.save(); }}>
      <h2 className="text-xl font-bold" tabIndex={-1} ref={heading}>{labels.edit}</h2>
      {profile.capabilities.includes('profile:rename') ? <label className="block">{labels.name}
        <input className="block w-full" required autoComplete="name" disabled={disabled} maxLength={120}
          value={view.draft.displayName} onChange={e => editor.change({ displayName: e.target.value })} />
      </label> : <p>{labels.managed}</p>}
      <label className="block">{labels.language}
        <select className="block min-h-12 w-full rounded-lg border p-2" value={view.draft.locale} disabled={disabled}
          onChange={e => editor.change({ locale: e.target.value === 'en' ? 'en' : 'bn' })}>
          <option value="bn">বাংলা</option><option value="en">English</option>
        </select>
      </label>
      {view.conflict && <p role="alert">{labels.conflict}</p>}
      <div className="flex flex-wrap gap-3">
        {view.conflict
          ? <button type="button" disabled={busy || view.paused} onClick={() => void editor.reload()}>{labels.reset}</button>
          : <button type="submit" className="identity-primary" disabled={disabled}>{view.saving ? 'Saving…' : labels.save}</button>}
        <button type="button" disabled={busy || view.saving} onClick={() => editor.cancel()}>{labels.cancel}</button>
      </div>
    </form> : <button type="button" ref={edit} disabled={busy || view.paused || view.saving}
      onClick={() => editor.edit()}>{labels.edit}</button>}
  </section>;
}
