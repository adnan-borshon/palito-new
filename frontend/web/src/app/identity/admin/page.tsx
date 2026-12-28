'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { api, csrf, IdentityRequestError } from '@/lib/firebase';
import { FarmerActivations } from './farmer-activations';
import { AdminAccess, useAdminReader, type AdminReaders } from './access';

type Organization = { id: string; name: string; kind: 'PLATFORM' | 'BANK' | 'INSURER' | 'CLINIC' };
type Member = {
  id: string;
  role: string;
  status: string;
  user: { id: string; displayName: string; status: string; vetCredential?: { status: string; registrationNumber: string } | null };
};
type Recovery = { id: string; kind: string; user: { displayName: string; emailNormalized: string | null } };

const roles = { PLATFORM: 'ADMIN', BANK: 'BANK_STAFF', INSURER: 'INSURER_STAFF', CLINIC: 'VET' } as const;

export default function IdentityAdministration() {
  return <AdminAccess>{readers => <AdministrationForms readers={readers} />}</AdminAccess>;
}

function AdministrationForms({ readers }: { readers: AdminReaders }) {
  const [orgs, setOrgs] = useState<Organization[]>([]);
  const [org, setOrg] = useState('');
  const [email, setEmail] = useState('');
  const [name, setName] = useState('');
  const [kind, setKind] = useState<Exclude<Organization['kind'], 'PLATFORM'>>('CLINIC');
  const [staff, setStaff] = useState<{ organizationId: string; members: Member[] } | null>(null);
  const [queue, setQueue] = useState<Recovery[] | null>(null);
  const [token, setToken] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const selected = orgs.find(organization => organization.id === org);
  const members = staff?.organizationId === selected?.id ? staff?.members : undefined;
  const generation = useRef(0);
  useAdminReader(readers, async signal => {
    if (inFlight.current) return false;
    if (queue === null) return true;
    const version = generation.current;
    const [organizations, recovery, roster]: [Organization[], Recovery[], Member[] | undefined] = await Promise.all([
      api('/staff/organizations', { signal }), api('/staff/recovery-requests', { signal }),
      members && org ? api(`/staff/organizations/${org}/memberships`, { signal }) : undefined,
    ]);
    if (signal.aborted || version !== generation.current) return false;
    setOrgs(organizations);
    setQueue(recovery);
    if (org && !organizations.some(row => row.id === org)) {
      setOrg('');
      setStaff(null);
      setEmail('');
      setToken('');
    } else if (roster) setStaff({ organizationId: org, members: roster });
    return true;
  });
  useEffect(() => {
    function hide() { setToken(''); }
    function visibility() { if (document.hidden) hide(); }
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
        setMessage('আবার সাইন ইন করুন · Sign in again with your administrator account and MFA.');
      } else {
        setMessage('কাজটি সম্পন্ন হয়নি · The request failed. Reload the latest records and try again.');
      }
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  async function loadStaff(organizationId: string) {
    setStaff(null);
    const members: Member[] = await api(`/staff/organizations/${organizationId}/memberships`);
    setStaff({ organizationId, members });
  }

  async function refresh() {
    const [organizations, recovery]: [Organization[], Recovery[]] = await Promise.all([
      api('/staff/organizations'),
      api('/staff/recovery-requests'),
    ]);
    setOrgs(organizations);
    setQueue(recovery);
    if (organizations.some(organization => organization.id === org)) await loadStaff(org);
    else {
      setOrg('');
      setStaff(null);
    }
  }

  function updateMember(action: string, member: Member, path: string, body: object) {
    if (busy || !selected || staff?.organizationId !== selected.id || !members?.includes(member)) return;
    if (!window.confirm(`${action}\n${member.user.displayName} · ${selected.name}`)) return;
    void act(async () => {
      await post(path, body);
      await loadStaff(selected.id);
      setMessage('পরিবর্তন সংরক্ষিত · Change saved.');
    });
  }

  return (
    <main className="identity-admin identity-controls mx-auto max-w-3xl space-y-5 p-4 sm:p-8">
      <nav aria-label="Account"><Link href="/operations">প্রশাসন · Administration dashboard</Link></nav>
      <h1 className="text-2xl font-bold">পরিচয় প্রশাসন · Identity administration</h1>
      <p>Recent password and SMS MFA sign-in is required for every action.</p>
      <button type="button" disabled={busy} onClick={() => void act(refresh)}>Load organizations and review queue</button>
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        if (!name.trim() || !window.confirm(`Approve ${kind} · ${name.trim()}?`)) return;
        void act(async () => {
          await post('/staff/organizations', { name: name.trim(), kind });
          setName('');
          await refresh();
          setMessage('Organization approved.');
        });
      }}>
        <h2 className="text-lg font-semibold">Approve an organization</h2>
        <label>Organization name<input name="organizationName" required maxLength={160} value={name} onChange={event => setName(event.target.value)} /></label>
        <div>
          <label htmlFor="organization-kind">Organization kind</label>
          <select id="organization-kind" value={kind} onChange={event => setKind(event.target.value as typeof kind)}>
            <option value="CLINIC">Clinic</option><option value="BANK">Bank</option><option value="INSURER">Insurer</option>
          </select>
        </div>
        <button type="submit" disabled={busy}>Approve organization</button>
      </form>
      <form className="space-y-3" onSubmit={event => {
        event.preventDefault();
        if (!selected || !window.confirm(`Invite ${email.trim()} as ${roles[selected.kind]} · ${selected.name}?`)) return;
        void act(async () => {
          const result = await post('/staff/invitations', {
            organizationId: selected.id, email: email.trim(), role: roles[selected.kind],
          });
          if (!document.hidden) setToken(result.invitationToken);
          setMessage(document.hidden ? 'Invitation created. The code was hidden when you left this tab.' :
            'Share through your approved private channel. This invitation expires in 48 hours and is hidden after two minutes or when you leave this tab.');
        });
      }}>
        <h2 className="text-lg font-semibold">Invite staff</h2>
        <div>
          <label htmlFor="staff-organization">Organization</label>
          <select id="staff-organization" value={org} disabled={busy} onChange={event => {
            generation.current++;
            setOrg(event.target.value);
            setStaff(null);
            setToken('');
            setEmail('');
            setMessage('');
          }}>
            <option value="">Choose organization</option>
            {orgs.map(organization => <option key={organization.id} value={organization.id}>{organization.name}</option>)}
          </select>
        </div>
        <label>Invitee email<input type="email" name="inviteeEmail" autoComplete="off" required value={email} onChange={event => setEmail(event.target.value)} /></label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" disabled={busy || !selected}>Create invitation</button>
          <button type="button" disabled={busy || !selected} onClick={() => selected && void act(() => loadStaff(selected.id))}>Load staff</button>
        </div>
        {token && <>
          <label htmlFor="staff-invitation-code">One-time invitation</label>
          <textarea id="staff-invitation-code" readOnly autoComplete="off" spellCheck={false} value={token} />
          <button type="button" onClick={() => setToken('')}>Hide invitation</button>
        </>}
      </form>
      <section className="space-y-3" aria-labelledby="staff-status">
        <h2 id="staff-status" className="text-lg font-semibold">Staff approval status{selected ? ` · ${selected.name}` : ''}</h2>
        {!members && <p>Choose an organization and load its staff.</p>}
        {members?.length === 0 && <p>No staff found in this organization.</p>}
        {members?.map(member => {
          const nextStatus = member.user.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE';
          const statusAction = nextStatus === 'SUSPENDED' ? 'Suspend account' : 'Restore account';
          const credential = member.user.vetCredential;
          return (
            <article key={member.id} className="space-y-2 rounded-lg border p-4">
              <h3 className="font-semibold">{member.user.displayName}</h3>
              <p>{member.role} · {member.status} · {member.user.status}</p>
              {credential && <p>Registration {credential.registrationNumber} · {credential.status}</p>}
              <div className="flex flex-wrap gap-2">
                {member.role !== 'ADMIN' && <>
                  {member.status !== 'REVOKED' && <button type="button" disabled={busy} onClick={() => updateMember(
                    'Revoke membership', member, `/staff/memberships/${member.id}/status`, { status: 'REVOKED' },
                  )}>Revoke membership</button>}
                  {['ACTIVE', 'SUSPENDED'].includes(member.user.status) && <button type="button" disabled={busy} onClick={() => updateMember(
                    statusAction, member, `/staff/users/${member.user.id}/status`, { status: nextStatus },
                  )}>{statusAction}</button>}
                </>}
                {credential?.status === 'PENDING' && <button type="button" disabled={busy} onClick={() => updateMember(
                  'Verify reviewed vet credential', member, `/staff/vets/${member.user.id}/credential`, { status: 'VERIFIED' },
                )}>Verify reviewed vet credential</button>}
              </div>
            </article>
          );
        })}
      </section>
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Recovery review</h2>
        <p>Verify the requester through the documented support process before approving. Approval does not remove Firebase MFA automatically.</p>
        {queue?.length === 0 && <p>No recovery requests.</p>}
        {queue?.map(request => <article key={request.id} className="space-y-2 rounded-lg border p-4">
          <p>{request.user.displayName} · {request.user.emailNormalized} · {request.kind}</p>
          <div className="flex flex-wrap gap-2">
            {(['APPROVED', 'REJECTED'] as const).map(decision => {
              const label = decision === 'APPROVED' ? 'Approve recovery' : 'Reject recovery';
              return <button type="button" key={decision} disabled={busy} onClick={() => {
                if (!window.confirm(`${label}\n${request.user.displayName}`)) return;
                void act(async () => {
                  await post(`/staff/recovery-requests/${request.id}/decision`, { decision });
                  await refresh();
                  setMessage('Recovery decision saved.');
                });
              }}>{label}</button>;
            })}
          </div>
        </article>)}
      </section>
      <p role="status">{busy ? 'অপেক্ষা করুন · Please wait…' : message}</p>
      <FarmerActivations readers={readers} />
    </main>
  );
}
