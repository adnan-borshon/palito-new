'use client';

import { useEffect, useState } from 'react';
import { api, csrf, IdentityRequestError } from '@/lib/firebase';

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

export function FarmerActivations() {
  const [farmerId, setFarmerId] = useState('');
  const [caseReference, setCaseReference] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [phone, setPhone] = useState('');
  const [pending, setPending] = useState<{ id: string; displayName: string; phoneEnding: string }[]>([]);
  const [rows, setRows] = useState<Activation[] | null>(null);
  const [issued, setIssued] = useState<{ activationCode: string; expiresAt: string } | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function hide() { setIssued(null); }
    window.addEventListener('pagehide', hide);
    return () => window.removeEventListener('pagehide', hide);
  }, []);

  async function refresh() {
    const [requests, accounts] = await Promise.all([api(endpoint), api(pendingEndpoint)]);
    setRows(requests);
    setPending(accounts);
  }
  async function post(path: string, body: object = {}) {
    return api(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': await csrf() },
      body: JSON.stringify(body),
    });
  }
  async function act(work: () => Promise<void>) {
    setBusy(true);
    setMessage('');
    setIssued(null);
    try {
      await work();
    } catch (error) {
      if (error instanceof IdentityRequestError && [401, 403].includes(error.status)) {
        setRows(null);
        setPending([]);
        setMessage('Check your MFA session and the account’s eligibility. Requests need a different reviewer.');
      } else if (error instanceof IdentityRequestError && error.status === 409) {
        setMessage('An account already uses this phone, or this activation was already processed. Refresh before trying again.');
      } else {
        setMessage('Check the entered details and try again.');
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="farmer-activation-title">
      <h2 id="farmer-activation-title">Farmer account activation</h2>
      <p>Verify ownership and the registered phone through the approved support process. A second administrator must review the request.</p>
      <fieldset className="space-y-2" disabled={busy}>
        <legend>Reserve an account for a verified farmer</legend>
        <label className="block">Farmer name <input value={displayName} maxLength={120} onChange={e => setDisplayName(e.target.value)} /></label>
        <label className="block">Registered phone (+880) <input type="tel" value={phone} onChange={e => setPhone(e.target.value)} /></label>
        <button type="button" disabled={!displayName.trim() || !/^\+8801[3-9]\d{8}$/.test(phone)}
          onClick={() => void act(async () => {
            const account = await post(pendingEndpoint, { displayName, phone, locale: 'bn' });
            setFarmerId(account.id);
            setDisplayName('');
            setPhone('');
            setMessage('Pending account created. Use the account ID below to request activation.');
          })}>
          Reserve farmer account
        </button>
      </fieldset>

      <fieldset className="space-y-2" disabled={busy}>
        <legend>Request activation for a pending account</legend>
        {pending.length > 0 && <label className="block">Select pending farmer
          <select value={pending.some(account => account.id === farmerId) ? farmerId : ''} onChange={e => setFarmerId(e.target.value)}>
            <option value="">Choose a pending account</option>
            {pending.map(account => <option key={account.id} value={account.id}>
              {account.displayName} · Phone ending {account.phoneEnding}
            </option>)}
          </select>
        </label>}
        <label className="block">Farmer account ID <input value={farmerId} maxLength={36} onChange={e => setFarmerId(e.target.value)} /></label>
        <label className="block">Support case reference <input value={caseReference} maxLength={64} onChange={e => setCaseReference(e.target.value)} /></label>
        <button type="button" disabled={!farmerId.trim() || !caseReference.trim()} onClick={() => void act(async () => {
          await post(endpoint, { userId: farmerId.trim(), caseReference: caseReference.trim() });
          setCaseReference('');
          await refresh();
          setMessage('Activation requested. A different administrator can now review it.');
        })}>Request farmer activation</button>
      </fieldset>

      <button type="button" disabled={busy} onClick={() => void act(refresh)}>Load farmer activations</button>
      {rows?.length === 0 && <p>No activation requests.</p>}
      {rows?.map(row => (
        <article key={row.id} className="space-y-2">
          <h3>{row.displayName}</h3>
          <p>{row.caseReference} · Phone ending {row.phoneEnding} · {row.status}</p>
          {row.status === 'PENDING' && !row.requestedByYou && (
            <button type="button" disabled={busy} onClick={() => void act(async () => {
              const result = await post(endpoint + '/' + row.id + '/approve');
              setIssued(result);
              setRows(previous => previous?.map(entry => entry.id === row.id
                ? { ...entry, status: 'APPROVED', expiresAt: result.expiresAt } : entry) ?? null);
              setMessage('Activation approved. Share the code privately with the verified farmer.');
            })}>Approve farmer activation</button>
          )}
          {(row.status === 'PENDING' || row.status === 'APPROVED') && (
            <button type="button" disabled={busy} onClick={() => void act(async () => {
              await post(endpoint + '/' + row.id + '/cancel');
              await refresh();
              setMessage('Activation cancelled.');
            })}>Cancel farmer activation</button>
          )}
        </article>
      ))}
      {issued && <div>
        <p>This code is shown once. It expires {new Date(issued.expiresAt).toLocaleString('en-GB', { timeZone: 'Asia/Dhaka', dateStyle: 'medium', timeStyle: 'short' })} Dhaka time.</p>
        <label className="block">One-time farmer activation code <textarea readOnly value={issued.activationCode} /></label>
        <button type="button" onClick={() => setIssued(null)}>Hide activation code</button>
      </div>}
      <p role="status">{busy ? 'Please wait…' : message}</p>
    </section>
  );
}
