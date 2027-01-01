'use client';

import { useEffect, useRef, useState } from 'react';
import { inferVoiceFieldKind } from '@palito/shared/bangla-voice';
import {
  careMedicineFields,
  type CareField,
  type CareForm,
  type CareProfile,
} from '@palito/shared/care';
import { isMinorCurrencyField } from '@palito/shared/workspace-presentation';
import {
  bdtToMinorPoisha,
  formatLocaleBdt,
  formatLocaleNumber,
  localizeText,
  minorPoishaToBdt,
  normalizeLocale,
  t,
} from '@palito/shared/i18n';
import { Dictate } from '@/features/bangla-voice';
import { Button, ModalDialog, WebIcon } from '@/components/ui';

export function WorkbenchForm({
  form,
  profile,
  busy,
  submitting,
  paused = false,
  submitLabel,
  accent = 'emerald',
  modal = true,
  onSubmit,
  onDismiss,
}: {
  form: CareForm;
  profile: CareProfile | null;
  busy: boolean;
  submitting: boolean;
  paused?: boolean;
  submitLabel: string;
  accent?: 'emerald' | 'amber';
  modal?: boolean;
  onSubmit: (values: Record<string, string>, formId: number) => void;
  onDismiss: () => void;
}) {
  const locale = normalizeLocale(profile?.locale);

  // Store currency fields in BDT for intuitive entry, converting back to integer poisha on submit
  const currencyFieldKeys = new Set(
    form.fields
      .filter((field) => isMinorCurrencyField(field.key, field.label))
      .map((field) => field.key),
  );

  const [values, setValues] = useState<Record<string, string>>(() =>
    Object.fromEntries(
      form.fields.map((f) => [
        f.key,
        currencyFieldKeys.has(f.key) && f.value
          ? minorPoishaToBdt(f.value)
          : f.value,
      ]),
    ),
  );

  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (!modal) heading.current?.focus();
  }, [modal]);

  const [count, setCount] = useState(1);
  const medicineFields = form.medicines ? careMedicineFields(count) : [];
  const animalCheckFields = form.fields.filter(
    (field) =>
      field.type === 'check' &&
      field.key.startsWith('animal') &&
      field.key !== 'animalId',
  );
  const standardFields = form.fields.filter(
    (field) =>
      !(
        field.type === 'check' &&
        field.key.startsWith('animal') &&
        field.key !== 'animalId'
      ),
  );

  const borderClass =
    accent === 'amber' ? 'border-[#F2DCA8]' : 'border-[#CCE0DB]';
  const headerBg =
    accent === 'amber'
      ? 'bg-[#FEF9EE] border-[#F2DCA8]'
      : 'bg-[#EDF5F3]/70 border-[#CCE0DB]';
  const iconBg =
    accent === 'amber'
      ? 'bg-[#FEF3C7] text-[#9A5B13]'
      : 'bg-white text-[#1B5E52]';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const outgoing: Record<string, string> = {};
    for (const [key, val] of Object.entries(values)) {
      outgoing[key] = currencyFieldKeys.has(key)
        ? bdtToMinorPoisha(val)
        : val;
    }
    onSubmit(outgoing, form.id);
  };

  const renderField = (field: CareField) => {
    const isCurrency = currencyFieldKeys.has(field.key);
    const rawValue = values[field.key] ?? '';
    const minorPreview = isCurrency ? bdtToMinorPoisha(rawValue) : '';
    const formattedBdt =
      isCurrency && /^\d+$/.test(minorPreview)
        ? formatLocaleBdt(minorPreview, locale, { comma: true })
        : '';

    const rawLabel = localizeText(field.label, locale);
    const displayLabel = isCurrency
      ? rawLabel
          .replace(/\s*\(poisha;?\s*100\s*=\s*BDT\s*1\)/i, ' (BDT)')
          .replace(/\bin poisha\b/i, '(BDT)')
      : rawLabel;

    return (
      <div className="min-w-0 space-y-1.5" key={field.key}>
        {field.type === 'check' ? (
          <label
            htmlFor={`field-${field.key}`}
            className="flex min-h-11 items-center gap-3 rounded-[12px] border border-[#DDE3E1] bg-[#F6F7F6] px-3.5 py-2.5 text-sm font-semibold text-[#17211F] cursor-pointer"
          >
            <input
              disabled={busy}
              id={`field-${field.key}`}
              className="size-6 shrink-0 accent-[#1B5E52]"
              type="checkbox"
              required={!field.optional}
              checked={values[field.key] === 'true'}
              onChange={(e) =>
                setValues({ ...values, [field.key]: String(e.target.checked) })
              }
            />
            <span className="min-w-0 break-words leading-snug">
              {displayLabel}
            </span>
          </label>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label
                htmlFor={`field-${field.key}`}
                className="text-sm font-semibold text-[#17211F] break-words"
              >
                {displayLabel}
              </label>
              {!busy &&
                (profile?.memberships?.length ?? 0) === 0 &&
                profile?.features?.voice &&
                ['text', 'multiline', 'number'].includes(
                  field.type ?? 'text',
                ) && (
                  <Dictate
                    label={displayLabel}
                    numeric={field.type === 'number' || isCurrency}
                    fieldKind={inferVoiceFieldKind(field.key, {
                      label: field.label,
                      numeric: field.type === 'number',
                      isCurrency,
                    })}
                    locale={locale}
                    onValue={(value) =>
                      setValues((previous) => ({
                        ...previous,
                        [field.key]: value,
                      }))
                    }
                  />
                )}
            </div>
            {field.type === 'select' ? (
              <select
                disabled={busy}
                id={`field-${field.key}`}
                required={!field.optional}
                className="block min-h-11 w-full rounded-[10px] border border-[#C5CECB] bg-white px-3.5 py-2.5 text-sm text-[#17211F] focus:border-[#1B5E52]"
                value={values[field.key] ?? field.value}
                onChange={(e) =>
                  setValues({ ...values, [field.key]: e.target.value })
                }
              >
                {field.options?.map((o) => (
                  <option key={o.value} value={o.value}>
                    {localizeText(o.label, locale)}
                  </option>
                ))}
              </select>
            ) : field.type === 'multiline' ? (
              <textarea
                disabled={busy}
                id={`field-${field.key}`}
                className="block w-full rounded-[10px] border border-[#C5CECB] bg-white px-3.5 py-2.5 text-sm text-[#17211F] focus:border-[#1B5E52]"
                required={!field.optional}
                maxLength={field.maxLength ?? 4000}
                rows={4}
                value={rawValue}
                onChange={(e) =>
                  setValues({ ...values, [field.key]: e.target.value })
                }
              />
            ) : (
              <input
                disabled={busy}
                id={`field-${field.key}`}
                className="block min-h-11 w-full rounded-[10px] border border-[#C5CECB] bg-white px-3.5 py-2.5 text-sm text-[#17211F] focus:border-[#1B5E52]"
                required={!field.optional}
                placeholder={
                  isCurrency
                    ? t(locale, 'যেমন: ৫০০০০', 'e.g. 50000')
                    : undefined
                }
                type={
                  field.type === 'secret'
                    ? 'password'
                    : field.type === 'date' || field.type === 'time'
                      ? field.type
                      : 'text'
                }
                autoComplete={field.type === 'secret' ? 'off' : undefined}
                inputMode={field.type === 'number' ? 'decimal' : 'text'}
                maxLength={field.maxLength ?? 4000}
                value={rawValue}
                onChange={(e) =>
                  setValues({ ...values, [field.key]: e.target.value })
                }
              />
            )}
            {formattedBdt && (
              <p className="text-xs font-semibold text-[#13483F] tabular-nums">
                {t(
                  locale,
                  `মোট পরিমাণ: ${formattedBdt}`,
                  `Amount: ${formattedBdt}`,
                )}
              </p>
            )}
            {field.key === 'followUpAt' && (
              <p className="text-xs text-[#61706D]">
                {t(
                  locale,
                  'বাংলাদেশ তারিখ YYYY-MM-DD (সকাল ৯:০০) অথবা ISO UTC গ্রহণযোগ্য।',
                  'YYYY-MM-DD (09:00 Dhaka) or ISO UTC accepted.',
                )}
              </p>
            )}
          </>
        )}
      </div>
    );
  };

  const formBody = (
    <form className="space-y-4" onSubmit={handleSubmit}>
      {paused && (
        <div
          role="alert"
          className="flex items-center gap-2.5 rounded-[12px] border border-[#F2DCA8] bg-[#FEF9EE] px-3.5 py-2.5 text-sm font-semibold text-[#9A5B13]"
        >
          <WebIcon name="alert" className="h-4 w-4 shrink-0" />
          <span>
            {t(
              locale,
              'সংযোগ বিচ্ছিন্ন — পুনরায় সংযুক্ত হলে সম্পাদনা চালু হবে।',
              'Sync paused. Editing will resume when Palito reconnects.',
            )}
          </span>
        </div>
      )}
      <div className="grid grid-cols-1 gap-4">
        {standardFields.map(renderField)}
      </div>

      {animalCheckFields.length > 0 && (
        <fieldset className="space-y-2.5 rounded-[14px] border border-[#DDE3E1] bg-[#F6F7F6]/70 p-3.5">
          <legend className="px-1 text-xs font-bold text-[#465451]">
            {t(
              locale,
              `পশু নির্বাচন (${formatLocaleNumber(animalCheckFields.length, locale)})`,
              `Select animals (${animalCheckFields.length})`,
            )}
          </legend>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            {animalCheckFields.map(renderField)}
          </div>
        </fieldset>
      )}

      {form.medicines && medicineFields.length > 0 && (
        <div className="space-y-3">
          {Array.from({ length: count }, (_, idx) => {
            const group = medicineFields.slice(idx * 4, idx * 4 + 4);
            return (
              <fieldset
                key={idx}
                className="space-y-3 rounded-[14px] border border-[#CCE0DB] bg-[#F6F7F6]/60 p-4"
              >
                <legend className="px-1.5 text-xs font-bold text-[#13483F]">
                  {t(
                    locale,
                    `ওষুধ #${formatLocaleNumber(idx + 1, locale)}`,
                    `Medicine #${idx + 1}`,
                  )}
                </legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {group.map(renderField)}
                </div>
              </fieldset>
            );
          })}
        </div>
      )}

      {form.medicines && (
        <div className="flex flex-wrap gap-2.5 rounded-[12px] border border-[#DDE3E1] bg-[#F6F7F6] p-3">
          <Button
            type="button"
            variant="secondary"
            icon="plus"
            className="min-h-11"
            disabled={busy || count >= 20}
            onClick={() => setCount(count + 1)}
          >
            {t(locale, 'ওষুধ যোগ করুন', 'Add medicine')}
          </Button>
          {count > 1 && (
            <Button
              type="button"
              variant="outline"
              icon="trash"
              className="min-h-11"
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
              {t(locale, 'শেষ ওষুধ সরান', 'Remove last medicine')}
            </Button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-end gap-3 border-t border-[#DDE3E1] pt-4">
        <Button
          type="button"
          variant="outline"
          icon="close"
          className="min-h-11 px-4"
          disabled={submitting}
          onClick={onDismiss}
        >
          {t(locale, 'বন্ধ করুন', 'Close form')}
        </Button>
        <Button
          type="submit"
          variant="primary"
          icon="check"
          className="min-h-11 px-5"
          disabled={busy}
        >
          {localizeText(submitLabel, locale)}
        </Button>
      </div>
    </form>
  );

  if (modal) {
    return (
      <ModalDialog
        open
        onClose={() => {
          if (!submitting) onDismiss();
        }}
        title={localizeText(form.title, locale)}
        maxWidth="max-w-2xl"
      >
        {formBody}
      </ModalDialog>
    );
  }

  return (
    <div
      className={`scroll-mt-20 overflow-hidden rounded-[18px] border ${borderClass} bg-white shadow-xs`}
    >
      <div
        className={`flex items-center justify-between gap-3 border-b ${headerBg} px-5 py-4`}
      >
        <div className="flex min-w-0 items-center gap-3">
          <span
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-black/5 ${iconBg}`}
          >
            <WebIcon name="file-check" className="w-4 h-4" />
          </span>
          <h2
            ref={heading}
            tabIndex={-1}
            className="min-w-0 break-words text-lg sm:text-xl font-bold text-[#17211F]"
          >
            {localizeText(form.title, locale)}
          </h2>
        </div>
      </div>
      <div className="p-5 sm:p-6">{formBody}</div>
    </div>
  );
}
