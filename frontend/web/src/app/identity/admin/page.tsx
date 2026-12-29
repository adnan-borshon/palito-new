'use client';

import Image from 'next/image';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, csrf, IdentityRequestError } from '@/lib/firebase';
import { Badge, WebIcon, toneForStatus } from '@/components/ui';
import { FarmerActivations } from './farmer-activations';
import { AdminAccess, useAdminReader, type AdminReaders } from './access';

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
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [org, setOrg] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Exclude<Organization['kind'], 'PLATFORM'>>('CLINIC');
  const [staff, setStaff] = useState<{ organizationId: string; members: Member[] } | null>(
    null,
  );
  const [queue, setQueue] = useState<Recovery[] | null>(null);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const selected = orgs.find((organization) => organization.id === org);
  const members = staff?.organizationId === selected?.id ? staff?.members : undefined;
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
          'আবার সাইন ইন করুন · Sign in again with your administrator account and MFA.',
        );
      } else {
        setMessage(
          'কাজটি সম্পন্ন হয়নি · The request failed. Reload the latest records and try again.',
        );
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function loadStaff(organizationId: string) {
    setStaff(null);
    const members: Member[] = await api(
      `/staff/organizations/${organizationId}/memberships`,
    );
    setStaff({ organizationId, members });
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
      setMessage('পরিবর্তন সংরক্ষিত · Change saved.');
    });
  }

  return (
    <div className="palito-workspace min-h-dvh bg-[#F8FAFC] text-[#1F2937]">
      <header className="border-b border-[#E2E8F0] bg-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-8">
          <div className="flex items-center gap-2.5">
            <Image
              unoptimized
              src="/images/palito-mark.png"
              alt=""
              width={36}
              height={36}
              className="h-9 w-9 rounded-[10px] bg-[#EBF4EE] p-1 object-contain"
            />
            <div>
              <div className="text-base sm:text-lg font-bold text-[#0A401E] leading-none">
                পালিতো · Palito
              </div>
              <div className="text-xs font-semibold text-[#15803D] mt-1">
                Identity &amp; Governance Console
              </div>
            </div>
          </div>
          <nav aria-label="Account" className="identity-controls flex flex-wrap gap-2">
            <Link
              href="/operations"
              prefetch={false}
              className="rounded-[10px] border border-[#D8E9DE] bg-[#EBF4EE]/60"
            >
              <WebIcon name="shield-check" className="h-4 w-4 shrink-0" />
              প্রশাসন · Administration dashboard
            </Link>
          </nav>
        </div>
      </header>

      <main className="identity-admin identity-controls mx-auto max-w-6xl space-y-6 p-4 sm:p-8">
        <div className="rounded-[18px] border border-[#D8E9DE] bg-gradient-to-br from-[#EBF4EE] via-[#F4FAF6] to-white p-5 sm:p-6 shadow-2xs flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <h1 className="text-2xl sm:text-3xl font-bold text-[#0A401E]">
              পরিচয় প্রশাসন · Identity administration
            </h1>
            <p className="text-sm text-[#475569]">
              Recent password and SMS MFA sign-in is required for every action.
            </p>
          </div>
          <button
            type="button"
            className="identity-primary !w-auto"
            disabled={busy}
            onClick={() => void act(refresh)}
          >
            <WebIcon name="refresh" className="h-4 w-4 shrink-0" />
            Load organizations and review queue
          </button>
        </div>

        {(busy || message) && (
          <p
            role="status"
            className="rounded-[12px] border border-[#D8E9DE] bg-white px-4 py-3 text-sm font-medium text-[#1F2937] shadow-2xs"
          >
            {busy ? 'অপেক্ষা করুন · Please wait…' : message}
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
                setMessage('Organization approved.');
              });
            }}
          >
            <div className="flex items-center gap-2.5 border-b border-[#E2E8F0] pb-3">
              <WebIcon name="landmark" className="h-5 w-5 text-[#15803D]" />
              <h2 className="text-lg font-bold text-[#1F2937]">Approve an organization</h2>
            </div>
            <label className="block">
              Organization name
              <input
                name="organizationName"
                required
                maxLength={160}
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
            <div>
              <label htmlFor="organization-kind">Organization kind</label>
              <select
                id="organization-kind"
                value={kind}
                onChange={(event) => setKind(event.target.value as typeof kind)}
              >
                <option value="CLINIC">Clinic</option>
                <option value="BANK">Bank</option>
                <option value="INSURER">Insurer</option>
              </select>
            </div>
            <button type="submit" className="identity-primary" disabled={busy}>
              Approve organization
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
                    ? 'Invitation created. The code was hidden when you left this tab.'
                    : 'Share through your approved private channel. This invitation expires in 48 hours and is hidden after two minutes or when you leave this tab.',
                );
              });
            }}
          >
            <div className="flex items-center gap-2.5 border-b border-[#E2E8F0] pb-3">
              <WebIcon name="users" className="h-5 w-5 text-[#15803D]" />
              <h2 className="text-lg font-bold text-[#1F2937]">Invite staff</h2>
            </div>
            <div>
              <label htmlFor="staff-organization">Organization</label>
              <select
                id="staff-organization"
                value={org}
                disabled={busy}
                onChange={(event) => {
                  generation.current++;
                  setOrg(event.target.value);
                  setStaff(null);
                  setToken('');
                  setEmail('');
                  setMessage('');
                }}
              >
                <option value="">Choose organization</option>
                {orgs.map((organization) => (
                  <option key={organization.id} value={organization.id}>
                    {organization.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="block">
              Invitee email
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
                Create invitation
              </button>
              <button
                type="button"
                disabled={busy || !selected}
                onClick={() => selected && void act(() => loadStaff(selected.id))}
              >
                Load staff
              </button>
            </div>
            {token && (
              <div className="space-y-2 rounded-[12px] border border-[#D8E9DE] bg-[#EBF4EE]/60 p-3.5">
                <label htmlFor="staff-invitation-code">One-time invitation</label>
                <textarea
                  id="staff-invitation-code"
                  readOnly
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono text-xs"
                  value={token}
                />
                <button type="button" onClick={() => setToken('')}>
                  Hide invitation
                </button>
              </div>
            )}
          </form>
        </div>

        <section className="space-y-4" aria-labelledby="staff-status">
          <div className="flex items-center justify-between gap-2 border-b border-[#E2E8F0] pb-3">
            <h2 id="staff-status" className="text-lg font-bold text-[#1F2937]">
              Staff approval status{selected ? ` · ${selected.name}` : ''}
            </h2>
            {members && <Badge tone="brand">{members.length}</Badge>}
          </div>
          {!members && (
            <p className="text-sm text-[#64748B]">Choose an organization and load its staff.</p>
          )}
          {members?.length === 0 && (
            <p className="text-sm text-[#64748B]">No staff found in this organization.</p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {members?.map((member) => {
              const nextStatus = member.user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
              const statusAction =
                nextStatus === 'SUSPENDED' ? 'Suspend account' : 'Restore account';
              const credential = member.user.vetCredential;
              return (
                <article
                  key={member.id}
                  className="space-y-3 rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-bold text-[#1F2937]">{member.user.displayName}</h3>
                    <span aria-hidden="true">
                      <Badge tone={toneForStatus(member.status)}>{member.status}</Badge>
                    </span>
                  </div>
                  <p className="text-sm text-[#475569]">
                    {member.role} · {member.status} · {member.user.status}
                  </p>
                  {credential && (
                    <p className="text-xs font-medium text-[#0F602D]">
                      Registration {credential.registrationNumber} · {credential.status}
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
                                'Revoke membership',
                                member,
                                `/staff/memberships/${member.id}/status`,
                                { status: 'REVOKED' },
                              )
                            }
                          >
                            Revoke membership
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
                            'Verify reviewed vet credential',
                            member,
                            `/staff/vets/${member.user.id}/credential`,
                            { status: 'VERIFIED' },
                          )
                        }
                      >
                        Verify reviewed vet credential
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center gap-2.5 border-b border-[#E2E8F0] pb-3">
            <WebIcon name="shield-alert" className="h-5 w-5 text-[#92400E]" />
            <h2 className="text-lg font-bold text-[#1F2937]">Recovery review</h2>
          </div>
          <p className="text-sm text-[#475569]">
            Verify the requester through the documented support process before approving.
            Approval does not remove Firebase MFA automatically.
          </p>
          {queue?.length === 0 && (
            <p className="text-sm text-[#64748B]">No recovery requests.</p>
          )}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {queue?.map((request) => (
              <article
                key={request.id}
                className="space-y-3 rounded-[14px] border border-[#E2E8F0] bg-[#F8FAFC]/60 p-4"
              >
                <p className="text-sm font-medium text-[#1F2937]">
                  {request.user.displayName} · {request.user.emailNormalized} · {request.kind}
                </p>
                <div className="flex flex-wrap gap-2">
                  {(['APPROVED', 'REJECTED'] as const).map((decision) => {
                    const label =
                      decision === 'APPROVED' ? 'Approve recovery' : 'Reject recovery';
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
                            setMessage('Recovery decision saved.');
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
        </section>

        <FarmerActivations readers={readers} />
      </main>
    </div>
  );
}
