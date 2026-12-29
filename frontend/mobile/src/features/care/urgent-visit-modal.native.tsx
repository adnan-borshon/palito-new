import { randomUUID } from 'expo-crypto';
import { useEffect, useState } from 'react';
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
import type { CareAnimal } from '@palito/shared/care';
import { localizeText, t, type UiLocale } from '@palito/shared/i18n';
import { AppText, Badge, Button, Icon } from '@/components/ui';
import { mobileAuthedRequest } from '@/lib/mobile-session';
import { colors, radii, spacing } from '@/theme';

interface UrgentSlot {
  id: string;
  vetName: string;
  district: string;
  startsAt: string;
}

export function UrgentVisitModal({
  visible,
  locale,
  onClose,
  onBooked,
  onBrowseVets,
}: {
  visible: boolean;
  locale: UiLocale;
  onClose: () => void;
  onBooked: () => void;
  onBrowseVets: () => void;
}) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [animals, setAnimals] = useState<CareAnimal[]>([]);
  const [selectedAnimal, setSelectedAnimal] = useState<CareAnimal | null>(null);
  const [slots, setSlots] = useState<UrgentSlot[]>([]);
  const [selectedSlot, setSelectedSlot] = useState<UrgentSlot | null>(null);
  const [reason, setReason] = useState('');
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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
        const page = await mobileAuthedRequest<{ items?: CareAnimal[] }>('/animals?limit=50');
        if (!active) return;
        setAnimals((page.items ?? []).filter((a) => a.status === 'ACTIVE'));
      } catch {
        if (active) {
          setError(
            t(locale, 'সক্রিয় পশুর তালিকা লোড করা যায়নি।', 'Could not load active animals.'),
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    void Promise.resolve().then(load);
    return () => {
      active = false;
    };
  }, [visible, locale]);

  async function chooseAnimal(animal: CareAnimal) {
    setSelectedAnimal(animal);
    setError('');
    setLoading(true);
    try {
      const res = await mobileAuthedRequest<{ items?: UrgentSlot[] }>(
        `/animals/${animal.id}/urgent-slots`,
      );
      setSlots(res.items ?? []);
      setStep(2);
    } catch {
      setError(
        t(locale, 'জরুরি সময়সূচী যাচাই করা যায়নি।', 'Could not check urgent vet availability.'),
      );
    } finally {
      setLoading(false);
    }
  }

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
      setError(
        err instanceof Error
          ? err.message
          : t(locale, 'জরুরি ভিজিট জমা দেওয়া যায়নি।', 'Could not submit urgent visit.'),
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
                  ? t(locale, 'ধাপ ২/৩: জরুরি পশুচিকিৎসক ও সময় বেছে নিন', 'Step 2/3: Choose urgent vet slot')
                  : t(locale, 'ধাপ ৩/৩: লক্ষণ লিখুন ও নিশ্চিত করুন', 'Step 3/3: Describe symptoms & confirm')}
            </AppText>
          </View>
          <Pressable accessibilityRole="button" onPress={onClose} style={styles.closeBtn}>
            <Icon name="close-circle-outline" size={24} color={colors.muted} />
          </Pressable>
        </View>

        <View style={styles.warningBanner}>
          <AppText variant="small" color={colors.danger}>
            {t(
              locale,
              'পশুর অবস্থা অত্যন্ত গুরুতর হলে সরাসরি নিকটস্থ পশুচিকিৎসকের সাথে যোগাযোগ করুন।',
              'If your animal needs immediate life-saving care, contact a local veterinarian directly.',
            )}
          </AppText>
        </View>

        {!!error && (
          <Text accessibilityRole="alert" style={styles.errorBox}>
            {error}
          </Text>
        )}

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          {loading ? (
            <ActivityIndicator size="large" color={colors.brand} style={{ marginVertical: 24 }} />
          ) : step === 1 ? (
            animals.length === 0 ? (
              <AppText variant="body" color={colors.muted}>
                {t(locale, 'কোনো সক্রিয় পশু পাওয়া যায়নি। আগে পশু নিবন্ধন করুন।', 'No active animals found. Register an animal first.')}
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
                    'এই মুহূর্তে কোনো জরুরি স্লট খালি নেই। আপনি পশুচিকিৎসকদের তালিকা দেখে সাধারণ ভিজিট বুক করতে পারেন।',
                    'No urgent slots are open right now. Browse verified veterinarians for the next available appointment.',
                  )}
                </AppText>
                <Button
                  title={t(locale, 'পশুচিকিৎসক খুঁজুন', 'Browse Verified Vets')}
                  variant="primary"
                  onPress={() => {
                    onClose();
                    onBrowseVets();
                  }}
                />
                <Button
                  title={t(locale, 'অন্য পশু বেছে নিন', 'Choose another animal')}
                  variant="secondary"
                  onPress={() => setStep(1)}
                />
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
                        {slot.district} · {new Date(slot.startsAt).toLocaleString()}
                      </AppText>
                    </View>
                    <Badge tone="success">{t(locale, 'বুক করুন', 'Pick')}</Badge>
                  </Pressable>
                ))}
                <Button
                  title={t(locale, 'পেছনে যান', 'Back')}
                  variant="secondary"
                  onPress={() => setStep(1)}
                />
              </>
            )
          ) : (
            <View style={styles.formBox}>
              <AppText variant="label" color={colors.brandDeep}>
                {selectedAnimal?.name} · {selectedSlot?.vetName}
              </AppText>
              <TextInput
                style={[styles.input, { minHeight: 96, textAlignVertical: 'top' }]}
                multiline
                maxLength={500}
                placeholder={t(locale, 'পশুর জরুরি লক্ষণগুলো লিখুন…', 'Describe the urgent symptoms…')}
                value={reason}
                onChangeText={setReason}
              />
              <View style={styles.switchRow}>
                <Text style={[styles.flex, { color: colors.text, fontSize: 14 }]}>
                  {t(
                    locale,
                    'চিকিৎসার জন্য পশুচিকিৎসককে পশুর স্বাস্থ্য তথ্য দেখার অনুমতি দিচ্ছি।',
                    'I grant the veterinarian temporary access to this animal’s health record.',
                  )}
                </Text>
                <Switch value={consent} onValueChange={setConsent} />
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
  root: { flex: 1, backgroundColor: colors.background, padding: spacing.md, gap: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  flex: { flex: 1 },
  closeBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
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
