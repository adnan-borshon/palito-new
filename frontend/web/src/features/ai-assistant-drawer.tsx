'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  formatLocaleNumber,
  localizeText,
  t,
  type UiLocale,
} from '@palito/shared/i18n';
import type { Profile } from '@palito/shared/profile';
import { resolveLiveRoleMeta } from '@palito/shared/workspace-presentation';
import { Badge, Button, ModalDialog, WebIcon } from '@/components/ui';
import { csrf } from '@/lib/csrf';

interface ChatThreadSummary {
  id: string;
  animalId: string | null;
  animal?: { id: string; name: string; tag: string; species: string } | null;
  roleContext: string;
  locale: string;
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

export function AiAssistantDrawer({
  open,
  onClose,
  profile,
  locale,
}: {
  open: boolean;
  onClose: () => void;
  profile: Profile | null;
  locale: UiLocale;
}) {
  if (!open || !profile) return null;
  return (
    <AiAssistantDrawerInner
      onClose={onClose}
      profile={profile}
      locale={locale}
    />
  );
}

function AiAssistantDrawerInner({
  onClose,
  profile,
  locale,
}: {
  onClose: () => void;
  profile: Profile;
  locale: UiLocale;
}) {
  const router = useRouter();
  const roleMeta = resolveLiveRoleMeta(profile);
  const isFarmer = roleMeta.key === 'farmer';
  const promptInputId = useId();
  const animalSelectId = useId();
  const photoSelectId = useId();

  const [threads, setThreads] = useState<ChatThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>([]);
  const [provider, setProvider] = useState<string>(
    profile.features?.aiProvider === 'gemini' ? 'gemini' : 'local-grounded',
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
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const [showHistory, setShowHistory] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const localMsgSeq = useRef(0);

  const refreshThreads = useCallback(async () => {
    try {
      const res = await fetch('/api/v1/ai/chat/threads', {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as {
        provider: string;
        model: string;
        dailyLimit: number;
        remainingToday: number;
        items: ChatThreadSummary[];
      };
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
    let active = true;
    void fetch('/api/v1/ai/chat/threads', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : Promise.reject(new Error(String(res.status)))))
      .then(
        (data: {
          provider: string;
          model: string;
          dailyLimit: number;
          remainingToday: number;
          items: ChatThreadSummary[];
        }) => {
          if (!active) return;
          setProvider(data.provider);
          setModelName(data.model);
          setDailyLimit(data.dailyLimit);
          setRemainingToday(data.remainingToday);
          setThreads(data.items ?? []);
          setLoadingThreads(false);
        },
      )
      .catch(() => {
        if (!active) return;
        setLoadingThreads(false);
        setError(
          t(
            locale,
            'এআই সহায়ক লোড করা যায়নি। পুনরায় চেষ্টা করুন।',
            'Could not load AI Assistant. Please try again.',
          ),
        );
      });

    if (isFarmer) {
      void fetch('/api/v1/animals?limit=25', {
        credentials: 'same-origin',
        cache: 'no-store',
      })
        .then((res) => (res.ok ? res.json() : { items: [] }))
        .then((page: { items?: AnimalOption[] }) => {
          if (!active) return;
          const activeAnimals = (page.items ?? []).filter(
            (a) => a.status === 'ACTIVE',
          );
          setAnimals(activeAnimals);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, [isFarmer, locale]);

  useEffect(() => {
    if (!selectedAnimalId) return;
    let active = true;
    void fetch(`/api/v1/animals/${selectedAnimalId}/files?limit=20`, {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((res) => (res.ok ? res.json() : { items: [] }))
      .then((page: { items?: AnimalPhotoOption[] }) => {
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
  }, [selectedAnimalId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, sending]);

  async function openThread(threadId: string) {
    setError('');
    setShowHistory(false);
    try {
      const res = await fetch(`/api/v1/ai/chat/threads/${threadId}`, {
        credentials: 'same-origin',
        cache: 'no-store',
      });
      if (!res.ok) throw new Error(String(res.status));
      const data = (await res.json()) as {
        id: string;
        animalId: string | null;
        messages: ChatMessageItem[];
      };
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
    localMsgSeq.current += 1;
    const optimisticUser: ChatMessageItem = {
      id: `local-${localMsgSeq.current}`,
      sender: 'USER',
      content: text,
      mediaFileId: selectedPhotoId || null,
      createdAt: '',
    };
    setMessages((prev) => [...prev, optimisticUser]);
    setDraft('');

    try {
      const token = await csrf();
      const res = await fetch('/api/v1/ai/chat/messages', {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': 'application/json',
          'X-CSRF-Token': token,
        },
        body: JSON.stringify({
          ...(activeThreadId ? { threadId: activeThreadId } : {}),
          ...(selectedAnimalId ? { animalId: selectedAnimalId } : {}),
          ...(selectedPhotoId ? { mediaFileId: selectedPhotoId } : {}),
          message: text,
          locale,
        }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => null)) as {
          message?: string;
        } | null;
        throw new Error(
          body?.message ??
            t(
              locale,
              'এআই উত্তর পাঠানো যায়নি। আবার চেষ্টা করুন।',
              'Could not send message. Please retry.',
            ),
        );
      }
      const data = (await res.json()) as {
        threadId: string;
        provider: string;
        model: string;
        remainingToday: number;
        suggestedActions: string[];
        disclaimer: string;
        assistantMessage: ChatMessageItem;
      };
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
      void refreshThreads();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
      setDraft(text);
      setError(
        err instanceof Error
          ? err.message
          : t(
              locale,
              'এআই উত্তর পাওয়া যায়নি।',
              'Failed to get AI response.',
            ),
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
          'আমার গরুর হালকা জ্বর ও খাওয়া কম — প্রাথমিক কী করণীয়?',
          'My cow has a mild fever and low appetite — what initial steps should I take?',
        ),
        t(
          locale,
          'গবাদি পশুর জরুরি টিকার সময়সূচী বুঝিয়ে দিন',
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
          'আজকের অগ্রাধিকারমূলক কাজের চেকলিস্ট সাজিয়ে দিন',
          'Summarize my role workflow checklist and priorities',
        ),
        t(
          locale,
          'জরুরি ট্রায়াজ ও রেফারেল ধাপগুলো কী কী?',
          'What are the urgent triage and referral steps?',
        ),
      ];

  const urgencyBadge = (urgency?: string | null) => {
    if (urgency === 'urgent_vet') {
      return (
        <Badge tone="danger">
          {t(locale, 'জরুরি পশুচিকিৎসক প্রয়োজন', 'Urgent Vet Needed')}
        </Badge>
      );
    }
    if (urgency === 'consult_vet') {
      return (
        <Badge tone="warning">
          {t(locale, 'পশুচিকিৎসকের পরামর্শ নিন', 'Consult a Vet')}
        </Badge>
      );
    }
    if (urgency === 'routine') {
      return (
        <Badge tone="success">
          {t(locale, 'সাধারণ পরিচর্যা পরামর্শ', 'Routine Guidance')}
        </Badge>
      );
    }
    return null;
  };

  const actionLabel = (action: string) => {
    switch (action) {
      case 'urgent_visit':
        return t(locale, 'জরুরি ভিজিট খুলুন', 'Open Urgent Visit');
      case 'book_vet':
        return t(locale, 'পশুচিকিৎসক বুক করুন', 'Book a Vet Visit');
      case 'vaccine_check':
        return t(locale, 'টিকা তালিকা দেখুন', 'View Vaccines');
      case 'finance_quote':
        return t(locale, 'ঋণ কোট দেখুন', 'Check Loan Quote');
      case 'insurance_claim':
        return t(locale, 'বীমা ও দাবি খুলুন', 'Open Insurance & Claims');
      default:
        return action;
    }
  };

  return (
    <ModalDialog
      open
      onClose={onClose}
      title={t(locale, 'পালিতো এআই সহায়ক', 'Palito AI Assistant')}
      subtitle={t(
        locale,
        'পশুস্বাস্থ্য পর্যবেক্ষণ, ছবি বিশ্লেষণ ও খামার সহায়তার জন্য জেমিনি এআই',
        'Gemini-powered livestock guidance, photo triage & farm Q&A',
      )}
      maxWidth="max-w-3xl"
    >
      <div className="space-y-4">
        {/* Status & Controls Bar */}
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/60 px-3.5 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Badge tone={provider === 'gemini' ? 'success' : 'info'}>
              <WebIcon name="activity" className="h-3.5 w-3.5" />
              {provider === 'gemini'
                ? `Gemini AI · ${modelName}`
                : t(locale, 'স্থানীয় গ্রাউন্ডেড মোড', 'Local Grounded Mode')}
            </Badge>
            <span className="font-medium text-[#334155] tabular-nums">
              {t(
                locale,
                `আজ বাকি: ${formatLocaleNumber(remainingToday, locale)} / ${formatLocaleNumber(dailyLimit, locale)}`,
                `Remaining today: ${remainingToday} / ${dailyLimit}`,
              )}
            </span>
          </div>
          <div className="flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              className="min-h-9 bg-white"
              onClick={() => setShowHistory((v) => !v)}
            >
              {t(
                locale,
                `ইতিহাস (${formatLocaleNumber(threads.length, locale)})`,
                `History (${threads.length})`,
              )}
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon="plus"
              className="min-h-9"
              onClick={startNewChat}
            >
              {t(locale, 'নতুন আলাপ', 'New chat')}
            </Button>
          </div>
        </div>

        {/* Thread History Picker */}
        {showHistory && (
          <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2 max-h-48 overflow-y-auto">
            {loadingThreads ? (
              <p className="text-xs text-[#64748B]">
                {t(locale, 'ইতিহাস লোড হচ্ছে…', 'Loading conversations…')}
              </p>
            ) : threads.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                {t(locale, 'এখনও কোনো আলাপ সংরক্ষিত নেই।', 'No saved conversations yet.')}
              </p>
            ) : (
              threads.map((thread) => (
                <button
                  key={thread.id}
                  type="button"
                  onClick={() => void openThread(thread.id)}
                  className={`w-full text-left rounded-[10px] border px-3 py-2 text-xs transition-colors cursor-pointer ${
                    activeThreadId === thread.id
                      ? 'border-[#15803D] bg-[#EBF4EE] text-[#0A401E] font-semibold'
                      : 'border-[#E2E8F0] bg-white text-[#334155] hover:bg-[#F1F5F9]'
                  }`}
                >
                  <div className="truncate font-semibold">{thread.title}</div>
                  {thread.animal && (
                    <div className="text-[11px] text-[#64748B] truncate mt-0.5">
                      {thread.animal.name} · {thread.animal.tag}
                    </div>
                  )}
                </button>
              ))
            )}
          </div>
        )}

        {/* Animal & Photo Context Selector (Farmers) */}
        {isFarmer && animals.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3">
            <div>
              <label
                htmlFor={animalSelectId}
                className="block text-xs font-semibold text-[#334155] mb-1"
              >
                {t(locale, 'পশুর তথ্য যুক্ত করুন (ঐচ্ছিক)', 'Ground with Animal Passport (optional)')}
              </label>
              <select
                id={animalSelectId}
                value={selectedAnimalId}
                disabled={sending}
                onChange={(e) => {
                  const next = e.target.value;
                  setSelectedAnimalId(next);
                  if (!next) {
                    setAnimalPhotos([]);
                    setSelectedPhotoId('');
                  }
                }}
                className="w-full min-h-10 rounded-[10px] border border-[#CBD5E1] bg-white px-3 text-xs text-[#1F2937]"
              >
                <option value="">
                  {t(locale, 'সাধারণ খামার প্রশ্ন', 'General farm question')}
                </option>
                {animals.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} · {a.tag} ({localizeText(a.species, locale)})
                  </option>
                ))}
              </select>
            </div>

            {selectedAnimalId && (
              <div>
                <label
                  htmlFor={photoSelectId}
                  className="block text-xs font-semibold text-[#334155] mb-1"
                >
                  {t(
                    locale,
                    'ছবি বিশ্লেষণ যুক্ত করুন (ঐচ্ছিক)',
                    'Attach Animal Photo for AI Vision (optional)',
                  )}
                </label>
                <select
                  id={photoSelectId}
                  value={selectedPhotoId}
                  disabled={sending || animalPhotos.length === 0}
                  onChange={(e) => setSelectedPhotoId(e.target.value)}
                  className="w-full min-h-10 rounded-[10px] border border-[#CBD5E1] bg-white px-3 text-xs text-[#1F2937] disabled:opacity-60"
                >
                  <option value="">
                    {animalPhotos.length === 0
                      ? t(locale, 'এই পশুর কোনো আপলোড ছবি নেই', 'No uploaded photos for this animal')
                      : t(locale, 'ছবি ছাড়াই প্রশ্ন করুন', 'No photo attached')}
                  </option>
                  {animalPhotos.map((photo, idx) => (
                    <option key={photo.id} value={photo.id}>
                      {t(
                        locale,
                        `ছবি #${formatLocaleNumber(idx + 1, locale)} (${photo.createdAt.slice(0, 10)})`,
                        `Photo #${idx + 1} (${photo.createdAt.slice(0, 10)})`,
                      )}
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>
        )}

        {/* Chat Feed */}
        <div
          aria-live="polite"
          className="rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3 min-h-[240px] max-h-[380px] overflow-y-auto"
        >
          {messages.length === 0 ? (
            <div className="space-y-3 py-4 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-[#EBF4EE] text-[#15803D]">
                <WebIcon name="stethoscope" className="h-5 w-5" />
              </div>
              <p className="text-sm font-semibold text-[#1F2937]">
                {t(
                  locale,
                  'আপনার খামার বা পশুস্বাস্থ্য সম্পর্কে যেকোনো প্রশ্ন করুন',
                  'Ask anything about your livestock, herd health, or Palito workflows',
                )}
              </p>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(prompt)}
                    className="rounded-full border border-[#D8E9DE] bg-white px-3 py-1.5 text-xs font-medium text-[#0F602D] hover:bg-[#EBF4EE] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.sender === 'USER';
              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-[14px] px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-[#15803D] text-white'
                        : 'border border-[#E2E8F0] bg-white text-[#1F2937] shadow-2xs'
                    }`}
                  >
                    {!isUser && msg.urgency && (
                      <div className="mb-2">{urgencyBadge(msg.urgency)}</div>
                    )}
                    <div>{msg.content}</div>
                    {isUser && msg.mediaFileId && (
                      <div className="mt-1.5 text-[11px] opacity-90">
                        {t(locale, 'সংযুক্ত পশুর ছবি বিশ্লেষণের জন্য পাঠানো হয়েছে', 'Attached animal photo for visual analysis')}
                      </div>
                    )}
                    {!isUser &&
                      msg.suggestedActions &&
                      msg.suggestedActions.length > 0 && (
                        <div className="mt-3 flex flex-wrap gap-1.5 border-t border-[#F1F5F9] pt-2.5">
                          {msg.suggestedActions.map((act) => (
                            <button
                              key={act}
                              type="button"
                              onClick={() => handleSuggestedAction(act)}
                              className={`rounded-[8px] border px-2.5 py-1 text-xs font-semibold cursor-pointer transition-colors ${
                                act === 'urgent_visit'
                                  ? 'border-[#FECDD3] bg-[#FFF1F2] text-[#BE123C] hover:bg-[#FFE4E6]'
                                  : 'border-[#D8E9DE] bg-[#EBF4EE] text-[#0F602D] hover:bg-[#DCFCE7]'
                              }`}
                            >
                              {actionLabel(act)}
                            </button>
                          ))}
                        </div>
                      )}
                  </div>
                </div>
              );
            })
          )}
          {sending && (
            <div className="flex items-center gap-2 text-xs font-medium text-[#64748B]">
              <WebIcon name="clock" className="h-3.5 w-3.5 animate-spin text-[#15803D]" />
              <span>
                {t(locale, 'এআই বিশ্লেষণ করছে…', 'Analyzing with AI…')}
              </span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5 text-xs font-semibold text-[#BE123C]"
          >
            {error}
          </div>
        )}

        {/* Composer Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex flex-col sm:flex-row gap-2"
        >
          <label htmlFor={promptInputId} className="sr-only">
            {t(locale, 'আপনার প্রশ্ন লিখুন', 'Type your question')}
          </label>
          <input
            id={promptInputId}
            type="text"
            value={draft}
            disabled={sending || remainingToday <= 0}
            maxLength={2000}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={t(
              locale,
              'পশুর লক্ষণ, টিকা, খাবার বা খামার সম্পর্কে প্রশ্ন লিখুন…',
              'Ask about animal symptoms, vaccines, nutrition, or workflows…',
            )}
            className="flex-1 min-h-11 rounded-[12px] border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#1F2937] focus:border-[#15803D] focus:outline-none"
          />
          <Button
            type="submit"
            variant="primary"
            className="min-h-11 shrink-0"
            disabled={sending || !draft.trim() || remainingToday <= 0}
          >
            {sending
              ? t(locale, 'পাঠানো হচ্ছে…', 'Sending…')
              : t(locale, 'জিজ্ঞাসা করুন', 'Ask AI')}
          </Button>
        </form>

        <p className="text-[11px] leading-relaxed text-[#64748B]">
          {disclaimer ||
            t(
              locale,
              'এটি প্রাথমিক এআই সহায়ক পরামর্শ। চূড়ান্ত রোগ নির্ণয়, চিকিৎসা বা আর্থিক অনুমোদনের জন্য নিবন্ধিত বিশেষজ্ঞের পরামর্শ নিন।',
              'AI advisory guidance only. Always consult a verified veterinarian or officer for medical or financial decisions.',
            )}
        </p>
      </div>
    </ModalDialog>
  );
}
