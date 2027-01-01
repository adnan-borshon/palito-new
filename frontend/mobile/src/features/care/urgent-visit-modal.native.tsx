import { randomUUID } from 'expo-crypto';
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { careTime, type CareAnimal } from '@palito/shared/care';
import {
  formatLocaleNumber,
  localizeText,
  t,
  type UiLocale,
} from '@palito/shared/i18n';
import { AppText, Badge, Button, Icon } from '@/components/ui';
import { MobileApiError, mobileAuthedRequest } from '@/lib/mobile-session';
import { colors, radii, spacing } from '@/theme';

const DictationButton = lazy(() =>
  import('./voice.native').then((m) => ({ default: m.DictationButton })),
);

interface UrgentSlot {
  id: string;
  vetName: string;
  district: string;
  startsAt: string;
}

const CONSENT_EN =
  'I allow this assigned vet to read this animal’s passport, history, visit address and current-owner files until 72 hours after the appointment ends. I can withdraw access at any time.';
const CONSENT_BN =
  'আমি এই নির্ধারিত পশুচিকিৎসককে ভিজিট শেষ হওয়ার ৭২ ঘণ্টা পর্যন্ত এই পশুর পাসপোর্ট, ইতিহাস, ঠিকানা ও সংযুক্ত ফাইল দেখার অনুমতি দিচ্ছি। আমি যেকোনো সময় অনুমতি প্রত্যাহার করতে পারি।';

export function UrgentVisitModal({
  visible,
  locale,
  hasAdvisory = false,
  voiceEnabled = false,
  onClose,
  onBooked,
  onBrowseVets,
  onOpenAdvisory,
}: {
  visible: boolean;
  locale: UiLocale;
  hasAdvisory?: boolean;
  voiceEnabled?: boolean;
  onClose: () => void;
  onBooked: () => void;
  onBrowseVets: () => void;
  onOpenAdvisory?: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [animals, setAnimals] = useState<CareAnimal[]>([]);
  const [selectedAnimal, setSelectedAnimal] = useState<CareAnimal | null>(null);
  const [slots, setSlots] = useState<UrgentSlot[]>([]);
  const [windowMinutes, setWindowMinutes] = useState(15);
  const [selectedSlot, setSelectedSlot] = useState<UrgentSlot | null>(null);
  const [reason, setReason] = useState('');
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const chooseAnimal = useCallback(
    async (animal: CareAnimal) => {
      setSelectedAnimal(animal);
      setSelectedSlot(null);
      setError('');
      setLoading(true);
      setStep(2);
      try {
        const res = await mobileAuthedRequest<{
          items?: UrgentSlot[];
          windowMinutes?: number;
        }>(`/animals/${animal.id}/urgent-slots`);
        setSlots(res.items ?? []);
        setWindowMinutes(res.windowMinutes ?? 15);
      } catch {
        setSlots([]);
        setError(
          t(
            locale,
            'জরুরি সময়সূচী যাচাই করা যায়নি।',
            'Could not check urgent vet availability.',
          ),
        );
      } finally {
        setLoading(false);
      }
    },
    [locale],
  );

  useEffect(() => {
    if (!visible) return;
    let active = true;
    const load = async () => {
      setStep(1);
      setSelectedAnimal(null);
      setSlots([]);
      setSelectedSlot(null);
      setReason('');
      setConsent(false);
      setError('');
      setLoading(true);
      try {
        const page = await mobileAuthedRequest<{ items?: CareAnimal[] }>(
          '/animals?limit=100',
        );
        if (!active) return;
        const activeAnimals = (page.items ?? []).filter(
          (a) => a.status === 'ACTIVE',
        );
        setAnimals(activeAnimals);
        setLoading(false);
        if (activeAnimals.length === 1) {
          await chooseAnimal(activeAnimals[0]!);
        }
      } catch {
        if (active) {
          setLoading(false);
          setError(
            t(
              locale,
              'সক্রিয় পশুর তালিকা লোড করা যায়নি।',
              'Could not load active animals.',
            ),
          );
        }
      }
    };
    void Promise.resolve().then(load);
    return () => {
      active = false;
    };
  }, [visible, locale, chooseAnimal]);

  async function submitUrgentVisit() {
    if (!selectedAnimal || !selectedSlot || !reason.trim() || !consent) return;
    setLoading(true);
    setError('');
    try {
      await mobileAuthedRequest('/appointments', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Idempotency-Key': randomUUID(),
        },
        body: JSON.stringify({
          urgent: true,
          mode: 'visit',
          animalId: selectedAnimal.id,
          slotId: selectedSlot.id,
          reason: reason.trim(),
          consent: true,
          consentVersion: 'care-v1',
        }),
      });
      onClose();
      onBooked();
    } catch (err) {
      if (err instanceof MobileApiError && err.status === 409) {
        setError(
          t(
            locale,
            'এই সময়টি আর খালি নেই। নতুন সময় পরীক্ষা করুন অথবা সরাসরি স্থানীয় চিকিৎসকের সাথে যোগাযোগ করুন।',
            'This time is no longer available. Check updated times or contact a local veterinarian directly.',
          ),
        );
        await chooseAnimal(selectedAnimal);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : t(
              locale,
              'জরুরি ভিজিট জমা দেওয়া যায়নি।',
              'Could not submit urgent visit.',
            ),
      );
    } finally {
      setLoading(false);
    }
  }

  if (!visible) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <View style={styles.header}>
          <View style={styles.flex}>
            <AppText variant="heading" color={colors.danger}>
              {t(locale, 'জরুরি ভিজিট অনুরোধ', 'Urgent Veterinary Visit')}
            </AppText>
            <AppText variant="caption" color={colors.muted}>
              {step === 1
                ? t(locale, 'ধাপ ১/৩: পশু নির্বাচন করুন', 'Step 1/3: Select an animal')
                : step === 2
                  ? t(
                      locale,
                      'ধাপ ২/৩: জরুরি পশুচিকিৎসক ও সময় বেছে নিন',
                      'Step 2/3: Choose urgent vet slot',
                    )
                  : t(
                      locale,
                      'ধাপ ৩/৩: লক্ষণ লিখুন ও নিশ্চিত করুন',
                      'Step 3/3: Describe symptoms & confirm',
                    )}
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(locale, 'বন্ধ করুন', 'Close')}
            onPress={onClose}
            style={styles.closeBtn}
          >
            <Icon name="close-circle-outline" size={24} color={colors.muted} />
          </Pressable>
        </View>

        <View style={styles.warningBanner}>
          <AppText variant="small" color={colors.danger}>
            {t(
              locale,
              'পশুর তাৎক্ষণিক প্রাণরক্ষাকারী সহায়তার প্রয়োজন হলে সরাসরি স্থানীয় পশুচিকিৎসকের সাথে যোগাযোগ করুন। অনলাইন অনুরোধে তাৎক্ষণিক সাড়া নিশ্চিত নয়।',
              'If your animal needs immediate life-saving help, contact a local veterinarian directly. An online request does not guarantee immediate arrival.',
            )}
          </AppText>
        </View>

        {!!error && (
          <Text accessibilityRole="alert" style={styles.errorBox}>
            {error}
          </Text>
        )}

        <ScrollView
          contentContainerStyle={styles.body}
          keyboardShouldPersistTaps="handled"
        >
          {loading ? (
            <ActivityIndicator
              size="large"
              color={colors.brand}
              style={{ marginVertical: 24 }}
            />
          ) : step === 1 ? (
            animals.length === 0 ? (
              <AppText variant="body" color={colors.muted}>
                {t(
                  locale,
                  'কোনো সক্রিয় পশু পাওয়া যায়নি। আগে পশু নিবন্ধন করুন।',
                  'No active animals found. Register an animal first.',
                )}
              </AppText>
            ) : (
              animals.map((animal) => (
                <Pressable
                  key={animal.id}
                  onPress={() => void chooseAnimal(animal)}
                  style={styles.optionCard}
                >
                  <View style={styles.flex}>
                    <AppText variant="label" color={colors.text}>
                      {animal.name} · {animal.tag}
                    </AppText>
                    <AppText variant="caption" color={colors.muted}>
                      {localizeText(animal.species, locale)} · {animal.weightKg} kg
                    </AppText>
                  </View>
                  <Badge tone="danger">{t(locale, 'নির্বাচন', 'Select')}</Badge>
                </Pressable>
              ))
            )
          ) : step === 2 ? (
            slots.length === 0 ? (
              <View style={styles.emptySlots}>
                <AppText variant="body" color={colors.text}>
                  {t(
                    locale,
                    `আগামী ${formatLocaleNumber(windowMinutes, locale)} মিনিটে কোনো জরুরি স্লট খালি নেই। আপনি নিকটতম সাধারণ ভিজিট বুক করতে বা এআই পরামর্শ নিতে পারেন।`,
                    `No immediate urgent slot open in the next ${windowMinutes} minutes. Book the earliest regular verified vet slot or open AI veterinary advisory.`,
                  )}
                </AppText>
                <Button
                  title={t(locale, 'নিকটতম সাধারণ ভিজিট খুঁজুন', 'Find Earliest Vet Slot')}
                  variant="primary"
                  onPress={() => {
                    onClose();
                    onBrowseVets();
                  }}
                />
                {hasAdvisory && onOpenAdvisory && (
                  <Button
                    title={t(locale, 'এআই পশু পরামর্শ নিন', 'Open AI Vet Advisory')}
                    variant="secondary"
                    onPress={() => {
                      onClose();
                      onOpenAdvisory();
                    }}
                  />
                )}
                {selectedAnimal && (
                  <Button
                    title={t(locale, 'আবার যাচাই করুন', 'Recheck urgent slots')}
                    variant="secondary"
                    onPress={() => void chooseAnimal(selectedAnimal)}
                  />
                )}
                {animals.length > 1 && (
                  <Button
                    title={t(locale, 'অন্য পশু বেছে নিন', 'Choose another animal')}
                    variant="ghost"
                    onPress={() => setStep(1)}
                  />
                )}
              </View>
            ) : (
              <>
                {slots.map((slot) => (
                  <Pressable
                    key={slot.id}
                    onPress={() => {
                      setSelectedSlot(slot);
                      setStep(3);
                    }}
                    style={styles.optionCard}
                  >
                    <View style={styles.flex}>
                      <AppText variant="label" color={colors.text}>
                        {slot.vetName}
                      </AppText>
                      <AppText variant="caption" color={colors.muted}>
                        {slot.district} ·{' '}
                        {localizeText(careTime(slot.startsAt), locale)}
                      </AppText>
                    </View>
                    <Badge tone="success">{t(locale, 'বুক করুন', 'Select')}</Badge>
                  </Pressable>
                ))}
                {animals.length > 1 && (
                  <Button
                    title={t(locale, 'পেছনে যান', 'Back')}
                    variant="secondary"
                    onPress={() => setStep(1)}
                  />
                )}
              </>
            )
          ) : (
            <View style={styles.formBox}>
              <AppText variant="label" color={colors.brandDeep}>
                {selectedAnimal?.name} · {selectedAnimal?.tag} ·{' '}
                {selectedSlot?.vetName}
              </AppText>
              {selectedSlot && (
                <AppText variant="caption" color={colors.muted}>
                  {localizeText(careTime(selectedSlot.startsAt), locale)} ·{' '}
                  {t(locale, 'খামার ভিজিট · ৳০', 'Farm visit · BDT 0')}
                </AppText>
              )}
              {voiceEnabled && !loading && (
                <Suspense fallback={null}>
                  <DictationButton
                    label={t(locale, 'জরুরি লক্ষণ বলুন', 'Speak urgent symptoms')}
                    numeric={false}
                    fieldKind="symptoms"
                    locale={locale}
                    onText={(text) =>
                      setReason((prev) => (prev ? `${prev} ${text}` : text))
                    }
                  />
                </Suspense>
              )}
              <TextInput
                accessibilityLabel={t(locale, 'জরুরি লক্ষণ', 'Urgent symptoms')}
                style={[
                  styles.input,
                  { minHeight: 96, textAlignVertical: 'top' },
                ]}
                multiline
                maxLength={1000}
                placeholder={t(
                  locale,
                  'পশুর জরুরি লক্ষণগুলো লিখুন…',
                  'Describe the urgent symptoms…',
                )}
                placeholderTextColor={colors.muted}
                value={reason}
                onChangeText={setReason}
              />
              <View style={styles.switchRow}>
                <Text style={[styles.flex, { color: colors.text, fontSize: 13 }]}>
                  {locale === 'bn' ? CONSENT_BN : CONSENT_EN}
                </Text>
                <Switch
                  accessibilityLabel={
                    locale === 'bn' ? CONSENT_BN : CONSENT_EN
                  }
                  value={consent}
                  onValueChange={setConsent}
                />
              </View>
              <Button
                title={t(locale, 'জরুরি ভিজিট নিশ্চিত করুন', 'Confirm Urgent Visit')}
                variant="danger"
                disabled={loading || !reason.trim() || !consent}
                onPress={() => void submitUrgentVisit()}
              />
              <Button
                title={t(locale, 'সময় পরিবর্তন করুন', 'Change slot')}
                variant="secondary"
                onPress={() => setStep(2)}
              />
            </View>
          )}
        </ScrollView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.background,
    padding: spacing.md,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  flex: { flex: 1 },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  warningBanner: {
    padding: 12,
    borderRadius: radii.md,
    backgroundColor: colors.dangerPale,
    borderWidth: 1,
    borderColor: '#FECDD3',
  },
  errorBox: {
    padding: 10,
    borderRadius: radii.md,
    backgroundColor: colors.dangerPale,
    color: colors.danger,
    fontWeight: '600',
  },
  body: { gap: 10, paddingBottom: 24 },
  optionCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    padding: 14,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  emptySlots: { gap: 12, paddingTop: 8 },
  formBox: { gap: 12 },
  input: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: radii.md,
    backgroundColor: colors.surface,
    padding: 12,
    fontSize: 15,
    color: colors.text,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
});
