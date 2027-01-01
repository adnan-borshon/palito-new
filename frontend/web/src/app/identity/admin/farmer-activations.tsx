'use client';

import { useEffect, useRef, useState } from 'react';
import { farmerPhone } from '@palito/shared/farmer-auth';
import { formatLocaleNumber, t } from '@palito/shared/i18n';
import { api, csrf, IdentityRequestError } from '@/lib/firebase';
import { Badge, WebIcon, toneForStatus } from '@/components/ui';
import { useWorkspaceSession } from '@/features/workspace-session';
import { useAdminReader, type AdminReaders } from './access';

type Activation = {
  id: string;
  displayName: string;
  caseReference: string;
  phoneEnding: string;
  requestedByYou: boolean;
  status: 'PENDING' | 'APPROVED' | 'ACTIVATED' | 'CANCELLED' | 'EXPIRED';
  expiresAt: string;
};

const endpoint = '/staff/farmer-activations';
const pendingEndpoint = '/staff/unlinked-farmers';

export function FarmerActivations({ readers }: { readers: AdminReaders }) {
  const { locale } = useWorkspaceSession();
  const [farmerId, setFarmerId] = useState('');
  const [caseReference, setCaseReference] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [pending, setPending] = useState<
    { id: string; displayName: string; phoneEnding: string }[]
  >([]);
  const [rows, setRows] = useState<Activation[] | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [issued, setIssued] = useState<{
    activationCode: string;
    expiresAt: string;
  } | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const normalizedPhone = farmerPhone(phone);
  const generation = useRef(0);

  useAdminReader(readers, async (signal) => {
    if (inFlight.current) return false;
    if (!rows) return true;
    const version = generation.current;
    const [requests, accounts] = await Promise.all([
      api(endpoint, { signal }),
      api(pendingEndpoint, { signal }),
    ]);
    if (signal.aborted || version !== generation.current) return false;
    setRows(requests);
    setPending(accounts);
    return true;
  });

  useEffect(() => {
    function hide() {
      setIssued(null);
    }
    function visibility() {
      if (document.hidden) hide();
    }
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('pagehide', hide);
    return () => {
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('pagehide', hide);
    };
  }, []);

  useEffect(() => {
    if (!issued) return;
    const timeout = window.setTimeout(() => setIssued(null), 120_000);
    return () => window.clearTimeout(timeout);
  }, [issued]);

  async function refresh() {
    const [requests, accounts] = await Promise.all([
      api(endpoint),
      api(pendingEndpoint),
    ]);
    setRows(requests);
    setPending(accounts);
  }
  async function post(path: string, body: object = {}) {
    return api(path, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-CSRF-Token': await csrf(),
      },
      body: JSON.stringify(body),
    });
  }
  async function act(work: () => Promise<void>) {
    if (inFlight.current || !navigator.onLine) return;
    generation.current++;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    setIssued(null);
    try {
      await work();
    } catch (error) {
      if (
        error instanceof IdentityRequestError &&
        [401, 403].includes(error.status)
      ) {
        setRows(null);
        setPending([]);
        setMessage(
          t(
            locale,
            'আপনার এমএফএ সেশন ও অ্যাকাউন্টের যোগ্যতা যাচাই করুন। অনুমোদনের জন্য ভিন্ন একজন প্রশাসক প্রয়োজন।',
            'Check your MFA session and the account’s eligibility. Requests need a different reviewer.',
          ),
        );
      } else if (error instanceof IdentityRequestError && error.status === 409) {
        setMessage(
          t(
            locale,
            'এই ফোন নম্বরটি ইতিমধ্যে ব্যবহৃত হচ্ছে বা অ্যাক্টিভেশন প্রক্রিয়া সম্পন্ন হয়েছে। রিফ্রেশ করে আবার চেষ্টা করুন।',
            'An account already uses this phone, or this activation was already processed. Refresh before trying again.',
          ),
        );
      } else {
        setMessage(
          t(
            locale,
            'প্রদত্ত তথ্য যাচাই করে আবার চেষ্টা করুন।',
            'Check the entered details and try again.',
          ),
        );
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  const isOpen = expanded || !!rows || !!issued;

  return (
    <section className="space-y-4">
      <button
        type="button"
        aria-expanded={isOpen}
        onClick={() => setExpanded((open) => !open)}
        className="!w-full !justify-between !border-transparent !bg-transparent !px-0 !py-0 !text-left"
      >
        <span className="inline-flex items-center gap-2.5 text-base font-bold text-[#1F2937]">
          <WebIcon name="user" className="h-5 w-5 text-[#15803D]" />
          <span>
            {t(locale, 'খামারি অ্যাকাউন্ট সক্রিয়করণ', 'Farmer account activation')}
          </span>
        </span>
        <Badge tone={rows?.length ? 'brand' : 'neutral'}>
          {rows
            ? t(
                locale,
                `${formatLocaleNumber(rows.length, locale)}টি অনুরোধ`,
                `${rows.length} requests`,
              )
            : isOpen
              ? t(locale, 'লুকান', 'Hide')
              : t(locale, 'পরিচালনা করতে খুলুন', 'Expand to manage')}
        </Badge>
      </button>
      {isOpen && (
      <div className="space-y-5 border-t border-[#E2E8F0] pt-4">
      <p className="text-sm text-[#475569]">
        {t(
          locale,
          'অনুমোদিত সহায়তা প্রক্রিয়ার মাধ্যমে মালিকানা ও নিবন্ধিত ফোন নম্বর যাচাই করুন। দ্বিতীয় একজন প্রশাসককে অনুরোধটি অনুমোদন করতে হবে।',
          'Verify ownership and the registered phone through the approved support process. A second administrator must review the request.',
        )}
      </p>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <fieldset
          className="space-y-3 rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4"
          disabled={busy}
        >
          <legend className="px-1 text-sm font-bold text-[#0F602D]">
            {t(
              locale,
              'যাচাইকৃত খামারির জন্য অ্যাকাউন্ট সংরক্ষণ',
              'Reserve an account for a verified farmer',
            )}
          </legend>
          <label className="block">
            {t(locale, 'খামারির নাম', 'Farmer name')}{' '}
            <input
              value={displayName}
              maxLength={120}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </label>
          <label className="block">
            {t(locale, 'নিবন্ধিত ফোন (+৮৮০)', 'Registered phone (+880)')}{' '}
            <input
              type="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={!displayName.trim() || !normalizedPhone}
            onClick={() =>
              void act(async () => {
                if (
                  !normalizedPhone ||
                  !window.confirm(
                    `Reserve account for ${displayName.trim()} · ${normalizedPhone}?`,
                  )
                )
                  return;
                const account = await post(pendingEndpoint, {
                  displayName: displayName.trim(),
                  phone: normalizedPhone,
                  locale: 'bn',
                });
                setFarmerId(account.id);
                setDisplayName('');
                setPhone('');
                await refresh();
                setMessage(
                  t(
                    locale,
                    'অপেক্ষমাণ অ্যাকাউন্ট তৈরি হয়েছে। অ্যাক্টিভেশন অনুরোধ করতে নিচে থেকে এটি নির্বাচন করুন।',
                    'Pending account created. Use the account ID below to request activation.',
                  ),
                );
              })
            }
          >
            {t(locale, 'খামারি অ্যাকাউন্ট সংরক্ষণ', 'Reserve farmer account')}
          </button>
        </fieldset>

        <fieldset
          className="space-y-3 rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4"
          disabled={busy}
        >
          <legend className="px-1 text-sm font-bold text-[#0F602D]">
            {t(
              locale,
              'অপেক্ষমাণ অ্যাকাউন্টের অ্যাক্টিভেশন অনুরোধ',
              'Request activation for a pending account',
            )}
          </legend>
          {pending.length > 0 && (
            <label className="block">
              {t(locale, 'অপেক্ষমাণ খামারি বাছাই করুন', 'Select pending farmer')}
              <select
                value={
                  pending.some((account) => account.id === farmerId)
                    ? farmerId
                    : ''
                }
                onChange={(e) => setFarmerId(e.target.value)}
              >
                <option value="">
                  {t(locale, 'একটি অপেক্ষমাণ অ্যাকাউন্ট বাছাই করুন', 'Choose a pending account')}
                </option>
                {pending.map((account) => (
                  <option key={account.id} value={account.id}>
                    {account.displayName} ·{' '}
                    {t(
                      locale,
                      `ফোনের শেষাংশ ${account.phoneEnding}`,
                      `Phone ending ${account.phoneEnding}`,
                    )}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label className="block">
            {t(locale, 'খামারি অ্যাকাউন্ট আইডি', 'Farmer account ID')}{' '}
            <input
              value={farmerId}
              maxLength={36}
              onChange={(e) => setFarmerId(e.target.value)}
            />
          </label>
          <label className="block">
            {t(locale, 'সহায়তা কেস নম্বর', 'Support case reference')}{' '}
            <input
              value={caseReference}
              maxLength={64}
              onChange={(e) => setCaseReference(e.target.value)}
            />
          </label>
          <button
            type="button"
            disabled={
              !farmerId.trim() ||
              !/^[A-Za-z0-9._-]{3,64}$/.test(caseReference.trim())
            }
            onClick={() =>
              void act(async () => {
                const selected = pending.find(
                  (account) => account.id === farmerId.trim(),
                );
                const target = selected
                  ? `${selected.displayName} · Phone ending ${selected.phoneEnding}`
                  : farmerId.trim();
                if (
                  !window.confirm(
                    `Request activation for ${target} · Case ${caseReference.trim()}?`,
                  )
                )
                  return;
                await post(endpoint, {
                  userId: farmerId.trim(),
                  caseReference: caseReference.trim(),
                });
                setCaseReference('');
                await refresh();
                setMessage(
                  t(
                    locale,
                    'অ্যাক্টিভেশন অনুরোধ পাঠানো হয়েছে। অন্য একজন প্রশাসক এখন এটি পর্যালোচনা করতে পারবেন।',
                    'Activation requested. A different administrator can now review it.',
                  ),
                );
              })
            }
          >
            {t(locale, 'অ্যাক্টিভেশন অনুরোধ করুন', 'Request farmer activation')}
          </button>
        </fieldset>
      </div>

      <button type="button" disabled={busy} onClick={() => void act(refresh)}>
        {t(locale, 'খামারি অ্যাক্টিভেশন তালিকা আনুন', 'Load farmer activations')}
      </button>

      {rows?.length === 0 && (
        <p className="text-sm text-[#64748B]">
          {t(locale, 'কোনো অ্যাক্টিভেশন অনুরোধ নেই।', 'No activation requests.')}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {rows?.map((row) => (
          <article
            key={row.id}
            className="space-y-3 rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4"
          >
            <div className="flex items-start justify-between gap-2">
              <h3 className="font-bold text-[#1F2937]">{row.displayName}</h3>
              <span aria-hidden="true">
                <Badge tone={toneForStatus(row.status)}>{row.status}</Badge>
              </span>
            </div>
            <p className="text-sm text-[#475569]">
              {row.caseReference} ·{' '}
              {t(
                locale,
                `ফোনের শেষাংশ ${row.phoneEnding}`,
                `Phone ending ${row.phoneEnding}`,
              )}{' '}
              · {row.status}
            </p>
            <div className="flex flex-wrap gap-2">
              {row.status === 'PENDING' && !row.requestedByYou && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      if (
                        !window.confirm(
                          `Approve activation for ${row.displayName} · Phone ending ${row.phoneEnding} · Case ${row.caseReference}?`,
                        )
                      )
                        return;
                      const result = await post(
                        endpoint + '/' + row.id + '/approve',
                      );
                      if (!document.hidden) {
                        setIssued(result);
                        setCopiedCode(false);
                      }
                      setRows(
                        (previous) =>
                          previous?.map((entry) =>
                            entry.id === row.id
                              ? {
                                  ...entry,
                                  status: 'APPROVED',
                                  expiresAt: result.expiresAt,
                                }
                              : entry,
                          ) ?? null,
                      );
                      setMessage(
                        document.hidden
                          ? t(
                              locale,
                              'কোড লুকানো হয়েছে। প্রয়োজনে বাতিল করে পুনরায় ইস্যু করুন।',
                              'Code hidden. Cancel and reissue if required.',
                            )
                          : t(
                              locale,
                              'অ্যাক্টিভেশন অনুমোদিত হয়েছে। যাচাইকৃত খামারির সাথে গোপনে কোডটি শেয়ার করুন।',
                              'Activation approved. Share the code privately with the verified farmer.',
                            ),
                      );
                    })
                  }
                >
                  {t(locale, 'অ্যাক্টিভেশন অনুমোদন', 'Approve farmer activation')}
                </button>
              )}
              {(row.status === 'PENDING' || row.status === 'APPROVED') && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() =>
                    void act(async () => {
                      if (
                        !window.confirm(
                          `Cancel activation for ${row.displayName} · Phone ending ${row.phoneEnding} · Case ${row.caseReference}?`,
                        )
                      )
                        return;
                      await post(endpoint + '/' + row.id + '/cancel');
                      await refresh();
                      setMessage(
                        t(locale, 'অ্যাক্টিভেশন বাতিল করা হয়েছে।', 'Activation cancelled.'),
                      );
                    })
                  }
                >
                  {t(locale, 'অ্যাক্টিভেশন বাতিল', 'Cancel farmer activation')}
                </button>
              )}
            </div>
          </article>
        ))}
      </div>

      {issued && (
        <div className="space-y-2 rounded-[14px] border border-[#D8E9DE] bg-[#EBF4EE]/60 p-4">
          <p className="text-sm text-[#475569]">
            {t(
              locale,
              `এই কোডটি ২ মিনিট পর বা ট্যাব পরিবর্তন করলে লুকানো হবে। মেয়াদ: ${new Date(
                issued.expiresAt,
              ).toLocaleString('en-GB', {
                timeZone: 'Asia/Dhaka',
                dateStyle: 'medium',
                timeStyle: 'short',
              })} ঢাকা সময়।`,
              `This code is hidden after two minutes or when you leave this tab. It expires ${new Date(
                issued.expiresAt,
              ).toLocaleString('en-GB', {
                timeZone: 'Asia/Dhaka',
                dateStyle: 'medium',
                timeStyle: 'short',
              })} Dhaka time.`,
            )}
          </p>
          <label className="block" htmlFor="farmer-activation-code">
            {t(
              locale,
              'একবার ব্যবহারযোগ্য খামারি অ্যাক্টিভেশন কোড',
              'One-time farmer activation code',
            )}
          </label>
          <textarea
            id="farmer-activation-code"
            readOnly
            autoComplete="off"
            spellCheck={false}
            className="font-mono text-xs"
            value={issued.activationCode}
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              className="identity-primary !w-auto"
              onClick={() => {
                if (typeof navigator !== 'undefined' && navigator.clipboard) {
                  void navigator.clipboard
                    .writeText(issued.activationCode)
                    .then(() => {
                      setCopiedCode(true);
                    });
                }
              }}
            >
              {copiedCode
                ? t(locale, 'কোড কপি হয়েছে', 'Copied')
                : t(locale, 'কোড কপি করুন', 'Copy code')}
            </button>
            <button
              type="button"
              onClick={() => {
                setIssued(null);
                setCopiedCode(false);
              }}
            >
              {t(locale, 'অ্যাক্টিভেশন কোড লুকান', 'Hide activation code')}
            </button>
          </div>
        </div>
      )}

      {(busy || message) && (
        <p role="status" className="text-sm font-medium text-[#1F2937]">
          {busy ? t(locale, 'অপেক্ষা করুন…', 'Please wait…') : message}
        </p>
      )}
      </div>
      )}
    </section>
  );
}
