import { useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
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
import {
  formatLocaleNumber,
  localizeText,
  t,
  type UiLocale,
} from '@palito/shared/i18n';
import type { Profile } from '@palito/shared/profile';
import { resolveLiveRoleMeta } from '@palito/shared/workspace-presentation';
import { AppText, Badge, Button, Icon } from '@/components/ui';
import { mobileAuthedRequest } from '@/lib/mobile-session';
import { colors, radii, spacing } from '@/theme';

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

interface AnimalPhotoOption {
  id: string;
  purpose: string;
  createdAt: string;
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

  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [provider, setProvider] = useState<string>(
    profile?.features?.aiProvider === 'gemini' ? 'gemini' : 'local-grounded',
  );
  const [modelName, setModelName] = useState<string>('gemini-helium');
  const [remainingToday, setRemainingToday] = useState<number>(30);
  const [dailyLimit, setDailyLimit] = useState<number>(30);
  const [disclaimer, setDisclaimer] = useState<string>('');

  const [animals, setAnimals] = useState<AnimalOption[]>([]);
  const [selectedAnimalId, setSelectedAnimalId] = useState<string>('');
  const [animalPhotos, setAnimalPhotos] = useState<AnimalPhotoOption[]>([]);
  const [selectedPhotoId, setSelectedPhotoId] = useState<string>('');

  const [draft, setDraft] = useState('');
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
        provider: string;
        model: string;
        dailyLimit: number;
        remainingToday: number;
        items: ChatThreadSummary[];
      }>('/ai/chat/threads');
      setProvider(data.provider);
      setModelName(data.model);
      setDailyLimit(data.dailyLimit);
      setRemainingToday(data.remainingToday);
      setThreads(data.items ?? []);
    } catch {
      setError(
        t(
          locale,
          'এআই সহায়ক লোড করা যায়নি। পুনরায় চেষ্টা করুন।',
          'Could not load AI Assistant. Please try again.',
        ),
      );
    } finally {
      setLoadingThreads(false);
    }
  }, [locale]);

  useEffect(() => {
    if (!visible || !profile) return;
    let active = true;
    void Promise.resolve().then(() => loadThreads());
    if (isFarmer) {
      void mobileAuthedRequest<{ items?: AnimalOption[] }>('/animals?limit=25')
        .then((page) => {
          if (!active) return;
          setAnimals((page.items ?? []).filter((a) => a.status === 'ACTIVE'));
        })
        .catch(() => {});
    }
    return () => {
      active = false;
    };
  }, [visible, profile, isFarmer, loadThreads]);

  useEffect(() => {
    if (!visible || !selectedAnimalId) return;
    let active = true;
    void mobileAuthedRequest<{ items?: AnimalPhotoOption[] }>(
      `/animals/${selectedAnimalId}/files?limit=20`,
    )
      .then((page) => {
        if (!active) return;
        setAnimalPhotos(
          (page.items ?? []).filter((f) => f.purpose === 'animal-photo'),
        );
        setSelectedPhotoId('');
      })
      .catch(() => {
        if (active) setAnimalPhotos([]);
      });
    return () => {
      active = false;
    };
  }, [visible, selectedAnimalId]);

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
      setMessages(data.messages ?? []);
    } catch {
      setError(
        t(
          locale,
          'আলাপচারিতার ইতিহাস লোড করা যায়নি।',
          'Could not open chat conversation.',
        ),
      );
    }
  }

  function startNewChat() {
    setActiveThreadId(null);
    setMessages([]);
    setSelectedPhotoId('');
    setError('');
    setShowHistory(false);
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? draft).trim();
    if (!text || sending) return;
    setError('');
    setSending(true);
    seqRef.current += 1;
    const optimistic: ChatMessageItem = {
      id: `local-${seqRef.current}`,
      sender: 'USER',
      content: text,
      mediaFileId: selectedPhotoId || null,
      createdAt: '',
    };
    setMessages((prev) => [...prev, optimistic]);
    setDraft('');

    try {
      const data = await mobileAuthedRequest<{
        threadId: string;
        provider: string;
        model: string;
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
          ...(selectedPhotoId ? { mediaFileId: selectedPhotoId } : {}),
          message: text,
          locale,
        }),
      });
      setActiveThreadId(data.threadId);
      setProvider(data.provider);
      setModelName(data.model);
      setRemainingToday(data.remainingToday);
      setDisclaimer(data.disclaimer);
      setSelectedPhotoId('');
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
          : t(locale, 'এআই উত্তর পাওয়া যায়নি।', 'Failed to get AI response.'),
      );
    } finally {
      setSending(false);
    }
  }

  function handleSuggestedAction(action: string) {
    onClose();
    if (action === 'urgent_visit' || action === 'book_vet' || action === 'vaccine_check') {
      router.push('/care');
    } else if (action === 'finance_quote' || action === 'insurance_claim') {
      router.push('/finance');
    }
  }

  const quickPrompts = isFarmer
    ? [
        t(
          locale,
          'আমার গরুর জ্বর ও খাওয়া কম — প্রাথমিক করণীয় কী?',
          'My cow has fever and low appetite — what should I do?',
        ),
        t(
          locale,
          'গবাদি পশুর জরুরি টিকার সময়সূচী বলুন',
          'Explain the core livestock vaccination schedule',
        ),
        t(
          locale,
          '৭০% জামানত ঋণ কোট কীভাবে হিসাব হয়?',
          'How does the 70% collateral loan cap work?',
        ),
      ]
    : [
        t(
          locale,
          'আজকের অগ্রাধিকারমূলক কাজের চেকলিস্ট সাজান',
          'Summarize my role workflow priorities',
        ),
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

  if (!visible || !profile) return null;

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
              {t(locale, 'পালিতো এআই সহায়ক', 'Palito AI Assistant')}
            </AppText>
            <AppText variant="caption" color={colors.muted}>
              {provider === 'gemini'
                ? `Gemini AI · ${modelName}`
                : t(locale, 'স্থানীয় গ্রাউন্ডেড মোড', 'Local Grounded Mode')}{' '}
              ·{' '}
              {t(
                locale,
                `বাকি ${formatLocaleNumber(remainingToday, locale)}/${formatLocaleNumber(dailyLimit, locale)}`,
                `${remainingToday}/${dailyLimit} left`,
              )}
            </AppText>
          </View>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(locale, 'বন্ধ করুন', 'Close AI Assistant')}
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
              `ইতিহাস (${formatLocaleNumber(threads.length, locale)})`,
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
                {t(locale, 'কোনো সংরক্ষিত আলাপ নেই।', 'No saved conversations yet.')}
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

        {/* Animal & Photo Grounding Chips */}
        {isFarmer && animals.length > 0 && (
          <View style={styles.contextStrip}>
            <AppText variant="caption" color={colors.brandDeep}>
              {t(locale, 'পশুর পাসপোর্ট যুক্ত করুন:', 'Ground with Animal Passport:')}
            </AppText>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
              <Pressable
                onPress={() => {
                  setSelectedAnimalId('');
                  setAnimalPhotos([]);
                  setSelectedPhotoId('');
                }}
                style={[styles.chip, !selectedAnimalId && styles.chipActive]}
              >
                <Text style={[styles.chipText, !selectedAnimalId && styles.chipTextActive]}>
                  {t(locale, 'সাধারণ', 'General')}
                </Text>
              </Pressable>
              {animals.map((a) => {
                const selected = selectedAnimalId === a.id;
                return (
                  <Pressable
                    key={a.id}
                    onPress={() => setSelectedAnimalId(a.id)}
                    style={[styles.chip, selected && styles.chipActive]}
                  >
                    <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                      {a.name} · {a.tag} ({localizeText(a.species, locale)})
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {selectedAnimalId !== '' && animalPhotos.length > 0 && (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
                <Pressable
                  onPress={() => setSelectedPhotoId('')}
                  style={[styles.chip, !selectedPhotoId && styles.chipActive]}
                >
                  <Text style={[styles.chipText, !selectedPhotoId && styles.chipTextActive]}>
                    {t(locale, 'ছবি ছাড়া', 'No photo')}
                  </Text>
                </Pressable>
                {animalPhotos.map((ph, idx) => {
                  const selected = selectedPhotoId === ph.id;
                  return (
                    <Pressable
                      key={ph.id}
                      onPress={() => setSelectedPhotoId(ph.id)}
                      style={[styles.chip, selected && styles.chipActive]}
                    >
                      <Text style={[styles.chipText, selected && styles.chipTextActive]}>
                        {t(
                          locale,
                          `ছবি #${formatLocaleNumber(idx + 1, locale)}`,
                          `Photo #${idx + 1}`,
                        )}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            )}
          </View>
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
                  'পশুস্বাস্থ্য, টিকা, খাবার বা খামার সম্পর্কে প্রশ্ন করুন',
                  'Ask about livestock health, vaccines, nutrition, or workflows',
                )}
              </AppText>
              <View style={styles.promptWrap}>
                {quickPrompts.map((p) => (
                  <Pressable
                    key={p}
                    disabled={sending}
                    onPress={() => void sendMessage(p)}
                    style={styles.promptChip}
                  >
                    <Text style={styles.promptText}>{p}</Text>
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
                  {!isUser && msg.urgency && (
                    <View style={styles.badgeWrap}>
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
                          ? t(locale, 'জরুরি পশুচিকিৎসক প্রয়োজন', 'Urgent Vet Needed')
                          : msg.urgency === 'consult_vet'
                            ? t(locale, 'পশুচিকিৎসকের পরামর্শ নিন', 'Consult a Vet')
                            : t(locale, 'সাধারণ পরামর্শ', 'Routine Guidance')}
                      </Badge>
                    </View>
                  )}
                  <Text style={isUser ? styles.userText : styles.aiText}>
                    {msg.content}
                  </Text>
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
                                act === 'urgent_visit' && styles.actionChipUrgentText,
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
                {t(locale, 'এআই বিশ্লেষণ করছে…', 'Analyzing with AI…')}
              </AppText>
            </View>
          )}
        </ScrollView>

        {!!error && (
          <Text accessibilityRole="alert" style={styles.errorBox}>
            {error}
          </Text>
        )}

        {/* Composer */}
        <View style={styles.composer}>
          <TextInput
            accessibilityLabel={t(locale, 'এআই প্রশ্ন লিখুন', 'Type your question')}
            style={styles.input}
            value={draft}
            editable={!sending && remainingToday > 0}
            maxLength={2000}
            onChangeText={setDraft}
            placeholder={t(
              locale,
              'লক্ষণ, টিকা বা খামার সম্পর্কে প্রশ্ন লিখুন…',
              'Ask about symptoms, vaccines, or farm care…',
            )}
            placeholderTextColor={colors.muted}
            returnKeyType="send"
            onSubmitEditing={() => void sendMessage()}
          />
          <Button
            title={t(locale, 'পাঠান', 'Ask')}
            variant="primary"
            style={styles.sendBtn}
            disabled={sending || !draft.trim() || remainingToday <= 0}
            onPress={() => void sendMessage()}
          />
        </View>
        <Text style={styles.disclaimer}>
          {disclaimer ||
            t(
              locale,
              'এটি প্রাথমিক এআই সহায়ক পরামর্শ। চূড়ান্ত রোগ নির্ণয় ও চিকিৎসার জন্য নিবন্ধিত পশুচিকিৎসকের পরামর্শ নিন।',
              'AI advisory guidance only. Always consult a verified veterinarian for diagnosis or treatment.',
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
  smallBtn: { flex: 1, minHeight: 42, paddingVertical: 8 },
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
  contextStrip: {
    backgroundColor: colors.surface,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 10,
    gap: 8,
  },
  chipRow: { gap: 6, paddingVertical: 2 },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.background,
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
  emptyTitle: { textAlign: 'center', fontWeight: '600' },
  promptWrap: { gap: 8 },
  promptChip: {
    padding: 12,
    borderRadius: radii.md,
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
  badgeWrap: { alignSelf: 'flex-start' },
  userText: { color: colors.surface, fontSize: 14, lineHeight: 20 },
  aiText: { color: colors.text, fontSize: 14, lineHeight: 20 },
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
  errorBox: {
    padding: 10,
    borderRadius: radii.md,
    backgroundColor: colors.dangerPale,
    color: colors.danger,
    fontSize: 13,
    fontWeight: '600',
  },
  composer: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  input: {
    flex: 1,
    minHeight: 48,
    borderRadius: radii.md,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 12,
    fontSize: 15,
    color: colors.text,
  },
  sendBtn: { minHeight: 48, paddingHorizontal: 16 },
  disclaimer: { fontSize: 11, color: colors.muted, lineHeight: 15 },
});
