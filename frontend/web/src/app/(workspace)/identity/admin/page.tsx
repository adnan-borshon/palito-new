'use client';

import { useEffect, useRef, useState } from 'react';
import { api, csrf, IdentityRequestError } from '@/lib/firebase';
import { Badge, KpiCard, WebIcon, toneForStatus } from '@/components/ui';
import { formatLocaleNumber, t } from '@palito/shared/i18n';
import { useWorkspaceSession } from '@/features/workspace-session';
import { FarmerActivations } from '@/app/identity/admin/farmer-activations';
import {
  AdminAccess,
  useAdminReader,
  type AdminReaders,
} from '@/app/identity/admin/access';

type Organization = {
  id: string;
  name: string;
  kind: 'PLATFORM' | 'BANK' | 'INSURER' | 'CLINIC';
};
type Member = {
  id: string;
  role: string;
  status: string;
  user: {
    id: string;
    displayName: string;
    status: string;
    vetCredential?: { status: string; registrationNumber: string } | null;
  };
};
type Recovery = {
  id: string;
  kind: string;
  user: { displayName: string; emailNormalized: string | null };
};

const roles = {
  PLATFORM: 'ADMIN',
  BANK: 'BANK_STAFF',
  INSURER: 'INSURER_STAFF',
  CLINIC: 'VET',
} as const;

export default function IdentityAdministration() {
  return <AdminAccess>{(readers) => <AdministrationForms readers={readers} />}</AdminAccess>;
}

function AdministrationForms({ readers }: { readers: AdminReaders }) {
  const session = useWorkspaceSession();
  const locale = session.locale;
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [org, setOrg] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Exclude<Organization['kind'], 'PLATFORM'>>('CLINIC');
  const [staff, setStaff] = useState<{ organizationId: string; members: Member[] } | null>(
    null,
  );
  const [queue, setQueue] = useState<Recovery[] | null>(null);
  const [showRecovery, setShowRecovery] = useState(false);
  const [token, setToken] = useState('');
  const [copiedToken, setCopiedToken] = useState(false);
  const [staffQuery, setStaffQuery] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const loaded = queue !== null;
  const selected = orgs.find((organization) => organization.id === org);
  const members = staff?.organizationId === selected?.id ? staff?.members : undefined;
  const filteredMembers = members?.filter((member) => {
    const q = staffQuery.trim().toLowerCase();
    if (!q) return true;
    return `${member.user.displayName} ${member.role} ${member.status} ${member.user.status} ${member.user.vetCredential?.registrationNumber ?? ''}`
      .toLowerCase()
      .includes(q);
  });
  const generation = useRef(0);

  useAdminReader(readers, async (signal) => {
    if (inFlight.current) return false;
    if (queue === null) return true;
    const version = generation.current;
    const [organizations, recovery, roster]: [
      Organization[],
      Recovery[],
      Member[] | undefined,
    ] = await Promise.all([
      api('/staff/organizations', { signal }),
      api('/staff/recovery-requests', { signal }),
      members && org
        ? api(`/staff/organizations/${org}/memberships`, { signal })
        : undefined,
    ]);
    if (signal.aborted || version !== generation.current) return false;
    setOrgs(organizations);
    setQueue(recovery);
    if (org && !organizations.some((row) => row.id === org)) {
      setOrg('');
      setStaff(null);
      setEmail('');
      setToken('');
    } else if (roster) setStaff({ organizationId: org, members: roster });
    return true;
  });

  useEffect(() => {
    function hide() {
      setToken('');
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
    if (!token) return;
    const timeout = window.setTimeout(() => setToken(''), 120_000);
    return () => window.clearTimeout(timeout);
  }, [token]);

  async function post(path: string, body: object) {
    return api(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': await csrf() },
      body: JSON.stringify(body),
    });
  }

  async function act(work: () => Promise<void>) {
    if (inFlight.current || !navigator.onLine) return;
    generation.current++;
    inFlight.current = true;
    setBusy(true);
    setMessage('');
    setToken('');
    try {
      await work();
    } catch (error) {
      if (error instanceof IdentityRequestError && [401, 403].includes(error.status)) {
        setStaff(null);
        setQueue(null);
        setOrgs([]);
        setOrg('');
        setMessage(
          t(
            locale,
            'আবার সাইন ইন করুন। প্রশাসক অ্যাকাউন্ট ও এমএফএ যাচাই প্রয়োজন।',
            'Sign in again with your administrator account and MFA.',
          ),
        );
      } else {
        setMessage(
          t(
            locale,
            'কাজটি সম্পন্ন হয়নি। সর্বশেষ তথ্য লোড করে আবার চেষ্টা করুন।',
            'The request failed. Reload the latest records and try again.',
          ),
        );
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function loadStaff(organizationId: string) {
    setStaff(null);
    const loadedMembers: Member[] = await api(
      `/staff/organizations/${organizationId}/memberships`,
    );
    setStaff({ organizationId, members: loadedMembers });
  }

  async function refresh() {
    const [organizations, recovery]: [Organization[], Recovery[]] = await Promise.all([
      api('/staff/organizations'),
      api('/staff/recovery-requests'),
    ]);
    setOrgs(organizations);
    setQueue(recovery);
    if (organizations.some((organization) => organization.id === org)) await loadStaff(org);
    else {
      setOrg('');
      setStaff(null);
    }
  }

  function updateMember(action: string, member: Member, path: string, body: object) {
    if (
      busy ||
      !selected ||
      staff?.organizationId !== selected.id ||
      !members?.includes(member)
    )
      return;
    if (!window.confirm(`${action}\n${member.user.displayName} · ${selected.name}`)) return;
    void act(async () => {
      await post(path, body);
      await loadStaff(selected.id);
      setMessage(t(locale, 'পরিবর্তন সংরক্ষিত হয়েছে।', 'Change saved.'));
    });
  }

  return (
    <div className="identity-admin identity-controls space-y-6">
      <div className="rounded-[18px] border border-[#CCE0DB] bg-[#EDF5F3]/75 p-5 sm:p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-xl sm:text-2xl font-bold text-[#0C302A]">
            {t(locale, 'স্টাফ ও অ্যাক্সেস প্রশাসন', 'Staff & Access Administration')}
          </h1>
          <p className="text-xs sm:text-sm text-[#13483F]">
            {t(
              locale,
              'প্রতিষ্ঠান অনুমোদন, স্টাফ আমন্ত্রণ, চিকিৎসক সনদ যাচাই, পুনরুদ্ধার এবং খামারি অ্যাক্টিভেশন পরিচালনা করুন।',
              'Manage approved organizations, staff invitations, vet credentials, recovery reviews, and farmer activations.',
            )}
          </p>
        </div>
        <button
          type="button"
          className="identity-primary !w-auto"
          disabled={busy}
          onClick={() => void act(refresh)}
        >
          <WebIcon name="refresh" className="h-4 w-4 shrink-0" />
          {t(
            locale,
            'সংস্থা ও পর্যালোচনা তালিকা আনুন',
            'Load organizations and review queue',
          )}
        </button>
      </div>

      <section
        data-kpi-strip=""
        aria-label={t(locale, 'প্রশাসন সারসংক্ষেপ', 'Identity governance overview')}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3"
      >
        <KpiCard
          label={t(locale, 'অনুমোদিত সংস্থা', 'Organizations')}
          value={loaded ? formatLocaleNumber(orgs.length, locale) : '—'}
          hint={loaded ? undefined : t(locale, 'তথ্য আনতে উপরে ক্লিক করুন', 'Click load above')}
          icon="landmark"
          tone="brand"
        />
        <KpiCard
          label={t(locale, 'লোডকৃত স্টাফ', 'Loaded Staff')}
          value={members ? formatLocaleNumber(members.length, locale) : '—'}
          hint={selected ? selected.name : t(locale, 'একটি সংস্থা বাছাই করুন', 'Choose an organization')}
          icon="users"
          tone="info"
        />
        <KpiCard
          label={t(locale, 'পুনরুদ্ধার অনুরোধ', 'Recovery Queue')}
          value={loaded ? formatLocaleNumber(queue?.length ?? 0, locale) : '—'}
          hint={loaded ? undefined : t(locale, 'তথ্য আনতে উপরে ক্লিক করুন', 'Click load above')}
          icon="shield-alert"
          tone={(queue?.length ?? 0) > 0 ? 'warning' : 'success'}
        />
        <KpiCard
          label={t(locale, 'নিরাপত্তা স্তর', 'Access Mode')}
          value={t(locale, 'এমএফএ যাচাইকৃত', 'MFA Verified')}
          icon="shield-check"
          tone="success"
        />
      </section>

      {(busy || message) && (
        <p
          role="status"
          className="rounded-[12px] border border-[#CCE0DB] bg-white px-4 py-3 text-sm font-medium text-[#17211F] shadow-2xs"
        >
          {busy ? t(locale, 'অপেক্ষা করুন…', 'Please wait…') : message}
        </p>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim() || !window.confirm(`Approve ${kind} · ${name.trim()}?`))
              return;
            void act(async () => {
              await post('/staff/organizations', { name: name.trim(), kind });
              setName('');
              await refresh();
              setMessage(t(locale, 'প্রতিষ্ঠান অনুমোদিত হয়েছে।', 'Organization approved.'));
            });
          }}
        >
          <div className="flex items-center gap-2.5 border-b border-[#DDE3E1] pb-3">
            <WebIcon name="landmark" className="h-5 w-5 text-[#1B5E52]" />
            <h2 className="text-lg font-bold text-[#17211F]">
              {t(locale, 'নতুন প্রতিষ্ঠান অনুমোদন', 'Approve an organization')}
            </h2>
          </div>
          <label className="block">
            {t(locale, 'প্রতিষ্ঠানের নাম', 'Organization name')}
            <input
              name="organizationName"
              required
              maxLength={160}
              value={name}
              onChange={(event) => setName(event.target.value)}
            />
          </label>
          <div>
            <label htmlFor="organization-kind">
              {t(locale, 'প্রতিষ্ঠানের ধরন', 'Organization kind')}
            </label>
            <select
              id="organization-kind"
              value={kind}
              onChange={(event) => setKind(event.target.value as typeof kind)}
            >
              <option value="CLINIC">{t(locale, 'পশু ক্লিনিক', 'Clinic')}</option>
              <option value="BANK">{t(locale, 'ব্যাংক', 'Bank')}</option>
              <option value="INSURER">{t(locale, 'বীমা প্রতিষ্ঠান', 'Insurer')}</option>
            </select>
          </div>
          <button type="submit" className="identity-primary" disabled={busy}>
            {t(locale, 'প্রতিষ্ঠান অনুমোদন করুন', 'Approve organization')}
          </button>
        </form>

        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (
              !selected ||
              !window.confirm(
                `Invite ${email.trim()} as ${roles[selected.kind]} · ${selected.name}?`,
              )
            )
              return;
            void act(async () => {
              const result = await post('/staff/invitations', {
                organizationId: selected.id,
                email: email.trim(),
                role: roles[selected.kind],
              });
              if (!document.hidden) setToken(result.invitationToken);
              setMessage(
                document.hidden
                  ? t(
                      locale,
                      'আমন্ত্রণ তৈরি হয়েছে। ট্যাব পরিবর্তনের ফলে কোড লুকানো হয়েছে।',
                      'Invitation created. The code was hidden when you left this tab.',
                    )
                  : t(
                      locale,
                      'অনুমোদিত গোপন মাধ্যমে শেয়ার করুন। এই আমন্ত্রণ ৪৮ ঘণ্টা বৈধ এবং ২ মিনিট পর লুকানো হবে।',
                      'Share through your approved private channel. This invitation expires in 48 hours and is hidden after two minutes.',
                    ),
              );
            });
          }}
        >
          <div className="flex items-center gap-2.5 border-b border-[#DDE3E1] pb-3">
            <WebIcon name="users" className="h-5 w-5 text-[#1B5E52]" />
            <h2 className="text-lg font-bold text-[#17211F]">
              {t(locale, 'স্টাফ আমন্ত্রণ জানান', 'Invite staff')}
            </h2>
          </div>
          <div>
            <label htmlFor="staff-organization">
              {t(locale, 'প্রতিষ্ঠান', 'Organization')}
            </label>
            <select
              id="staff-organization"
              value={org}
              disabled={busy}
              onChange={(event) => {
                generation.current++;
                setOrg(event.target.value);
                setStaff(null);
                setStaffQuery('');
                setToken('');
                setCopiedToken(false);
                setEmail('');
                setMessage('');
              }}
            >
              <option value="">
                {t(locale, 'প্রতিষ্ঠান বাছাই করুন', 'Choose organization')}
              </option>
              {orgs.map((organization) => (
                <option key={organization.id} value={organization.id}>
                  {organization.name}
                </option>
              ))}
            </select>
          </div>
          <label className="block">
            {t(locale, 'আমন্ত্রিত ইমেইল', 'Invitee email')}
            <input
              type="email"
              name="inviteeEmail"
              autoComplete="off"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="submit"
              className="identity-primary !w-auto"
              disabled={busy || !selected}
            >
              {t(locale, 'আমন্ত্রণ তৈরি করুন', 'Create invitation')}
            </button>
            <button
              type="button"
              disabled={busy || !selected}
              onClick={() => selected && void act(() => loadStaff(selected.id))}
            >
              {t(locale, 'স্টাফ তালিকা আনুন', 'Load staff')}
            </button>
          </div>
          {token && (
            <div className="space-y-2 rounded-[12px] border border-[#CCE0DB] bg-[#EDF5F3]/60 p-3.5">
              <label htmlFor="staff-invitation-code">
                {t(locale, 'একবার ব্যবহারযোগ্য আমন্ত্রণ কোড', 'One-time invitation')}
              </label>
              <textarea
                id="staff-invitation-code"
                readOnly
                autoComplete="off"
                spellCheck={false}
                className="font-mono text-xs"
                value={token}
              />
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  className="identity-primary !w-auto"
                  onClick={() => {
                    if (typeof navigator !== 'undefined' && navigator.clipboard) {
                      void navigator.clipboard.writeText(token).then(() => {
                        setCopiedToken(true);
                      });
                    }
                  }}
                >
                  {copiedToken
                    ? t(locale, 'কোড কপি হয়েছে', 'Copied')
                    : t(locale, 'কোড কপি করুন', 'Copy code')}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setToken('');
                    setCopiedToken(false);
                  }}
                >
                  {t(locale, 'কোড লুকান', 'Hide invitation')}
                </button>
              </div>
            </div>
          )}
        </form>
      </div>

      <section className="space-y-4" aria-labelledby="staff-status">
        <div className="flex items-center justify-between gap-2 border-b border-[#DDE3E1] pb-3">
          <h2 id="staff-status" className="text-lg font-bold text-[#17211F]">
            {t(locale, 'স্টাফ অনুমোদনের অবস্থা', 'Staff approval status')}
            {selected ? ` · ${selected.name}` : ''}
          </h2>
          {members && (
            <Badge tone="brand">
              {formatLocaleNumber(members.length, locale)}
            </Badge>
          )}
        </div>
        {!members && (
          <p className="text-sm text-[#61706D]">
            {t(
              locale,
              'একটি প্রতিষ্ঠান বাছাই করে স্টাফ তালিকা লোড করুন।',
              'Choose an organization and load its staff.',
            )}
          </p>
        )}
        {members?.length === 0 && (
          <p className="text-sm text-[#61706D]">
            {t(
              locale,
              'এই প্রতিষ্ঠানে কোনো স্টাফ পাওয়া যায়নি।',
              'No staff found in this organization.',
            )}
          </p>
        )}
        {members && members.length > 0 && (
          <div className="max-w-md">
            <label htmlFor="staff-roster-search" className="sr-only">
              {t(locale, 'স্টাফ খুঁজুন', 'Search staff roster')}
            </label>
            <input
              id="staff-roster-search"
              type="search"
              value={staffQuery}
              onChange={(event) => setStaffQuery(event.target.value)}
              placeholder={t(
                locale,
                'নাম, ভূমিকা বা অবস্থা দিয়ে স্টাফ খুঁজুন…',
                'Search staff by name, role, or status…',
              )}
            />
          </div>
        )}
        {members && members.length > 0 && filteredMembers?.length === 0 && (
          <p className="text-sm text-[#61706D]">
            {t(
              locale,
              'এই অনুসন্ধানে কোনো স্টাফ পাওয়া যায়নি।',
              'No staff match your search.',
            )}
          </p>
        )}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredMembers?.map((member) => {
            const nextStatus = member.user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
            const statusAction =
              nextStatus === 'SUSPENDED'
                ? t(locale, 'অ্যাকাউন্ট স্থগিত করুন', 'Suspend account')
                : t(locale, 'অ্যাকাউন্ট পুনরুদ্ধার', 'Restore account');
            const credential = member.user.vetCredential;
            return (
              <article
                key={member.id}
                className="space-y-3 rounded-[14px] border border-[#DDE3E1] bg-[#F6F7F6]/60 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <h3 className="font-bold text-[#17211F]">{member.user.displayName}</h3>
                  <span aria-hidden="true">
                    <Badge tone={toneForStatus(member.status)}>{member.status}</Badge>
                  </span>
                </div>
                <p className="text-sm text-[#465451]">
                  {member.role} · {member.status} · {member.user.status}
                </p>
                {credential && (
                  <p className="text-xs font-medium text-[#13483F]">
                    {t(locale, 'নিবন্ধন', 'Registration')} {credential.registrationNumber} ·{' '}
                    {credential.status}
                  </p>
                )}
                <div className="flex flex-wrap gap-2 pt-1">
                  {member.role !== 'ADMIN' && (
                    <>
                      {member.status !== 'REVOKED' && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            updateMember(
                              t(locale, 'সদস্যপদ বাতিল', 'Revoke membership'),
                              member,
                              `/staff/memberships/${member.id}/status`,
                              { status: 'REVOKED' },
                            )
                          }
                        >
                          {t(locale, 'সদস্যপদ বাতিল', 'Revoke membership')}
                        </button>
                      )}
                      {['ACTIVE', 'SUSPENDED'].includes(member.user.status) && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            updateMember(
                              statusAction,
                              member,
                              `/staff/users/${member.user.id}/status`,
                              { status: nextStatus },
                            )
                          }
                        >
                          {statusAction}
                        </button>
                      )}
                    </>
                  )}
                  {credential?.status === 'PENDING' && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        updateMember(
                          t(locale, 'চিকিৎসক সনদ যাচাই', 'Verify reviewed vet credential'),
                          member,
                          `/staff/vets/${member.user.id}/credential`,
                          { status: 'VERIFIED' },
                        )
                      }
                    >
                      {t(locale, 'চিকিৎসক সনদ যাচাই', 'Verify reviewed vet credential')}
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            aria-expanded={showRecovery || (queue?.length ?? 0) > 0}
            onClick={() => setShowRecovery((open) => !open)}
            className="!w-full !justify-between !border-transparent !bg-transparent !px-0 !py-0 !text-left"
          >
            <span className="inline-flex items-center gap-2.5 text-base font-bold text-[#17211F]">
              <WebIcon name="shield-alert" className="h-5 w-5 text-[#9A5B13]" />
              <span>{t(locale, 'পুনরুদ্ধার পর্যালোচনা', 'Recovery review')}</span>
            </span>
            <Badge tone={(queue?.length ?? 0) > 0 ? 'warning' : 'neutral'}>
              {loaded
                ? t(
                    locale,
                    `${formatLocaleNumber(queue?.length ?? 0, locale)} অপেক্ষমাণ`,
                    `${queue?.length ?? 0} pending`,
                  )
                : t(locale, 'লোড করা হয়নি', 'Not loaded')}
            </Badge>
          </button>
        </div>
        {(showRecovery || (queue?.length ?? 0) > 0) && (
          <div className="space-y-4 border-t border-[#DDE3E1] pt-4">
            <p className="text-sm text-[#465451]">
              {t(
                locale,
                'অনুমোদনের আগে নির্ধারিত সহায়তা প্রক্রিয়ার মাধ্যমে অনুরোধকারীর পরিচয় যাচাই করুন।',
                'Verify the requester through the documented support process before approving. Approval does not reset two-step verification automatically.',
              )}
            </p>
            {queue === null && (
              <p className="text-sm text-[#61706D]">
                {t(
                  locale,
                  'পুনরুদ্ধার অনুরোধ দেখতে উপরের বাটন থেকে তালিকা লোড করুন।',
                  'Load organizations and review queue above to inspect pending recovery requests.',
                )}
              </p>
            )}
            {queue?.length === 0 && (
              <p className="text-sm text-[#61706D]">
                {t(locale, 'কোনো পুনরুদ্ধার অনুরোধ নেই।', 'No recovery requests.')}
              </p>
            )}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {queue?.map((request) => (
                <article
                  key={request.id}
                  className="space-y-3 rounded-[14px] border border-[#DDE3E1] bg-[#F6F7F6]/60 p-4"
                >
                  <p className="text-sm font-medium text-[#17211F]">
                    {request.user.displayName} · {request.user.emailNormalized} · {request.kind}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {(['APPROVED', 'REJECTED'] as const).map((decision) => {
                      const label =
                        decision === 'APPROVED'
                          ? t(locale, 'পুনরুদ্ধার অনুমোদন', 'Approve recovery')
                          : t(locale, 'পুনরুদ্ধার প্রত্যাখ্যান', 'Reject recovery');
                      return (
                        <button
                          type="button"
                          key={decision}
                          disabled={busy}
                          onClick={() => {
                            if (!window.confirm(`${label}\n${request.user.displayName}`)) return;
                            void act(async () => {
                              await post(`/staff/recovery-requests/${request.id}/decision`, {
                                decision,
                              });
                              await refresh();
                              setMessage(
                                t(locale, 'পুনরুদ্ধার সিদ্ধান্ত সংরক্ষিত হয়েছে।', 'Recovery decision saved.'),
                              );
                            });
                          }}
                        >
                          {label}
                        </button>
                      );
                    })}
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </section>

      <FarmerActivations readers={readers} />
    </div>
  );
}
