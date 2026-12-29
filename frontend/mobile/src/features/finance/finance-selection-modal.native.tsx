import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import type { CareAnimal } from '@palito/shared/care';
import type { FinanceEligibility } from '@palito/shared/finance-workspace';
import {
  formatLocaleBdt,
  localizeText,
  t,
  type UiLocale,
} from '@palito/shared/i18n';
import { AppText, Badge, Button, Icon } from '@/components/ui';
import { mobileAuthedRequest } from '@/lib/mobile-session';
import { colors, radii, spacing } from '@/theme';

export type MobileFinancePickerMode = 'collateral' | 'valuation' | 'policy';

interface AnimalRow {
  animal: CareAnimal;
  eligibility: FinanceEligibility | null;
}

export function FinanceSelectionModal({
  mode,
  locale,
  onClose,
  onRequestValuation,
  onRequestQuote,
  onApplyPolicy,
}: {
  mode: MobileFinancePickerMode | null;
  locale: UiLocale;
  onClose: () => void;
  onRequestValuation: (animal: CareAnimal) => void;
  onRequestQuote: (animal: CareAnimal, valuationId: string, maxCapMinor: string) => void;
  onApplyPolicy: (animal: CareAnimal) => void;
}) {
  const [rows, setRows] = useState<AnimalRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!mode) return;
    let active = true;

    const run = async () => {
      setLoading(true);
      setError('');
      try {
        if (mode === 'policy') {
          const page = await mobileAuthedRequest<{ items?: CareAnimal[] }>('/animals?limit=50');
          const activeAnimals = (page.items ?? []).filter((a) => a.status === 'ACTIVE');
          if (active) setRows(activeAnimals.map((animal) => ({ animal, eligibility: null })));
          return;
        }
        // Single batch query (zero N+1 calls!)
        const batch = await mobileAuthedRequest<{
          items?: { animal: CareAnimal; eligibility: FinanceEligibility }[];
        }>('/animals/collateral-eligibility?limit=50');
        if (active) setRows(batch.items ?? []);
      } catch {
        if (active) {
          setError(
            t(
              locale,
              'পশুর তালিকা লোড করা যায়নি। পুনরায় চেষ্টা করুন।',
              'Could not load your active animals. Please try again.',
            ),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void Promise.resolve().then(run);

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

  return (
    <Modal
      visible={!!mode}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <View style={styles.header}>
          <View style={styles.flex}>
            <AppText variant="heading" color={colors.brandDeep}>
              {title}
            </AppText>
          </View>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeBtn}>
            <Icon name="close-circle-outline" size={24} color={colors.muted} />
          </Pressable>
        </View>

        {!!error && (
          <Text accessibilityRole="alert" style={styles.errorBox}>
            {error}
          </Text>
        )}

        <ScrollView contentContainerStyle={styles.body}>
          {loading ? (
            <ActivityIndicator size="large" color={colors.brand} style={{ marginVertical: 24 }} />
          ) : rows.length === 0 ? (
            <AppText variant="body" color={colors.muted}>
              {t(locale, 'কোনো সক্রিয় পশু পাওয়া যায়নি।', 'No active animals available.')}
            </AppText>
          ) : (
            rows.map(({ animal, eligibility }) => {
              const canRequestVal =
                animal.status === 'ACTIVE' &&
                !eligibility?.hasLiveCollateralReservation &&
                eligibility?.reason !== 'ANIMAL_ALREADY_COMMITTED';
              const canQuote = !!eligibility?.eligible && !!eligibility.latestApprovedValuation;

              return (
                <View key={animal.id} style={styles.card}>
                  <View style={styles.rowBetween}>
                    <View style={styles.flex}>
                      <AppText variant="label" color={colors.text}>
                        {animal.name} · {animal.tag}
                      </AppText>
                      <AppText variant="caption" color={colors.muted}>
                        {localizeText(animal.species, locale)} · {animal.weightKg} kg
                      </AppText>
                    </View>
                    {eligibility && (
                      <Badge tone={eligibility.eligible ? 'success' : 'warning'}>
                        {eligibility.eligible
                          ? t(locale, 'যোগ্য', 'Eligible')
                          : localizeText(eligibility.reason, locale)}
                      </Badge>
                    )}
                  </View>

                  {eligibility && (
                    <View style={styles.metaBox}>
                      <AppText variant="small" color={colors.text}>
                        {t(locale, 'খামারির আনুমানিক মূল্য:', 'Farmer estimate:')}{' '}
                        {formatLocaleBdt(eligibility.farmerEstimatedValueMinor, locale, { comma: true })}
                      </AppText>
                      {eligibility.latestApprovedValuation ? (
                        <AppText variant="small" color={colors.brandDeep}>
                          {t(locale, 'ব্যাংক মূল্যায়ন:', 'Approved:')}{' '}
                          {formatLocaleBdt(eligibility.latestApprovedValuation.approvedValueMinor, locale, { comma: true })}{' '}
                          · {t(locale, 'সর্বোচ্চ ঋণ (৭০%):', 'Max 70%:')}{' '}
                          {formatLocaleBdt(eligibility.latestApprovedValuation.maxLoanCap70Minor, locale, { comma: true })}
                        </AppText>
                      ) : (
                        <AppText variant="small" color={colors.warning}>
                          {t(locale, 'এখনও অনুমোদিত ব্যাংক মূল্যায়ন নেই।', 'No approved bank valuation yet.')}
                        </AppText>
                      )}
                    </View>
                  )}

                  <View style={styles.btnRow}>
                    {mode === 'policy' && (
                      <Button
                        title={t(locale, 'বীমা আবেদন করুন', 'Apply for Policy')}
                        variant="primary"
                        onPress={() => {
                          onClose();
                          onApplyPolicy(animal);
                        }}
                      />
                    )}
                    {mode !== 'policy' && canQuote && eligibility?.latestApprovedValuation && (
                      <Button
                        title={t(locale, 'ঋণ কোট অনুরোধ করুন', 'Request Loan Quote')}
                        variant="primary"
                        onPress={() => {
                          onClose();
                          onRequestQuote(
                            animal,
                            eligibility.latestApprovedValuation!.id,
                            eligibility.latestApprovedValuation!.maxLoanCap70Minor,
                          );
                        }}
                      />
                    )}
                    {mode !== 'policy' && canRequestVal && (
                      <Button
                        title={t(locale, 'ব্যাংক মূল্যায়নের অনুরোধ', 'Request Bank Valuation')}
                        variant={mode === 'valuation' || !canQuote ? 'primary' : 'secondary'}
                        onPress={() => {
                          onClose();
                          onRequestValuation(animal);
                        }}
                      />
                    )}
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, padding: spacing.md, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  flex: { flex: 1 },
  closeBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  errorBox: {
    padding: 10,
    borderRadius: radii.md,
    backgroundColor: colors.dangerPale,
    color: colors.danger,
    fontWeight: '600',
  },
  body: { gap: 12, paddingBottom: 24 },
  card: {
    padding: 14,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    gap: 10,
  },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  metaBox: {
    padding: 10,
    borderRadius: radii.sm,
    backgroundColor: colors.background,
    gap: 4,
  },
  btnRow: { gap: 8 },
});
