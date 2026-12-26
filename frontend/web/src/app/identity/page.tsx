'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { RecaptchaVerifier, signInWithPhoneNumber, signOut, type ConfirmationResult } from 'firebase/auth';
import { api, csrf, firebaseAuth, IdentityRequestError } from '@/lib/firebase';

type Profile = { features?:{alerts?:boolean;partnerships?:boolean;financeSandbox?:boolean}; displayName: string; locale: string; memberships: { role: string }[] };
export default function IdentityPage() {
  const [phone, setPhone] = useState(''); const [code, setCode] = useState('');
  const [mode, setMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [activationCode, setActivationCode] = useState('');
  const canActivate = /^[a-f0-9]{64}$/.test(activationCode.trim().toLowerCase());
  const [name, setName] = useState(''); const [consent, setConsent] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [restore, setRestore] = useState(0);
  const [checking, setChecking] = useState(true);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const confirmation = useRef<ConfirmationResult | null>(null);
  const captcha = useRef<RecaptchaVerifier | null>(null);
  const [sent, setSent] = useState(false);
  useEffect(() => {
    let active = true;
    void api('/me').then(value => { if (active) setProfile(value); }).catch(error => {
      if (!active) return;
      if (!(error instanceof IdentityRequestError) || error.status !== 401)
        setMessage(error instanceof IdentityRequestError && error.status === 403
          ? 'Access is restricted. Contact your administrator.'
          : 'সার্ভারে সংযোগ হচ্ছে না · Could not connect to Palito. Try again.');
    }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; captcha.current?.clear(); captcha.current = null; };
  }, [restore]);
  async function act(work: () => Promise<void>) {
    setBusy(true); setMessage('');
    try { await work(); } catch (error) {
      if (error instanceof IdentityRequestError && error.status === 403 && mode === 'activate') {
        setMessage('অ্যাক্টিভেশন যাচাই হয়নি। Check the registered phone and activation code, or contact support.');
      } else if (error instanceof IdentityRequestError && error.status === 403) {
        setMessage('অ্যাকাউন্টে প্রবেশ করা যাচ্ছে না। নতুন হলে অ্যাকাউন্ট তৈরি করুন। If you are new to Palito, create an account. For help with an existing account, contact support.');
      } else if (error instanceof IdentityRequestError && error.status === 409) {
        setMessage('অ্যাকাউন্ট যাচাইয়ে সহায়তা নিন। Contact support to verify your existing account.');
      } else {
        setMessage('সাইন ইন সম্পন্ন হয়নি। আবার চেষ্টা করুন। Sign-in failed. Check your details and try again.');
      }
    }
    finally { setBusy(false); }
  }
  async function send() {
    if (!consent || !/^\+8801[3-9]\d{8}$/.test(phone) || (mode === 'activate' && !canActivate)) throw new Error('Invalid phone');
    const auth = firebaseAuth();
    captcha.current?.clear();
    captcha.current = new RecaptchaVerifier(auth, 'recaptcha', { size: 'normal' });
    confirmation.current = await signInWithPhoneNumber(auth, phone, captcha.current);
    setSent(true);
  }
  async function verify() {
    const auth = firebaseAuth();
    try {
      if (!confirmation.current || !/^\d{6}$/.test(code) || (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)) throw new Error('Invalid code');
      const credential = await confirmation.current.confirm(code);
      const idToken = await credential.user.getIdToken(true);
      if (mode === 'signup') await api('/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken, displayName: name.trim(), locale: 'bn' }) });
      if (mode === 'activate') {
        await api('/onboarding/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken, activationCode: activationCode.trim().toLowerCase() }),
        });
        setActivationCode('');
      }
      await api('/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': await csrf() }, body: JSON.stringify({ idToken }) });
      setProfile(await api('/me')); setCode(''); confirmation.current = null; setSent(false);
    } finally { await signOut(auth); }
  }
  function selectMode(next: typeof mode) {
    captcha.current?.clear();
    captcha.current = null;
    confirmation.current = null;
    if (next !== mode) setActivationCode('');
    setMode(next);
    setSent(false);
    setCode('');
    setMessage('');
  }
  async function logout() {
    await api('/sessions/current', { method: 'DELETE', headers: { 'X-CSRF-Token': await csrf() } });
    setProfile(null); setCode(''); setPhone(''); setName(''); setConsent(false); selectMode('login');
  }
  const roles = profile?.memberships.map((membership) => membership.role) ?? [];
  const administrator = roles.includes('ADMIN');
  const financeStaff = roles.includes('BANK_STAFF') || roles.includes('INSURER_STAFF');
  return <main className="mx-auto max-w-lg p-8 space-y-5">
    {profile?.memberships.some(m=>m.role==='ADMIN')&&<Link href="/identity/admin">Identity administration</Link>} <Link href="/identity/account">Account security</Link> <Link href="/identity/staff">Staff invitation / MFA sign-in</Link><h1 className="text-2xl font-bold">পালিতো · Palito sign-in</h1>
    {checking ? <p role="status">অপেক্ষা করুন · Checking sign-in…</p> : profile ? <><p>স্বাগতম · Welcome, {profile.displayName}</p>
      <nav className="flex flex-wrap gap-4" aria-label="Verified dashboards">
        {administrator && <Link href="/operations">প্রশাসন · Administration dashboard</Link>}
        {(!roles.length || roles.includes('VET') || profile?.features?.alerts || profile?.features?.partnerships) && <Link href="/care">খামার ও চিকিৎসা · Farm & care</Link>}
        {profile.features?.financeSandbox && <Link href="/finance">{financeStaff ? 'আর্থিক কর্মক্ষেত্র · Bank & insurance workspace' : 'স্যান্ডবক্স ঋণ ও লেজার · Finance sandbox'}</Link>}
      </nav>
      <button disabled={busy} onClick={() => void act(logout)}>সাইন আউট · Sign out</button></> : <>
      {!!message && <button disabled={busy} onClick={() => { setMessage(''); setChecking(true); setRestore(restore + 1); }}>সংযোগ আবার পরীক্ষা · Retry connection</button>}
      <div className="flex flex-wrap gap-4" aria-label="Choose how to continue">
        <button type="button" disabled={busy} aria-pressed={mode === 'login'} onClick={() => selectMode('login')}>সাইন ইন · Sign in</button>
        <button type="button" disabled={busy} aria-pressed={mode === 'activate'} onClick={() => selectMode('activate')}>অ্যাকাউন্ট সক্রিয় করুন · Activate existing account</button>
        <button type="button" disabled={busy} aria-pressed={mode === 'signup'} onClick={() => selectMode('signup')}>অ্যাকাউন্ট তৈরি করুন · Create account</button>
      </div>
      {mode === 'signup' && <label className="block">নাম · Name<input className="block border p-2 w-full" maxLength={120} value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label>}
      {mode === 'activate' && <label className="block">
        অ্যাক্টিভেশন কোড · Activation code
        <input type="password" className="block border p-2 w-full" autoComplete="off" maxLength={64}
          value={activationCode} onChange={e => setActivationCode(e.target.value)} />
      </label>}
      <label className="block">ফোন · Phone (+880)<input className="block border p-2 w-full" type="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" /></label>
      <label className="block"><input type="checkbox" checked={consent} onChange={e => setConsent(e.target.checked)} /> I agree to receive a verification SMS. Message rates may apply.</label>
      <div id="recaptcha" />
      <button disabled={busy || !consent || sent || (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)} onClick={() => void act(send)}>কোড পাঠান · Send code</button>
      {sent && <><label className="block">কোড · Code<input className="block border p-2" inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(e.target.value)} autoComplete="one-time-code" /></label><button disabled={busy} onClick={() => void act(verify)}>যাচাই করুন · Verify</button><button disabled={busy} onClick={() => selectMode(mode)}>Start again</button></>}
    </>}
    <p role="status">{busy ? 'অপেক্ষা করুন · Please wait…' : message}</p>
  </main>;
}
