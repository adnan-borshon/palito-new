'use client';

import { useEffect, useState } from 'react';
import type { CareAnimal } from '@palito/shared/care';
import type { FinanceEligibility } from '@palito/shared/finance-workspace';
import {
  formatLocaleBdt,
  localizeText,
  t,
  type UiLocale,
} from '@palito/shared/i18n';
import { Badge, Button, ModalDialog, WebIcon } from '@/components/ui';

export type FinancePickerMode = 'collateral' | 'valuation' | 'policy';

interface AnimalRow {
  animal: CareAnimal;
  eligibility: FinanceEligibility | null;
}

export function FinanceSelectionModal(props: {
  mode: FinancePickerMode | null;
  locale: UiLocale;
  onClose: () => void;
  onRequestValuation: (animal: CareAnimal) => void;
  onRequestQuote: (
    animal: CareAnimal,
    valuationId: string,
    maxCapMinor: string,
  ) => void;
  onApplyPolicy: (animal: CareAnimal) => void;
}) {
  if (!props.mode) return null;
  return <FinanceSelectionModalInner key={props.mode} {...props} mode={props.mode} />;
}

function FinanceSelectionModalInner({
  mode,
  locale,
  onClose,
  onRequestValuation,
  onRequestQuote,
  onApplyPolicy,
}: {
  mode: FinancePickerMode;
  locale: UiLocale;
  onClose: () => void;
  onRequestValuation: (animal: CareAnimal) => void;
  onRequestQuote: (
    animal: CareAnimal,
    valuationId: string,
    maxCapMinor: string,
  ) => void;
  onApplyPolicy: (animal: CareAnimal) => void;
}) {
  const [rows, setRows] = useState<AnimalRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;

    const load = async () => {
      if (mode === 'policy') {
        const res = await fetch('/api/v1/animals?limit=50', {
          credentials: 'same-origin',
          cache: 'no-store',
        });
        if (!res.ok) throw new Error(String(res.status));
        const page = (await res.json()) as { items?: CareAnimal[] };
        const activeAnimals = (page.items ?? []).filter(
          (a) => a.status === 'ACTIVE',
        );
        if (active) {
          setRows(activeAnimals.map((animal) => ({ animal, eligibility: null })));
          setLoading(false);
        }
        return;
      }

      // Single batch request replaces N+1 per-animal collateral-eligibility calls.
      const res = await fetch('/api/v1/animals/collateral-eligibility?limit=50', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(String(res.status));
      const batch = (await res.json()) as {
        items?: Array<{ animal: CareAnimal; eligibility: FinanceEligibility }>;
      };
      if (active) {
        setRows(batch.items ?? []);
        setLoading(false);
      }
    };

    void load().catch(() => {
      if (!active) return;
      setLoading(false);
      setError(
        t(
          locale,
          'পশুর তালিকা লোড করা যায়নি। অনুগ্রহ করে আবার চেষ্টা করুন।',
          'Could not load your active animals. Please try again.',
        ),
      );
    });

    return () => {
      active = false;
    };
  }, [mode, locale]);

  if (!mode) return null;

  const title =
    mode === 'policy'
      ? t(locale, 'বীমার জন্য পশু নির্বাচন করুন', 'Select Animal for Insurance Policy')
      : mode === 'valuation'
        ? t(locale, 'মূল্যায়নের জন্য পশু নির্বাচন করুন', 'Select Animal for Bank Valuation')
        : t(locale, 'জামানত যোগ্যতা ও ঋণ কোট', 'Collateral Eligibility & Loan Quote');

  const subtitle =
    mode === 'policy'
      ? t(
          locale,
          'শুধুমাত্র সক্রিয় পশুর জন্য নতুন বীমা পলিসির আবেদন করা যাবে।',
          'Only active animals can be enrolled in a new insurance policy.',
        )
      : mode === 'valuation'
        ? t(
            locale,
            'ঋণ কোট পাওয়ার আগে ব্যাংকের মাধ্যমে পশুর মূল্যায়ন অনুরোধ করুন।',
            'Request an independent bank valuation to unlock up to 70% LTV loan quotes.',
          )
        : t(
            locale,
            'প্রতিটি পশুর ব্যাংক অনুমোদিত মূল্য এবং সর্বোচ্চ ৭০% ঋণ সীমা দেখুন।',
            'Review each animal’s bank-approved valuation and 70% maximum loan cap.',
          );

  return (
    <ModalDialog
      open
      onClose={onClose}
      title={title}
      subtitle={subtitle}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-4">
        {error && (
          <div
            role="alert"
            className="rounded-[12px] border border-[#F5CCD3] bg-[#FDF2F4] px-4 py-3 text-sm font-medium text-[#B42336]"
          >
            {error}
          </div>
        )}

        {loading ? (
          <p className="py-8 text-center text-sm text-[#61706D]">
            {t(locale, 'আপনার পশুর তথ্য যাচাই হচ্ছে…', 'Checking your animals…')}
          </p>
        ) : rows.length === 0 ? (
          <div className="rounded-[14px] border border-dashed border-[#C5CECB] p-6 text-center space-y-2">
            <p className="text-sm font-semibold text-[#17211F]">
              {t(locale, 'কোনো সক্রিয় পশু পাওয়া যায়নি।', 'No active animals available.')}
            </p>
            <p className="text-xs text-[#61706D]">
              {t(
                locale,
                'আগে খামার ও পশু সেবা বিভাগ থেকে একটি পশু নিবন্ধন করুন।',
                'Register an active animal in Farm & Herd Care first.',
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {rows.map(({ animal, eligibility }) => {
              const canRequestVal =
                animal.status === 'ACTIVE' &&
                !eligibility?.hasLiveCollateralReservation &&
                eligibility?.reason !== 'ANIMAL_ALREADY_COMMITTED';
              const canQuote =
                !!eligibility?.eligible && !!eligibility.latestApprovedValuation;

              return (
                <div
                  key={animal.id}
                  className="rounded-[14px] border border-[#DDE3E1] bg-[#F6F7F6]/60 p-4 space-y-3"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex items-center gap-3 min-w-0">
                      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] bg-[#EDF5F3] text-[#1B5E52]">
                        <WebIcon name="paw" className="h-5 w-5" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-sm font-bold text-[#17211F] truncate">
                          {animal.name} · {animal.tag}
                        </div>
                        <div className="text-xs text-[#61706D]">
                          {localizeText(animal.species, locale)} ·{' '}
                          {localizeText(`${animal.weightKg} kg`, locale)}
                        </div>
                      </div>
                    </div>
                    {eligibility && (
                      <Badge tone={eligibility.eligible ? 'success' : 'warning'}>
                        {eligibility.eligible
                          ? t(locale, 'ঋণের জন্য যোগ্য', 'Eligible')
                          : localizeText(eligibility.reason, locale)}
                      </Badge>
                    )}
                  </div>

                  {eligibility && (
                    <div className="rounded-[10px] border border-[#DDE3E1] bg-white px-3 py-2 text-xs text-[#465451] space-y-1 tabular-nums">
                      <div>
                        {t(locale, 'খামারির আনুমানিক মূল্য:', 'Farmer estimate:')}{' '}
                        <span className="font-semibold text-[#17211F]">
                          {formatLocaleBdt(
                            eligibility.farmerEstimatedValueMinor,
                            locale,
                            { comma: true },
                          )}
                        </span>
                      </div>
                      {eligibility.latestApprovedValuation ? (
                        <div>
                          {t(locale, 'ব্যাংক অনুমোদিত মূল্য:', 'Approved valuation:')}{' '}
                          <span className="font-semibold text-[#13483F]">
                            {formatLocaleBdt(
                              eligibility.latestApprovedValuation.approvedValueMinor,
                              locale,
                              { comma: true },
                            )}
                          </span>{' '}
                          · {t(locale, 'সর্বোচ্চ ঋণ (৭০%):', 'Max loan (70%):')}{' '}
                          <span className="font-semibold text-[#13483F]">
                            {formatLocaleBdt(
                              eligibility.latestApprovedValuation.maxLoanCap70Minor,
                              locale,
                              { comma: true },
                            )}
                          </span>
                        </div>
                      ) : (
                        <div className="text-[#9A5B13]">
                          {t(
                            locale,
                            'এখনও কোনো অনুমোদিত ব্যাংক মূল্যায়ন নেই।',
                            'No approved bank valuation on file yet.',
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2">
                    {mode === 'policy' && (
                      <Button
                        variant="primary"
                        size="sm"
                        icon="shield-check"
                        className="min-h-11"
                        onClick={() => {
                          onClose();
                          onApplyPolicy(animal);
                        }}
                      >
                        {t(locale, 'এই পশুর জন্য বীমা আবেদন', 'Apply Policy for This Animal')}
                      </Button>
                    )}

                    {mode !== 'policy' && canQuote && eligibility?.latestApprovedValuation && (
                      <Button
                        variant="primary"
                        size="sm"
                        icon="landmark"
                        className="min-h-11"
                        onClick={() => {
                          onClose();
                          onRequestQuote(
                            animal,
                            eligibility.latestApprovedValuation!.id,
                            eligibility.latestApprovedValuation!.maxLoanCap70Minor,
                          );
                        }}
                      >
                        {t(locale, 'ঋণ কোট অনুরোধ করুন', 'Request Loan Quote')}
                      </Button>
                    )}

                    {mode !== 'policy' && canRequestVal && (
                      <Button
                        variant={mode === 'valuation' || !canQuote ? 'primary' : 'secondary'}
                        size="sm"
                        icon="file-check"
                        className="min-h-11"
                        onClick={() => {
                          onClose();
                          onRequestValuation(animal);
                        }}
                      >
                        {t(locale, 'ব্যাংক মূল্যায়নের অনুরোধ', 'Request Bank Valuation')}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalDialog>
  );
}
