'use client';

import { useEffect, useRef, useState } from 'react';
import {
  careMedicineFields,
  type CareForm,
  type CareProfile,
} from '@palito/shared/care';
import { Dictate } from '@/features/bangla-voice';
import { Button, WebIcon } from '@/components/ui';

export function WorkbenchForm({
  form,
  profile,
  busy,
  submitting,
  submitLabel,
  accent = 'emerald',
  onSubmit,
  onDismiss,
}: {
  form: CareForm;
  profile: CareProfile | null;
  busy: boolean;
  submitting: boolean;
  submitLabel: string;
  accent?: 'emerald' | 'amber';
  onSubmit: (values: Record<string, string>, formId: number) => void;
  onDismiss: () => void;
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
  const borderClass =
    accent === 'amber' ? 'border-[#FDE68A]' : 'border-[#D8E9DE]';
  const headerBg =
    accent === 'amber' ? 'bg-[#FFFBEB] border-[#FDE68A]' : 'bg-[#EBF4EE]/70 border-[#D8E9DE]';
  const iconBg =
    accent === 'amber' ? 'bg-[#FEF3C7] text-[#92400E]' : 'bg-white text-[#15803D]';

  return (
    <form
      className={`overflow-hidden rounded-[18px] border ${borderClass} bg-white shadow-xs`}
      onSubmit={(e) => {
        e.preventDefault();
        onSubmit(values, form.id);
      }}
    >
      <div className={`flex items-center justify-between gap-3 border-b ${headerBg} px-5 py-4`}>
        <div className="flex min-w-0 items-center gap-3">
          <span className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-[10px] border border-black/5 ${iconBg}`}>
            <WebIcon name="file-check" className="w-4 h-4" />
          </span>
          <h2
            ref={heading}
            tabIndex={-1}
            className="min-w-0 break-words text-lg sm:text-xl font-bold text-[#1F2937]"
          >
            {form.title}
          </h2>
        </div>
      </div>

      <div className="p-5 sm:p-6 space-y-4">
        <div className="grid grid-cols-1 gap-4">
          {fields.map((field) => (
            <div className="min-w-0 space-y-1.5" key={field.key}>
              {field.type === 'check' ? (
                <label
                  htmlFor={`field-${field.key}`}
                  className="flex min-h-11 items-center gap-3 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5 text-sm font-semibold text-[#1F2937] cursor-pointer"
                >
                  <input
                    disabled={busy}
                    id={`field-${field.key}`}
                    className="size-6 shrink-0 accent-[#15803D]"
                    type="checkbox"
                    required={!field.optional}
                    checked={values[field.key] === 'true'}
                    onChange={(e) =>
                      setValues({ ...values, [field.key]: String(e.target.checked) })
                    }
                  />
                  <span className="min-w-0 break-words leading-snug">{field.label}</span>
                </label>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor={`field-${field.key}`}
                      className="text-sm font-semibold text-[#1F2937] break-words"
                    >
                      {field.label}
                    </label>
                    {!busy &&
                      profile?.features?.voice &&
                      ['text', 'multiline', 'number'].includes(field.type ?? 'text') && (
                        <Dictate
                          label={field.label}
                          numeric={field.type === 'number'}
                          onValue={(value) =>
                            setValues((previous) => ({ ...previous, [field.key]: value }))
                          }
                        />
                      )}
                  </div>
                  {field.type === 'select' ? (
                    <select
                      disabled={busy}
                      id={`field-${field.key}`}
                      required={!field.optional}
                      className="block min-h-11 w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#1F2937] focus:border-[#15803D]"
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
                  ) : field.type === 'multiline' ? (
                    <textarea
                      disabled={busy}
                      id={`field-${field.key}`}
                      className="block w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#1F2937] focus:border-[#15803D]"
                      required={!field.optional}
                      maxLength={field.maxLength ?? 4000}
                      rows={4}
                      value={values[field.key] ?? ''}
                      onChange={(e) =>
                        setValues({ ...values, [field.key]: e.target.value })
                      }
                    />
                  ) : (
                    <input
                      disabled={busy}
                      id={`field-${field.key}`}
                      className="block min-h-11 w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#1F2937] focus:border-[#15803D]"
                      required={!field.optional}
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
                      value={values[field.key] ?? ''}
                      onChange={(e) =>
                        setValues({ ...values, [field.key]: e.target.value })
                      }
                    />
                  )}
                </>
              )}
            </div>
          ))}
        </div>

        {form.medicines && (
          <div className="flex flex-wrap gap-2.5 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <Button
              type="button"
              variant="secondary"
              icon="plus"
              className="min-h-11"
              disabled={busy || count >= 20}
              onClick={() => setCount(count + 1)}
            >
              Add medicine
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
                Remove last medicine
              </Button>
            )}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-[#E2E8F0] pt-4">
          <Button
            type="submit"
            variant="primary"
            icon="check"
            className="min-h-11 px-5"
            disabled={busy}
          >
            {submitLabel}
          </Button>
          <Button
            type="button"
            variant="outline"
            icon="close"
            className="min-h-11 px-4"
            disabled={submitting}
            onClick={onDismiss}
          >
            Close form
          </Button>
        </div>
      </div>
    </form>
  );
}
