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
import { Dictate, VoiceSpeakButton } from './bangla-voice';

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
  if (!open || !profile || profile.memberships.length > 0) return null;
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
  const voiceEnabled = isFarmer && !!profile.features?.voice;
  const promptInputId = useId();
  const fileInputRef = useRef<HTMLInputElement>(null);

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
        remainingToday: number;
        items: ChatThreadSummary[];
      };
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
    let active = true;
    void fetch('/api/v1/ai/chat/threads', {
      credentials: 'same-origin',
      cache: 'no-store',
    })
      .then((res) =>
        res.ok ? res.json() : Promise.reject(new Error(String(res.status))),
      )
      .then(
        (data: {
          remainingToday: number;
          items: ChatThreadSummary[];
        }) => {
          if (!active) return;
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
            'সহায়ক লোড করা যায়নি। পুনরায় চেষ্টা করুন।',
            'Could not load Farm Assistant. Please try again.',
          ),
        );
      });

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
        if (activeAnimals.length === 1) {
          setSelectedAnimalId(activeAnimals[0]!.id);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, [locale]);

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

  async function handleDirectPhotoUpload(file: File | undefined) {
    if (!file) return;
    if (!['image/jpeg', 'image/png'].includes(file.type)) {
      setError(
        t(
          locale,
          'দয়া করে PNG অথবা JPEG ছবি নির্বাচন করুন।',
          'Please choose a PNG or JPEG photo.',
        ),
      );
      return;
    }
    if (file.size > 1_048_576) {
      setError(
        t(
          locale,
          'ছবির সাইজ ১ এমবি-র কম হতে হবে।',
          'Photo must be smaller than 1 MB.',
        ),
      );
      return;
    }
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
    setUploadingPhoto(true);
    try {
      const token = await csrf();
      const buffer = await file.arrayBuffer();
      const res = await fetch(`/api/v1/animals/${targetAnimalId}/files`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: {
          'Content-Type': file.type,
          'X-CSRF-Token': token,
          'Idempotency-Key': crypto.randomUUID(),
          'X-Upload-Purpose': 'animal-photo',
        },
        body: buffer,
      });
      if (!res.ok) throw new Error(String(res.status));
      const uploaded = (await res.json()) as { id: string };
      setSelectedAnimalId(targetAnimalId);
      setAttachedPhoto({ id: uploaded.id, name: file.name });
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
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  async function sendMessage(textOverride?: string) {
    const text = (textOverride ?? draft).trim();
    if (!text || sending || uploadingPhoto) return;
    setError('');
    setSending(true);
    localMsgSeq.current += 1;
    const photoIdToSend = attachedPhoto?.id;
    const optimisticUser: ChatMessageItem = {
      id: `local-${localMsgSeq.current}`,
      sender: 'USER',
      content: text,
      mediaFileId: photoIdToSend ?? null,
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
          ...(photoIdToSend ? { mediaFileId: photoIdToSend } : {}),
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
              'উত্তর পাঠানো যায়নি। আবার চেষ্টা করুন।',
              'Could not send message. Please retry.',
            ),
        );
      }
      const data = (await res.json()) as {
        threadId: string;
        remainingToday: number;
        suggestedActions: string[];
        disclaimer: string;
        assistantMessage: ChatMessageItem;
      };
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
      void refreshThreads();
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== optimisticUser.id));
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
      title={t(locale, 'পালিতো খামার সহায়ক', 'Palito Farm Assistant')}
      subtitle={t(
        locale,
        'পশুর লক্ষণ, টিকা, খাবার বা ছবি দিয়ে সহজ পরামর্শ পান',
        'Simple guidance for animal symptoms, vaccines, nutrition & photos',
      )}
      maxWidth="max-w-2xl"
    >
      <div className="space-y-3.5">
        {/* Clean Animal Chips + History/New Chat */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5">
            {animals.length > 0 && (
              <>
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => {
                    setSelectedAnimalId('');
                    setAttachedPhoto(null);
                  }}
                  className={`min-h-9 rounded-full border px-3 text-xs font-semibold cursor-pointer transition-colors ${
                    !selectedAnimalId
                      ? 'border-[#15803D] bg-[#15803D] text-white'
                      : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                  }`}
                >
                  {t(locale, 'সাধারণ প্রশ্ন', 'General')}
                </button>
                {animals.map((a) => {
                  const selected = selectedAnimalId === a.id;
                  return (
                    <button
                      key={a.id}
                      type="button"
                      disabled={sending}
                      onClick={() => {
                        setSelectedAnimalId(a.id);
                        setAttachedPhoto(null);
                      }}
                      className={`inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-xs font-semibold cursor-pointer transition-colors ${
                        selected
                          ? 'border-[#15803D] bg-[#EBF4EE] text-[#0A401E]'
                          : 'border-[#E2E8F0] bg-white text-[#475569] hover:bg-[#F8FAFC]'
                      }`}
                    >
                      <WebIcon name="paw" className="h-3.5 w-3.5 text-[#15803D]" />
                      <span>
                        {a.name} · {a.tag} ({localizeText(a.species, locale)})
                      </span>
                    </button>
                  );
                })}
              </>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <Button
              variant="outline"
              size="sm"
              className="min-h-9 bg-white"
              onClick={() => setShowHistory((v) => !v)}
            >
              {t(
                locale,
                `আগের আলাপ (${formatLocaleNumber(threads.length, locale)})`,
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
              {t(locale, 'নতুন', 'New')}
            </Button>
          </div>
        </div>

        {/* Thread History Picker */}
        {showHistory && (
          <div className="rounded-[12px] border border-[#E2E8F0] bg-[#F8FAFC] p-3 space-y-2 max-h-44 overflow-y-auto">
            {loadingThreads ? (
              <p className="text-xs text-[#64748B]">
                {t(locale, 'ইতিহাস লোড হচ্ছে…', 'Loading conversations…')}
              </p>
            ) : threads.length === 0 ? (
              <p className="text-xs text-[#64748B]">
                {t(
                  locale,
                  'এখনও কোনো আলাপ সংরক্ষিত নেই।',
                  'No saved conversations yet.',
                )}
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

        {/* Chat Feed */}
        <div
          aria-live="polite"
          className="rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC] p-4 space-y-3 min-h-[250px] max-h-[380px] overflow-y-auto"
        >
          {messages.length === 0 ? (
            <div className="space-y-3.5 py-5 text-center">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#EBF4EE] text-[#15803D]">
                <WebIcon name="sparkles" className="h-5 w-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-bold text-[#1F2937]">
                  {t(
                    locale,
                    'কীভাবে সাহায্য করতে পারি?',
                    'How can I help your farm today?',
                  )}
                </p>
                <p className="text-xs text-[#64748B]">
                  {t(
                    locale,
                    'নিচের যেকোনো বিষয়ে চাপ দিন, অথবা বাংলায় / বাংলিশে প্রশ্ন লিখুন বা ছবি যুক্ত করুন',
                    'Tap a common topic below, type your question, speak, or attach a photo',
                  )}
                </p>
              </div>
              <div className="flex flex-wrap justify-center gap-2 pt-1">
                {quickPrompts.map((item) => (
                  <button
                    key={item.label}
                    type="button"
                    disabled={sending}
                    onClick={() => void sendMessage(item.prompt)}
                    className="rounded-full border border-[#D8E9DE] bg-white px-3.5 py-2 text-xs font-semibold text-[#0F602D] hover:bg-[#EBF4EE] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {item.label}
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
                    className={`max-w-[90%] rounded-[14px] px-3.5 py-2.5 text-sm leading-relaxed whitespace-pre-wrap break-words ${
                      isUser
                        ? 'bg-[#15803D] text-white'
                        : 'border border-[#E2E8F0] bg-white text-[#1F2937] shadow-2xs'
                    }`}
                  >
                    {!isUser && (
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <div>{urgencyBadge(msg.urgency)}</div>
                        {voiceEnabled && (
                          <VoiceSpeakButton
                            id={`ai-msg-${msg.id}`}
                            textBn={msg.content}
                            textEn={msg.content}
                            locale={locale}
                            variant="icon"
                          />
                        )}
                      </div>
                    )}
                    <div>{msg.content}</div>
                    {isUser && msg.mediaFileId && (
                      <div className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px]">
                        <WebIcon name="camera" className="h-3 w-3" />
                        <span>
                          {t(locale, 'ছবি সংযুক্ত', 'Photo attached')}
                        </span>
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
                              className={`rounded-[8px] border px-2.5 py-1.5 text-xs font-semibold cursor-pointer transition-colors ${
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
              <WebIcon
                name="clock"
                className="h-3.5 w-3.5 animate-spin text-[#15803D]"
              />
              <span>
                {t(locale, 'পরামর্শ তৈরি হচ্ছে…', 'Preparing guidance…')}
              </span>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Attached Photo Preview Chip */}
        {attachedPhoto && (
          <div className="inline-flex items-center gap-2 rounded-full border border-[#D8E9DE] bg-[#EBF4EE] px-3 py-1 text-xs font-semibold text-[#0A401E]">
            <WebIcon name="camera" className="h-3.5 w-3.5 text-[#15803D]" />
            <span className="max-w-[200px] truncate">{attachedPhoto.name}</span>
            <button
              type="button"
              aria-label={t(locale, 'ছবি সরান', 'Remove photo')}
              onClick={() => setAttachedPhoto(null)}
              className="rounded-full p-0.5 hover:bg-white/70 cursor-pointer"
            >
              <WebIcon name="close" className="h-3.5 w-3.5" />
            </button>
          </div>
        )}

        {error && (
          <div
            role="alert"
            className="rounded-[12px] border border-[#FECDD3] bg-[#FFF1F2] px-3.5 py-2.5 text-xs font-semibold text-[#BE123C]"
          >
            {error}
          </div>
        )}

        {!error && voiceStatus && (
          <div
            role="status"
            aria-live="polite"
            className="text-xs font-medium text-[#475569] px-1"
          >
            {voiceStatus}
          </div>
        )}

        {/* Effortless Composer Bar: Photo + Mic + Input + Send */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage();
          }}
          className="flex items-center gap-2"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg"
            className="hidden"
            onChange={(e) => void handleDirectPhotoUpload(e.target.files?.[0])}
          />
          {animals.length > 0 && (
            <button
              type="button"
              disabled={sending || uploadingPhoto || remainingToday <= 0}
              aria-label={t(locale, 'ছবি যুক্ত করুন', 'Attach animal photo')}
              title={t(locale, 'পশুর ছবি দিন (PNG/JPEG)', 'Attach animal photo')}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-[12px] border border-[#CBD5E1] bg-white text-[#0F602D] hover:border-[#15803D] hover:bg-[#EBF4EE] cursor-pointer disabled:opacity-50"
            >
              <WebIcon
                name={uploadingPhoto ? 'clock' : 'camera'}
                className={`h-4 w-4 ${uploadingPhoto ? 'animate-spin' : ''}`}
              />
            </button>
          )}
          {voiceEnabled && (
            <Dictate
              compact
              numeric={false}
              fieldKind="ai_chat"
              locale={locale}
              label={t(locale, 'কণ্ঠে প্রশ্ন বলুন', 'Speak your question')}
              onStatus={setVoiceStatus}
              onValue={(text) =>
                setDraft((prev) => (prev ? `${prev} ${text}` : text))
              }
            />
          )}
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
              'লক্ষণ লিখুন (যেমন: গরুর জ্বর হয়েছে)…',
              'Type symptoms or ask a question…',
            )}
            className="flex-1 min-w-0 min-h-11 rounded-[12px] border border-[#CBD5E1] bg-white px-3.5 text-sm text-[#1F2937] focus:border-[#15803D] focus:outline-none"
          />
          <Button
            type="submit"
            variant="primary"
            className="min-h-11 shrink-0"
            disabled={
              sending || uploadingPhoto || !draft.trim() || remainingToday <= 0
            }
          >
            {sending
              ? t(locale, '…', '…')
              : t(locale, 'পাঠান', 'Send')}
          </Button>
        </form>

        <p className="text-[11px] leading-relaxed text-[#64748B]">
          {disclaimer ||
            t(
              locale,
              'এটি প্রাথমিক সহায়ক পরামর্শ। চূড়ান্ত রোগ নির্ণয় ও চিকিৎসার জন্য নিবন্ধিত পশুচিকিৎসকের পরামর্শ নিন।',
              'Preliminary guidance only. Always consult a verified veterinarian for diagnosis or treatment.',
            )}
        </p>
      </div>
    </ModalDialog>
  );
}
