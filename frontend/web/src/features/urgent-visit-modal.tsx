'use client';

import { useCallback, useEffect, useState } from 'react';
import { careTime, type CareAnimal, type CareSlot } from '@palito/shared/care';
import {
  formatLocaleNumber,
  localizeText,
  t,
  type UiLocale,
} from '@palito/shared/i18n';
import { csrf } from '@/lib/csrf';
import { Badge, Button, ModalDialog, WebIcon } from '@/components/ui';
import { Dictate } from './bangla-voice';

type UrgentSlot = CareSlot & { vetName: string; district: string };

const CONSENT_EN =
  'I allow this assigned vet to read this animal’s passport, history, visit address and current-owner files until 72 hours after the appointment ends. I can withdraw access at any time.';
const CONSENT_BN =
  'আমি এই নির্ধারিত পশুচিকিৎসককে ভিজিট শেষ হওয়ার ৭২ ঘণ্টা পর্যন্ত এই পশুর পাসপোর্ট, ইতিহাস, ঠিকানা ও সংযুক্ত ফাইল দেখার অনুমতি দিচ্ছি। আমি যেকোনো সময় অনুমতি প্রত্যাহার করতে পারি।';

export function UrgentVisitModal(props: {
  open: boolean;
  locale: UiLocale;
  hasAdvisory: boolean;
  voiceEnabled?: boolean;
  onClose: () => void;
  onBooked: () => void;
  onFindRegularVet: () => void;
  onOpenAdvisory: () => void;
}) {
  if (!props.open) return null;
  return <UrgentVisitModalInner {...props} />;
}

function UrgentVisitModalInner({
  locale,
  hasAdvisory,
  voiceEnabled = false,
  onClose,
  onBooked,
  onFindRegularVet,
  onOpenAdvisory,
}: {
  open: boolean;
  locale: UiLocale;
  hasAdvisory: boolean;
  voiceEnabled?: boolean;
  onClose: () => void;
  onBooked: () => void;
  onFindRegularVet: () => void;
  onOpenAdvisory: () => void;
}) {
  const [step, setStep] = useState<'animal' | 'slots' | 'confirm'>('animal');
  const [animals, setAnimals] = useState<CareAnimal[]>([]);
  const [selectedAnimal, setSelectedAnimal] = useState<CareAnimal | null>(null);
  const [slots, setSlots] = useState<UrgentSlot[]>([]);
  const [windowMinutes, setWindowMinutes] = useState(15);
  const [selectedSlot, setSelectedSlot] = useState<UrgentSlot | null>(null);
  const [reason, setReason] = useState('');
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  const loadSlots = useCallback(async (animal: CareAnimal) => {
    setSelectedAnimal(animal);
    setSelectedSlot(null);
    setError('');
    setLoading(true);
    setStep('slots');
    try {
      const res = await fetch(`/api/v1/animals/${animal.id}/urgent-slots`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as {
        items: UrgentSlot[];
        windowMinutes?: number;
      };
      setSlots(data.items ?? []);
      setWindowMinutes(data.windowMinutes ?? 15);
    } catch {
      setError(
        t(
          locale,
          'জরুরি সময়সূচি লোড করা যায়নি। আবার চেষ্টা করুন।',
          'Could not load urgent vet availability. Please retry.',
        ),
      );
      setSlots([]);
    } finally {
      setLoading(false);
    }
  }, [locale]);

  useEffect(() => {
    let active = true;

    void fetch('/api/v1/animals?limit=100', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((data: { items?: CareAnimal[] }) => {
        if (!active) return;
        const activeAnimals = (data.items ?? []).filter(
          (a) => a.status === 'ACTIVE',
        );
        setAnimals(activeAnimals);
        setLoading(false);
        // Auto-select and immediately check slots when farmer has exactly 1 active animal
        if (activeAnimals.length === 1) {
          void loadSlots(activeAnimals[0]!);
        }
      })
      .catch(() => {
        if (!active) return;
        setLoading(false);
        setError(
          t(
            locale,
            'পশুর তালিকা লোড করা যায়নি।',
            'Could not load your active animals.',
          ),
        );
      });

    return () => {
      active = false;
    };
  }, [loadSlots, locale]);

  async function submitUrgentRequest(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedAnimal || !selectedSlot || !reason.trim() || !consent) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/v1/appointments', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': await csrf(),
          'Idempotency-Key': crypto.randomUUID(),
        },
        body: JSON.stringify({
          animalId: selectedAnimal.id,
          slotId: selectedSlot.id,
          mode: 'visit',
          urgent: true,
          reason: reason.trim(),
          consent: true,
          consentVersion: 'care-v1',
        }),
      });
      if (res.status === 409) {
        setError(
          t(
            locale,
            'এই সময়টি আর খালি নেই। নতুন সময় পরীক্ষা করুন অথবা সরাসরি স্থানীয় চিকিৎসকের সাথে যোগাযোগ করুন।',
            'This time is no longer available. Check updated times or contact a local veterinarian directly.',
          ),
        );
        await loadSlots(selectedAnimal);
        return;
      }
      if (!res.ok) {
        throw new Error(String(res.status));
      }
      onBooked();
    } catch {
      setError(
        t(
          locale,
          'জরুরি অনুরোধ পাঠানো যায়নি। আবার চেষ্টা করুন।',
          'Could not submit the urgent request. Please try again.',
        ),
      );
    } finally {
      setSubmitting(false);
    }
  }

  const stepIndex = step === 'animal' ? 0 : step === 'slots' ? 1 : 2;
  const stepLabels =
    locale === 'bn'
      ? ['১. পশু বাছাই', '২. জরুরি সময়', '৩. নিশ্চিতকরণ']
      : ['1. Choose animal', '2. Urgent times', '3. Confirm'];

  return (
    <ModalDialog
      open
      onClose={() => {
        if (!submitting) onClose();
      }}
      title={t(locale, 'জরুরি ভিজিট অনুরোধ', 'Urgent Veterinary Visit')}
      subtitle={
        selectedAnimal
          ? `${selectedAnimal.name} · ${selectedAnimal.tag}`
          : t(
              locale,
              'জরুরি চিকিৎসার জন্য পশু বেছে নিন এবং তাৎক্ষণিক চিকিৎসকের সময় দেখুন।',
              'Choose the affected animal and check immediate veterinary availability.',
            )
      }
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {/* Stepper Header */}
        <div className="grid grid-cols-3 gap-1.5 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-1.5">
          {stepLabels.map((label, idx) => (
            <span
              key={label}
              className={`rounded-[8px] px-2 py-2 text-center text-xs font-semibold ${
                idx === stepIndex
                  ? 'bg-[#BE123C] text-white shadow-2xs'
                  : idx < stepIndex
                    ? 'bg-[#FFF1F2] text-[#BE123C]'
                    : 'text-[#64748B]'
              }`}
            >
              {label}
            </span>
          ))}
        </div>

        {/* Clinical Urgency Notice (Crimson/Amber — never green checkmark!) */}
        <div
          role="note"
          className="flex items-start gap-2.5 rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-3 text-xs sm:text-sm font-medium text-[#9F1239]"
        >
          <WebIcon name="alert" className="mt-0.5 h-4 w-4 shrink-0 text-[#BE123C]" />
          <span>
            {t(
              locale,
              'পশুর তাৎক্ষণিক প্রাণরক্ষাকারী সহায়তার প্রয়োজন হলে সরাসরি স্থানীয় পশুচিকিৎসকের সাথে যোগাযোগ করুন। অনলাইন অনুরোধে তাৎক্ষণিক সাড়া নিশ্চিত নয়।',
              'If your animal needs immediate life-saving help, contact a local veterinarian directly. An online request does not guarantee immediate arrival.',
            )}
          </span>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5 text-sm font-medium text-[#BE123C]"
          >
            {error}
          </div>
        )}

        {/* Step 1: Animal Selection */}
        {step === 'animal' && (
          <div className="space-y-3">
            {loading ? (
              <p className="text-sm text-[#64748B] py-4 text-center">
                {t(locale, 'সক্রিয় পশুর তালিকা লোড হচ্ছে…', 'Loading active animals…')}
              </p>
            ) : animals.length === 0 ? (
              <div className="rounded-[14px] border border-dashed border-[#CBD5E1] p-6 text-center space-y-2">
                <p className="text-sm font-semibold text-[#1F2937]">
                  {t(locale, 'কোনো সক্রিয় পশু পাওয়া যায়নি।', 'No active animals found.')}
                </p>
                <p className="text-xs text-[#64748B]">
                  {t(
                    locale,
                    'জরুরি ভিজিটের অনুরোধ করতে আগে খামার ও পশু বিভাগ থেকে পশু নিবন্ধন করুন।',
                    'Register an active animal in Farms & Herd before requesting an urgent visit.',
                  )}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {animals.map((animal) => (
                  <button
                    key={animal.id}
                    type="button"
                    onClick={() => void loadSlots(animal)}
                    className="flex min-h-14 items-center justify-between gap-3 rounded-[14px] border border-[#E2E8F0] bg-white p-3.5 text-left transition-colors hover:border-[#BE123C] hover:bg-[#FFF1F2]/40 cursor-pointer"
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#EBF4EE] text-[#15803D]">
                        <WebIcon name="paw" className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#1F2937] truncate">
                          {animal.name} · {animal.tag}
                        </div>
                        <div className="text-xs text-[#64748B]">
                          {localizeText(animal.species, locale)} ·{' '}
                          {localizeText(`${animal.weightKg} kg`, locale)}
                        </div>
                      </div>
                    </div>
                    <WebIcon name="chevron-right" className="h-4 w-4 shrink-0 text-[#94A3B8]" />
                  </button>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Step 2: Urgent Slots (15-min window) + Smart Continuation Fallback */}
        {step === 'slots' && selectedAnimal && (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-2.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1F2937]">
                <WebIcon name="paw" className="h-4 w-4 text-[#15803D]" />
                <span>
                  {selectedAnimal.name} · {selectedAnimal.tag}
                </span>
                <Badge tone="neutral">
                  {localizeText(selectedAnimal.species, locale)}
                </Badge>
              </div>
              {animals.length > 1 && (
                <button
                  type="button"
                  onClick={() => setStep('animal')}
                  className="text-xs font-semibold text-[#0F602D] hover:underline cursor-pointer min-h-11 px-2"
                >
                  {t(locale, 'পশু বদলান', 'Change animal')}
                </button>
              )}
            </div>

            {loading ? (
              <p className="text-sm text-[#64748B] py-6 text-center">
                {t(
                  locale,
                  'আপনার জেলার তাৎক্ষণিক চিকিৎসকের সময় খোঁজা হচ্ছে…',
                  'Checking urgent vet slots in your district…',
                )}
              </p>
            ) : slots.length > 0 ? (
              <div className="space-y-3">
                <p className="text-xs sm:text-sm font-medium text-[#475569]">
                  {t(
                    locale,
                    `আগামী ${formatLocaleNumber(windowMinutes, locale)} মিনিটের মধ্যে আপনার জেলায় খালি সময় পাওয়া গেছে। একটি সময় বেছে নিন:`,
                    `Matching verified vets with open slots within ${windowMinutes} minutes. Select one to continue:`,
                  )}
                </p>
                <div className="space-y-2.5">
                  {slots.map((slot) => (
                    <div
                      key={slot.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-[14px] border border-[#D8E9DE] bg-white p-4"
                    >
                      <div className="space-y-0.5 min-w-0">
                        <div className="text-sm font-bold text-[#1F2937]">
                          {slot.vetName}
                        </div>
                        <div className="text-xs text-[#475569]">
                          {slot.district} · {localizeText(careTime(slot.startsAt), locale)}
                        </div>
                        <Badge tone="success">
                          {t(locale, 'খামার ভিজিট · ৳০', 'Farm visit · BDT 0')}
                        </Badge>
                      </div>
                      <Button
                        variant="danger"
                        icon="phone"
                        className="min-h-11"
                        onClick={() => {
                          setSelectedSlot(slot);
                          setStep('confirm');
                        }}
                      >
                        {t(locale, 'এই সময় বেছে নিন', 'Select this slot')}
                      </Button>
                    </div>
                  ))}
                </div>
              </div>
            ) : (
              /* Smart Guided Fallback — Zero Dead End! */
              <div className="rounded-[16px] border border-[#FDE68A] bg-[#FFFBEB]/70 p-4 sm:p-5 space-y-4">
                <div className="space-y-1">
                  <h3 className="text-sm sm:text-base font-bold text-[#92400E]">
                    {t(
                      locale,
                      `আগামী ${formatLocaleNumber(windowMinutes, locale)} মিনিটে কোনো জরুরি স্লট খালি নেই`,
                      `No immediate urgent slot open in the next ${windowMinutes} minutes`,
                    )}
                  </h3>
                  <p className="text-xs sm:text-sm text-[#78350F]">
                    {t(
                      locale,
                      'আপনি এখনই পরবর্তী নিকটতম সাধারণ ভিজিট বুক করতে পারেন, প্রাথমিক এআই পরামর্শ নিতে পারেন, অথবা পুনরায় যাচাই করতে পারেন।',
                      'You can continue immediately by booking the earliest regular verified vet slot, checking AI veterinary advisory, or rechecking urgent slots.',
                    )}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <Button
                    variant="primary"
                    icon="stethoscope"
                    className="min-h-11 w-full justify-center"
                    onClick={() => {
                      onClose();
                      onFindRegularVet();
                    }}
                  >
                    {t(
                      locale,
                      'নিকটতম সাধারণ ভিজিট খুঁজুন',
                      'Find Earliest Vet Slot',
                    )}
                  </Button>
                  {hasAdvisory && (
                    <Button
                      variant="secondary"
                      icon="scan"
                      className="min-h-11 w-full justify-center"
                      onClick={() => {
                        onClose();
                        onOpenAdvisory();
                      }}
                    >
                      {t(
                        locale,
                        'এআই পশু পরামর্শ নিন',
                        'Open AI Vet Advisory',
                      )}
                    </Button>
                  )}
                </div>

                <div className="flex justify-end">
                  <Button
                    variant="outline"
                    icon="refresh"
                    size="sm"
                    className="min-h-11 bg-white"
                    onClick={() => void loadSlots(selectedAnimal)}
                  >
                    {t(locale, 'আবার যাচাই করুন', 'Recheck urgent slots')}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 3: Reason, Consent & Confirm */}
        {step === 'confirm' && selectedAnimal && selectedSlot && (
          <form onSubmit={(e) => void submitUrgentRequest(e)} className="space-y-4">
            <div className="rounded-[14px] border border-[#D8E9DE] bg-[#EBF4EE]/60 p-4 space-y-1 text-sm">
              <div className="font-bold text-[#0A401E]">
                {selectedAnimal.name} · {selectedAnimal.tag} → {selectedSlot.vetName}
              </div>
              <div className="text-xs text-[#0F602D]">
                {localizeText(careTime(selectedSlot.startsAt), locale)} ·{' '}
                {t(locale, 'খামার ভিজিট · ৳০', 'Farm visit · BDT 0')}
              </div>
            </div>

            <div className="space-y-1.5 text-sm font-semibold text-[#1F2937]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label htmlFor="urgent-symptoms-reason">
                  {t(locale, 'জরুরি লক্ষণ বা কারণ লিখুন', 'Describe urgent symptoms / reason')}
                </label>
                {voiceEnabled && !submitting && (
                  <Dictate
                    label={t(locale, 'জরুরি লক্ষণ', 'Urgent symptoms')}
                    numeric={false}
                    fieldKind="symptoms"
                    locale={locale}
                    onValue={(text) =>
                      setReason((prev) => (prev ? `${prev} ${text}` : text))
                    }
                  />
                )}
              </div>
              <textarea
                id="urgent-symptoms-reason"
                required
                disabled={submitting}
                rows={3}
                maxLength={1000}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder={t(
                  locale,
                  'যেমন: তীব্র জ্বর, খাওয়া বন্ধ, শ্বাসকষ্ট…',
                  'e.g. High fever, stopped eating, breathing difficulty…',
                )}
                className="block w-full rounded-[10px] border border-[#CBD5E1] bg-white px-3.5 py-2.5 text-sm text-[#1F2937] focus:border-[#15803D]"
              />
            </div>

            <label className="flex min-h-11 items-start gap-3 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3.5 text-xs sm:text-sm font-medium text-[#1F2937] cursor-pointer">
              <input
                type="checkbox"
                required
                disabled={submitting}
                checked={consent}
                onChange={(e) => setConsent(e.target.checked)}
                className="mt-0.5 size-5 shrink-0 accent-[#15803D]"
              />
              <span>{locale === 'bn' ? CONSENT_BN : CONSENT_EN}</span>
            </label>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#E2E8F0] pt-4">
              <Button
                type="button"
                variant="outline"
                className="min-h-11"
                disabled={submitting}
                onClick={() => setStep('slots')}
              >
                {t(locale, 'পেছনে যান', 'Back')}
              </Button>
              <Button
                type="submit"
                variant="danger"
                icon="check"
                className="min-h-11"
                disabled={submitting || !reason.trim() || !consent}
              >
                {submitting
                  ? t(locale, 'পাঠানো হচ্ছে…', 'Sending request…')
                  : t(locale, 'জরুরি ভিজিট অনুরোধ পাঠান', 'Send Urgent Request')}
              </Button>
            </div>
          </form>
        )}
      </div>
    </ModalDialog>
  );
}
