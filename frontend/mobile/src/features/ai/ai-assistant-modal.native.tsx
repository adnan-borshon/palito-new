import { useRouter } from 'expo-router';
import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  type ScrollViewInstance,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { File } from 'expo-file-system';
import { randomUUID } from 'expo-crypto';
import {
  formatLocaleNumber,
  localizeText,
  t,
  type UiLocale,
} from '@palito/shared/i18n';
import type { Profile } from '@palito/shared/profile';
import { resolveLiveRoleMeta } from '@palito/shared/workspace-presentation';
import { AppText, Badge, Button, Icon } from '@/components/ui';
import {
  NativeVoiceSpeakButton,
  stopNativeFarmerSpeech,
} from '@/features/care/voice-speak.native';
import { mobileAuthedRequest, mobileCareTransport } from '@/lib/mobile-session';
import { colors, radii, spacing } from '@/theme';

const DictationButton = lazy(() =>
  import('@/features/care/voice.native').then((m) => ({
    default: m.DictationButton,
  })),
);

interface ChatThreadSummary {
  id: string;
  animalId: string | null;
  animal?: { id: string; name: string; tag: string; species: string } | null;
  title: string;
  updatedAt: string;
}

interface ChatMessageItem {
  id: string;
  sender: 'USER' | 'ASSISTANT';
  content: string;
  urgency?: 'routine' | 'consult_vet' | 'urgent_vet' | null;
  mediaFileId?: string | null;
  model?: string | null;
  createdAt: string;
  suggestedActions?: string[];
}

interface AnimalOption {
  id: string;
  name: string;
  tag: string;
  species: string;
  status: string;
}

export function AiAssistantModal({
  visible,
  onClose,
  profile,
  locale,
}: {
  visible: boolean;
  onClose: () => void;
  profile: Profile | null;
  locale: UiLocale;
}) {
  const router = useRouter();
  const roleMeta = resolveLiveRoleMeta(profile);
  const isFarmer = roleMeta.key === 'farmer';
  const voiceEnabled = isFarmer && !!profile?.features?.voice;

  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [remainingToday, setRemainingToday] = useState<number>(30);
  const [disclaimer, setDisclaimer] = useState<string>('');

  const [animals, setAnimals] = useState<AnimalOption[]>([]);
  const [selectedAnimalId, setSelectedAnimalId] = useState<string>('');
  const [attachedPhoto, setAttachedPhoto] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [uploadingPhoto, setUploadingPhoto] = useState(false);

  const [draft, setDraft] = useState('');
  const [voiceStatus, setVoiceStatus] = useState('');
  const [loadingThreads, setLoadingThreads] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const seqRef = useRef(0);

  const loadThreads = useCallback(async () => {
    setLoadingThreads(true);
    try {
      const data = await mobileAuthedRequest<{
        remainingToday: number;
        items: ChatThreadSummary[];
      }>('/ai/chat/threads');
      setRemainingToday(data.remainingToday);
      setThreads(data.items ?? []);
    } catch {
      setError(
        t(
          locale,
          'সহায়ক লোড করা যায়নি। পুনরায় চেষ্টা করুন।',
          'Could not load Farm Assistant. Please try again.',
        ),
      );
    } finally {
      setLoadingThreads(false);
    }
  }, [locale]);

  useEffect(() => {
    if (!visible) stopNativeFarmerSpeech();
  }, [visible]);

  useEffect(() => {
    if (!visible || !profile || !isFarmer) return;
    let active = true;
    void Promise.resolve().then(() => loadThreads());
    void mobileAuthedRequest<{ items?: AnimalOption[] }>('/animals?limit=25')
      .then((page) => {
        if (!active) return;
        const activeAnimals = (page.items ?? []).filter(
          (a) => a.status === 'ACTIVE',
        );
        setAnimals(activeAnimals);
        if (activeAnimals.length === 1) {
          setSelectedAnimalId(activeAnimals[0]!.id);
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [visible, profile, isFarmer, loadThreads]);

  async function openThread(threadId: string) {
    setError('');
    setShowHistory(false);
    try {
      const data = await mobileAuthedRequest<{
        id: string;
        animalId: string | null;
        messages: ChatMessageItem[];
      }>(`/ai/chat/threads/${threadId}`);
      setActiveThreadId(data.id);
      setSelectedAnimalId(data.animalId ?? '');
      setAttachedPhoto(null);
      setMessages(data.messages ?? []);
    } catch {
      setError(
        t(
          locale,
          'আগের আলাপ লোড করা যায়নি।',
          'Could not open saved conversation.',
        ),
      );
    }
  }

  function startNewChat() {
    setActiveThreadId(null);
    setMessages([]);
    setAttachedPhoto(null);
    setError('');
    setShowHistory(false);
  }

  async function pickAndUploadPhoto() {
    const targetAnimalId = selectedAnimalId || animals[0]?.id;
    if (!targetAnimalId) {
      setError(
        t(
          locale,
          'ছবি যুক্ত করতে আগে খামারে অন্তত একটি পশু নিবন্ধন করুন।',
          'Register an animal first before attaching a photo.',
        ),
      );
      return;
    }
    setError('');
    try {
      const picked = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.7,
        exif: false,
        allowsMultipleSelection: false,
      });
      if (picked.canceled || !picked.assets[0]) return;
      const asset = picked.assets[0];
      const file = new File(asset.uri);
      if (file.size > 1_048_576) {
        setError(
          t(locale, 'ছবির সাইজ ১ এমবি-র কম হতে হবে।', 'Photo must be under 1 MB.'),
        );
        return;
      }
      setUploadingPhoto(true);
      const bytes = await file.bytes();
      const contentType =
        asset.mimeType === 'image/png' ? 'image/png' : 'image/jpeg';
      const uploaded = await mobileCareTransport<{ id: string }>(
        `/animals/${targetAnimalId}/files`,
        {
          method: 'POST',
          key: randomUUID(),
          contentType,
          raw: bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          ) as ArrayBuffer,
        },
      );
      setSelectedAnimalId(targetAnimalId);
      setAttachedPhoto({
        id: uploaded.id,
        name: asset.fileName ?? t(locale, 'পশুর ছবি', 'Animal photo'),
      });
    } catch {
      setError(
        t(
          locale,
          'ছবি আপলোড করা যায়নি। আবার চেষ্টা করুন।',
          'Could not upload photo. Please try again.',
        ),
      );
    } finally {
      setUploadingPhoto(false);
    }
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? draft).trim();
    if (!text || sending || uploadingPhoto) return;
    setError('');
    setSending(true);
    seqRef.current += 1;
    const photoIdToSend = attachedPhoto?.id;
    const optimistic: ChatMessageItem = {
      id: `local-${seqRef.current}`,
      sender: 'USER',
      content: text,
      mediaFileId: photoIdToSend ?? null,
      createdAt: '',
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft('');

    try {
      const data = await mobileAuthedRequest<{
        threadId: string;
        remainingToday: number;
        suggestedActions: string[];
        disclaimer: string;
        assistantMessage: ChatMessageItem;
      }>('/ai/chat/messages', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(activeThreadId ? { threadId: activeThreadId } : {}),
          ...(selectedAnimalId ? { animalId: selectedAnimalId } : {}),
          ...(photoIdToSend ? { mediaFileId: photoIdToSend } : {}),
          message: text,
          locale,
        }),
      });
      setActiveThreadId(data.threadId);
      setRemainingToday(data.remainingToday);
      setDisclaimer(data.disclaimer);
      setAttachedPhoto(null);
      setMessages((prev) => [
        ...prev,
        {
          ...data.assistantMessage,
          suggestedActions: data.suggestedActions,
        },
      ]);
      void loadThreads();
      setTimeout(() => scrollRef.current?.scrollToEnd({ animated: true }), 80);
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimistic.id));
      setDraft(text);
      setError(
        err instanceof Error
          ? err.message
          : t(locale, 'উত্তর পাওয়া যায়নি।', 'Failed to get response.'),
      );
    } finally {
      setSending(false);
    }
  }

  function handleSuggestedAction(action: string) {
    onClose();
    if (
      action === 'urgent_visit' ||
      action === 'book_vet' ||
      action === 'vaccine_check'
    ) {
      router.push('/care');
    } else if (action === 'finance_quote' || action === 'insurance_claim') {
      router.push('/finance');
    }
  }

  const quickPrompts = [
    {
      label: t(locale, 'শরীর গরম বা জ্বর', 'Fever or hot body'),
      prompt: t(
        locale,
        'আমার গরুর শরীর গরম হয়ে যাচ্ছে ও জ্বর মনে হচ্ছে — এখন কী করব?',
        'My cow feels hot and may have a fever — what should I do first?',
      ),
    },
    {
      label: t(locale, 'খাবার খাচ্ছে না', 'Not eating well'),
      prompt: t(
        locale,
        'আমার গরু ঠিকমতো খাবার খাচ্ছে না — প্রাথমিক কী করণীয়?',
        'My cow is not eating well — what should I check first?',
      ),
    },
    {
      label: t(locale, 'টিকার সময়সূচি', 'Vaccination schedule'),
      prompt: t(
        locale,
        'গবাদি পশুর জরুরি টিকার সময়সূচি সহজ করে বলুন',
        'Explain the core livestock vaccination schedule simply',
      ),
    },
    {
      label: t(locale, 'ঋণ ও বীমা সহায়তা', 'Loans & insurance'),
      prompt: t(
        locale,
        'পশুর জন্য ব্যাংক ঋণ ও বীমা কীভাবে পাব?',
        'How do I apply for a livestock loan or insurance?',
      ),
    },
  ];

  const actionLabel = (action: string) => {
    switch (action) {
      case 'urgent_visit':
        return t(locale, 'জরুরি ভিজিট খুলুন', 'Open Urgent Visit');
      case 'book_vet':
        return t(locale, 'পশুচিকিৎসক বুক করুন', 'Book Vet Visit');
      case 'vaccine_check':
        return t(locale, 'টিকা দেখুন', 'View Vaccines');
      case 'finance_quote':
        return t(locale, 'ঋণ কোট দেখুন', 'Check Loan Quote');
      case 'insurance_claim':
        return t(locale, 'বীমা ও দাবি', 'Insurance & Claims');
      default:
        return action;
    }
  };

  if (!visible || !profile || !isFarmer) return null;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <KeyboardAvoidingView
        style={styles.root}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        {/* Header */}
        <View style={styles.header}>
          <View style={styles.headerText}>
            <AppText variant="heading" color={colors.brandDeep}>
              {t(locale, 'পালিতো খামার সহায়ক', 'Palito Farm Assistant')}
            </AppText>
            <AppText variant="caption" color={colors.muted}>
              {t(
                locale,
                'পশুর লক্ষণ, টিকা, খাবার বা ছবি দিয়ে সহজ পরামর্শ পান',
                'Simple guidance for symptoms, vaccines, nutrition & photos',
              )}
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(locale, 'বন্ধ করুন', 'Close Farm Assistant')}
            onPress={onClose}
            style={styles.closeBtn}
          >
            <Icon name="close-circle-outline" size={24} color={colors.muted} />
          </Pressable>
        </View>

        {/* Controls Strip */}
        <View style={styles.controlsRow}>
          <Button
            title={t(
              locale,
              `আগের আলাপ (${formatLocaleNumber(threads.length, locale)})`,
              `History (${threads.length})`,
            )}
            variant="secondary"
            style={styles.smallBtn}
            onPress={() => setShowHistory((v) => !v)}
          />
          <Button
            title={t(locale, 'নতুন আলাপ', 'New chat')}
            variant="secondary"
            icon="add-circle-outline"
            style={styles.smallBtn}
            onPress={startNewChat}
          />
        </View>

        {/* Saved Thread History */}
        {showHistory && (
          <View style={styles.historyBox}>
            {loadingThreads ? (
              <ActivityIndicator color={colors.brand} />
            ) : threads.length === 0 ? (
              <AppText variant="small" color={colors.muted}>
                {t(
                  locale,
                  'কোনো সংরক্ষিত আলাপ নেই।',
                  'No saved conversations yet.',
                )}
              </AppText>
            ) : (
              threads.slice(0, 8).map((th) => (
                <Pressable
                  key={th.id}
                  onPress={() => void openThread(th.id)}
                  style={[
                    styles.historyItem,
                    activeThreadId === th.id && styles.historyItemActive,
                  ]}
                >
                  <Text numberOfLines={1} style={styles.historyTitle}>
                    {th.title}
                  </Text>
                </Pressable>
              ))
            )}
          </View>
        )}

        {/* Compact Animal Chips */}
        {animals.length > 0 && (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.chipRow}
            style={styles.chipScroll}
          >
            <Pressable
              onPress={() => {
                setSelectedAnimalId('');
                setAttachedPhoto(null);
              }}
              style={[styles.chip, !selectedAnimalId && styles.chipActive]}
            >
              <Text
                style={[
                  styles.chipText,
                  !selectedAnimalId && styles.chipTextActive,
                ]}
              >
                {t(locale, 'সাধারণ প্রশ্ন', 'General')}
              </Text>
            </Pressable>
            {animals.map((a) => {
              const selected = selectedAnimalId === a.id;
              return (
                <Pressable
                  key={a.id}
                  onPress={() => {
                    setSelectedAnimalId(a.id);
                    setAttachedPhoto(null);
                  }}
                  style={[styles.chip, selected && styles.chipActive]}
                >
                  <Text
                    style={[styles.chipText, selected && styles.chipTextActive]}
                  >
                    {a.name} · {a.tag} ({localizeText(a.species, locale)})
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        )}

        {/* Messages Feed */}
        <ScrollView
          ref={scrollRef}
          style={styles.feed}
          contentContainerStyle={styles.feedContent}
          keyboardShouldPersistTaps="handled"
        >
          {messages.length === 0 ? (
            <View style={styles.emptyBox}>
              <AppText variant="body" color={colors.text} style={styles.emptyTitle}>
                {t(
                  locale,
                  'কীভাবে সাহায্য করতে পারি?',
                  'How can I help your farm today?',
                )}
              </AppText>
              <View style={styles.promptWrap}>
                {quickPrompts.map((p) => (
                  <Pressable
                    key={p.label}
                    disabled={sending}
                    onPress={() => void sendMessage(p.prompt)}
                    style={styles.promptChip}
                  >
                    <Text style={styles.promptText}>{p.label}</Text>
                  </Pressable>
                ))}
              </View>
            </View>
          ) : (
            messages.map((msg) => {
              const isUser = msg.sender === 'USER';
              return (
                <View
                  key={msg.id}
                  style={[styles.bubble, isUser ? styles.userBubble : styles.aiBubble]}
                >
                  {!isUser && (
                    <View style={styles.aiHeaderRow}>
                      <View>
                        {msg.urgency && (
                          <Badge
                            tone={
                              msg.urgency === 'urgent_vet'
                                ? 'danger'
                                : msg.urgency === 'consult_vet'
                                  ? 'warning'
                                  : 'success'
                            }
                          >
                            {msg.urgency === 'urgent_vet'
                              ? t(
                                  locale,
                                  'জরুরি পশুচিকিৎসক প্রয়োজন',
                                  'Urgent Vet Needed',
                                )
                              : msg.urgency === 'consult_vet'
                                ? t(
                                    locale,
                                    'পশুচিকিৎসকের পরামর্শ নিন',
                                    'Consult a Vet',
                                  )
                                : t(locale, 'সাধারণ পরামর্শ', 'Routine Guidance')}
                          </Badge>
                        )}
                      </View>
                      {voiceEnabled && (
                        <NativeVoiceSpeakButton
                          id={`mobile-ai-${msg.id}`}
                          textBn={msg.content}
                          textEn={msg.content}
                          locale={locale}
                          variant="icon"
                        />
                      )}
                    </View>
                  )}
                  <Text style={isUser ? styles.userText : styles.aiText}>
                    {msg.content}
                  </Text>
                  {isUser && msg.mediaFileId && (
                    <Text style={styles.photoTag}>
                      {t(locale, '📷 ছবি সংযুক্ত', '📷 Photo attached')}
                    </Text>
                  )}
                  {!isUser &&
                    msg.suggestedActions &&
                    msg.suggestedActions.length > 0 && (
                      <View style={styles.actionRow}>
                        {msg.suggestedActions.map((act) => (
                          <Pressable
                            key={act}
                            onPress={() => handleSuggestedAction(act)}
                            style={[
                              styles.actionChip,
                              act === 'urgent_visit' && styles.actionChipUrgent,
                            ]}
                          >
                            <Text
                              style={[
                                styles.actionChipText,
                                act === 'urgent_visit' &&
                                  styles.actionChipUrgentText,
                              ]}
                            >
                              {actionLabel(act)}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    )}
                </View>
              );
            })
          )}
          {sending && (
            <View style={styles.loadingRow}>
              <ActivityIndicator size="small" color={colors.brand} />
              <AppText variant="small" color={colors.muted}>
                {t(locale, 'পরামর্শ তৈরি হচ্ছে…', 'Preparing guidance…')}
              </AppText>
            </View>
          )}
        </ScrollView>

        {attachedPhoto && (
          <View style={styles.attachedRow}>
            <Icon name="camera-outline" size={16} color={colors.brandDeep} />
            <Text numberOfLines={1} style={styles.attachedText}>
              {attachedPhoto.name}
            </Text>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(locale, 'ছবি সরান', 'Remove photo')}
              onPress={() => setAttachedPhoto(null)}
            >
              <Icon name="close-circle-outline" size={18} color={colors.muted} />
            </Pressable>
          </View>
        )}

        {!!error && (
          <Text accessibilityRole="alert" style={styles.errorBox}>
            {error}
          </Text>
        )}

        {!error && !!voiceStatus && (
          <Text
            accessibilityLiveRegion="polite"
            style={{ fontSize: 12, color: colors.muted, paddingHorizontal: 4 }}
          >
            {voiceStatus}
          </Text>
        )}

        {/* Composer with Direct Photo Picker & Bangla Voice Dictation */}
        <View style={styles.composer}>
          {animals.length > 0 && (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t(locale, 'ছবি যুক্ত করুন', 'Attach animal photo')}
              disabled={sending || uploadingPhoto || remainingToday <= 0}
              onPress={() => void pickAndUploadPhoto()}
              style={styles.photoBtn}
            >
              {uploadingPhoto ? (
                <ActivityIndicator size="small" color={colors.brand} />
              ) : (
                <Icon name="camera-outline" size={20} color={colors.brandDeep} />
              )}
            </Pressable>
          )}
          {voiceEnabled && !sending && remainingToday > 0 && (
            <Suspense fallback={null}>
              <DictationButton
                compact
                label={t(locale, 'কণ্ঠে প্রশ্ন বলুন', 'Speak your question')}
                numeric={false}
                fieldKind="ai_chat"
                locale={locale}
                onStatus={setVoiceStatus}
                onText={(text) =>
                  setDraft((prev) => (prev ? `${prev} ${text}` : text))
                }
              />
            </Suspense>
          )}
          <TextInput
            accessibilityLabel={t(locale, 'প্রশ্ন লিখুন', 'Type your question')}
            style={styles.input}
            value={draft}
            editable={!sending && remainingToday > 0}
            maxLength={2000}
            onChangeText={setDraft}
            placeholder={t(
              locale,
              'লক্ষণ লিখুন (যেমন: গরুর জ্বর হয়েছে)…',
              'Type symptoms or ask a question…',
            )}
            placeholderTextColor={colors.muted}
            returnKeyType="send"
            onSubmitEditing={() => void sendMessage()}
          />
          <Button
            title={t(locale, 'পাঠান', 'Send')}
            variant="primary"
            style={styles.sendBtn}
            disabled={
              sending || uploadingPhoto || !draft.trim() || remainingToday <= 0
            }
            onPress={() => void sendMessage()}
          />
        </View>
        <Text style={styles.disclaimer}>
          {disclaimer ||
            t(
              locale,
              'এটি প্রাথমিক সহায়ক পরামর্শ। চূড়ান্ত রোগ নির্ণয় ও চিকিৎসার জন্য নিবন্ধিত পশুচিকিৎসকের পরামর্শ নিন।',
              'Preliminary guidance only. Always consult a verified veterinarian for diagnosis or treatment.',
            )}
        </Text>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background, padding: spacing.md, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  headerText: { flex: 1, gap: 2 },
  closeBtn: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  controlsRow: { flexDirection: 'row', gap: 8 },
  smallBtn: { flex: 1, minHeight: 40, paddingVertical: 6 },
  historyBox: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    gap: 6,
  },
  historyItem: {
    padding: 10,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
  },
  historyItemActive: { borderColor: colors.brand, backgroundColor: colors.brandPale },
  historyTitle: { fontSize: 13, fontWeight: '600', color: colors.text },
  chipScroll: { flexGrow: 0 },
  chipRow: { gap: 6, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  chipActive: { borderColor: colors.brand, backgroundColor: colors.brandPale },
  chipText: { fontSize: 12, fontWeight: '600', color: colors.text },
  chipTextActive: { color: colors.brandDeep },
  feed: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: radii.lg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  feedContent: { padding: 12, gap: 10 },
  emptyBox: { paddingVertical: 16, gap: 12 },
  emptyTitle: { textAlign: 'center', fontWeight: '700' },
  promptWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'center' },
  promptChip: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: '#D8E9DE',
    backgroundColor: colors.brandPale,
  },
  promptText: { fontSize: 13, fontWeight: '600', color: colors.brandDeep },
  bubble: { maxWidth: '90%', borderRadius: radii.md, padding: 12, gap: 6 },
  userBubble: { alignSelf: 'flex-end', backgroundColor: colors.brand },
  aiBubble: {
    alignSelf: 'flex-start',
    backgroundColor: colors.background,
    borderWidth: 1,
    borderColor: colors.border,
  },
  aiHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  userText: { color: colors.surface, fontSize: 14, lineHeight: 20 },
  aiText: { color: colors.text, fontSize: 14, lineHeight: 20 },
  photoTag: { fontSize: 11, color: '#D8E9DE', fontWeight: '600' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 4 },
  actionChip: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: radii.sm,
    borderWidth: 1,
    borderColor: '#D8E9DE',
    backgroundColor: colors.brandPale,
  },
  actionChipUrgent: { borderColor: '#FECDD3', backgroundColor: colors.dangerPale },
  actionChipText: { fontSize: 12, fontWeight: '700', color: colors.brandDeep },
  actionChipUrgentText: { color: colors.danger },
  loadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 },
  attachedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.pill,
    backgroundColor: colors.brandPale,
    borderWidth: 1,
    borderColor: '#D8E9DE',
  },
  attachedText: { maxWidth: 180, fontSize: 12, fontWeight: '600', color: colors.brandDeep },
  errorBox: {
    padding: 10,
    borderRadius: radii.md,
    backgroundColor: colors.dangerPale,
    color: colors.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  composer: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  photoBtn: {
    width: 46,
    height: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    flex: 1,
    minHeight: 46,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    fontSize: 15,
    color: colors.text,
  },
  sendBtn: { minHeight: 46, paddingHorizontal: 14 },
  disclaimer: { fontSize: 11, color: colors.muted, lineHeight: 15 },
});
