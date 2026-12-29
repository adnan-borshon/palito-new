'use client';

import { useEffect, useRef, useState } from 'react';
import {
  getProfileLabels,
  initialProfileView,
  ProfileEditor,
  type Profile,
} from '@palito/shared/profile';
import { localizeText, normalizeLocale, t } from '@palito/shared/i18n';
import { api, csrf } from '@/lib/firebase';
import { Button, WebIcon } from '@/components/ui';

export function ProfileSettings({
  profile,
  update,
  busy,
}: {
  profile: Profile;
  update: (value: Profile | null) => void;
  busy: boolean;
}) {
  const [view, setView] = useState(initialProfileView);
  const [editor] = useState(
    () =>
      new ProfileEditor(
        profile,
        async (path, init) => {
          if (init.method === 'PATCH') {
            const token = await csrf();
            return api(path, {
              ...init,
              headers: { ...init.headers, 'X-CSRF-Token': token },
            });
          }
          return api(path, init);
        },
        () => crypto.randomUUID(),
        update,
        setView,
      ),
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const edit = useRef<HTMLButtonElement>(null);
  const wasEditing = useRef(false);
  const editing = !!view.draft;
  const locale = normalizeLocale(profile.locale);
  const labels = getProfileLabels(locale);

  useEffect(() => {
    if (editing) heading.current?.focus();
    else if (wasEditing.current) edit.current?.focus();
    wasEditing.current = editing;
  }, [editing]);

  useEffect(() => {
    if (busy) return;
    const stop = editor.watch(
      () => document.visibilityState === 'visible' && navigator.onLine,
    );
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
  return (
    <section className="space-y-4">
      {view.paused && (
        <p
          role="alert"
          className="rounded-[12px] border border-[#FDE68A] bg-[#FFFBEB] px-4 py-3 text-sm font-medium text-[#92400E]"
        >
          {labels.paused}
        </p>
      )}
      {view.notice && (
        <p
          role="status"
          className="rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/60 px-4 py-3 text-sm font-medium text-[#0F602D]"
        >
          {localizeText(view.notice, locale)}
        </p>
      )}
      {view.draft ? (
        <form
          className="space-y-4 rounded-[16px] border border-[#D8E9DE] bg-[#F8FAFC]/60 p-4 sm:p-5"
          onSubmit={(e) => {
            e.preventDefault();
            void editor.save();
          }}
        >
          <div className="flex items-center gap-2.5">
            <WebIcon name="user" className="h-5 w-5 text-[#15803D]" />
            <h2
              className="text-lg font-bold text-[#0A401E]"
              tabIndex={-1}
              ref={heading}
            >
              {labels.edit}
            </h2>
          </div>

          {profile.capabilities.includes('profile:rename') ? (
            <label className="block space-y-1.5 text-sm font-semibold text-[#1F2937]">
              <span>{labels.name}</span>
              <input
                className="block min-h-11 w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#1F2937] focus:border-[#15803D]"
                required
                autoComplete="name"
                disabled={disabled}
                maxLength={120}
                value={view.draft.displayName}
                onChange={(e) => editor.change({ displayName: e.target.value })}
              />
            </label>
          ) : (
            <p className="rounded-[10px] border border-[#E2E8F0] bg-white px-3.5 py-2.5 text-sm text-[#475569]">
              {labels.managed}
            </p>
          )}

          <label className="block space-y-1.5 text-sm font-semibold text-[#1F2937]">
            <span>{labels.language}</span>
            <select
              className="block min-h-11 w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#1F2937] focus:border-[#15803D]"
              value={view.draft.locale}
              disabled={disabled}
              onChange={(e) =>
                editor.change({ locale: e.target.value === 'en' ? 'en' : 'bn' })
              }
            >
              <option value="bn">বাংলা</option>
              <option value="en">English</option>
            </select>
          </label>

          {view.conflict && (
            <p
              role="alert"
              className="rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-4 py-3 text-sm font-medium text-[#BE123C]"
            >
              {labels.conflict}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            {view.conflict ? (
              <Button
                type="button"
                variant="outline"
                icon="refresh"
                className="min-h-11"
                disabled={busy || view.paused}
                onClick={() => void editor.reload()}
              >
                {labels.reset}
              </Button>
            ) : (
              <Button
                type="submit"
                variant="primary"
                icon="check"
                className="min-h-11"
                disabled={disabled}
              >
                {view.saving ? labels.saving : labels.save}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              disabled={busy || view.saving}
              onClick={() => editor.cancel()}
            >
              {labels.cancel}
            </Button>
          </div>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-base font-bold text-[#1F2937]">
              {t(locale, 'প্রোফাইল ও ভাষা সেটিংস', 'Profile & Language Settings')}
            </h2>
            <p className="text-sm text-[#64748B]">
              {t(
                locale,
                'আপনার প্রদর্শিত নাম এবং ইন্টারফেসের ভাষা (বাংলা বা ইংরেজি) পরিবর্তন করুন।',
                'Manage your display name and preferred interface language.',
              )}
            </p>
          </div>
          <Button
            type="button"
            variant="secondary"
            icon="user"
            className="min-h-11"
            ref={edit}
            disabled={busy || view.paused || view.saving}
            onClick={() => editor.edit()}
          >
            {labels.edit}
          </Button>
        </div>
      )}
    </section>
  );
}
