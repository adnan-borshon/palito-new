'use client';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { RecaptchaVerifier, signInWithPhoneNumber, signOut, type ConfirmationResult } from 'firebase/auth';
import { api, csrf, firebaseAuth, IdentityRequestError } from '@/lib/firebase';
import { asciiDigits, CODE_RESEND_WAIT_MS, farmerPhone, invalidFarmerCode, invalidFarmerPhone, phoneVerificationMessage } from '@palito/shared/farmer-auth';

import type { Profile } from '@palito/shared/profile';
import { ProfileSettings } from './profile-settings';
export default function IdentityPage() {
  const [phone, setPhone] = useState(''); const [code, setCode] = useState('');
  const [mode, setMode] = useState<'login' | 'signup' | 'activate'>('login');
  const [activationCode, setActivationCode] = useState('');
  const canActivate = /^[a-f0-9]{64}$/.test(activationCode.trim().toLowerCase());
  const [name, setName] = useState(''); const [consent, setConsent] = useState(false);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [restore, setRestore] = useState(0);
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState(false);
  const [busy, setBusy] = useState(false); const [message, setMessage] = useState('');
  const [confirmation, setConfirmation] = useState<ConfirmationResult | null>(null);
  const captcha = useRef<RecaptchaVerifier | null>(null);
  const inFlight = useRef(false);
  const [sentPhone, setSentPhone] = useState('');
  const [resendAt, setResendAt] = useState(0);
  const verificationInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (sentPhone && !busy) verificationInput.current?.focus();
  }, [sentPhone, busy]);
  useEffect(() => {
    if (!resendAt) return;
    const timer = setTimeout(() => setResendAt(0), Math.max(0, resendAt - Date.now()));
    return () => clearTimeout(timer);
  }, [resendAt]);
  useEffect(() => {
    let active = true;
    void api('/me').then(value => { if (active) setProfile(value); }).catch(error => {
      if (!active) return;
      if (!(error instanceof IdentityRequestError) || error.status !== 401)
        if (error instanceof IdentityRequestError && error.status === 403) {
          setMessage('Access is restricted. Contact your administrator.');
        } else {
          setConnectionError(true);
          setMessage('সার্ভারে সংযোগ হচ্ছে না · Could not connect to Palito. Try again.');
        }
    }).finally(() => { if (active) setChecking(false); });
    return () => { active = false; captcha.current?.clear(); captcha.current = null; };
  }, [restore]);
  async function act(work: () => Promise<void>) {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true); setMessage('');
    try { await work(); } catch (error) {
      if (error instanceof IdentityRequestError && error.status === 403 && mode === 'activate') {
        setMessage('অ্যাক্টিভেশন যাচাই হয়নি। Check the registered phone and activation code, or contact support.');
      } else if (error instanceof IdentityRequestError && error.status === 403) {
        setMessage('অ্যাকাউন্টে প্রবেশ করা যাচ্ছে না। নতুন হলে অ্যাকাউন্ট তৈরি করুন। If you are new to Palito, create an account. For help with an existing account, contact support.');
      } else if (error instanceof IdentityRequestError && error.status === 409) {
        setMessage('অ্যাকাউন্ট যাচাইয়ে সহায়তা নিন। Contact support to verify your existing account.');
      } else {
        setMessage(phoneVerificationMessage(error) ?? 'সাইন ইন সম্পন্ন হয়নি। আবার চেষ্টা করুন। Sign-in failed. Check your details and try again.');
      }
    }
    finally { inFlight.current = false; setBusy(false); }
  }
  async function send() {
    if (!consent || (mode === 'activate' && !canActivate) || resendAt > Date.now()) return;
    const number = sentPhone || farmerPhone(phone);
    if (!number) { setMessage(invalidFarmerPhone); return; }
    const auth = firebaseAuth();
    captcha.current?.clear();
    captcha.current = new RecaptchaVerifier(auth, 'recaptcha', { size: 'normal' });
    setConfirmation(await signInWithPhoneNumber(auth, number, captcha.current));
    setSentPhone(number);
    setResendAt(Date.now() + CODE_RESEND_WAIT_MS);
    setCode('');
    setMessage('কোড পাঠানো হয়েছে · Verification code sent.');
  }
  async function verify() {
    if (!confirmation || (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)) return;
    if (!/^\d{6}$/.test(code)) { setMessage(invalidFarmerCode); return; }
    const auth = firebaseAuth();
    try {
      const credential = await confirmation.confirm(code);
      setConfirmation(null);
      setCode('');
      const idToken = await credential.user.getIdToken(true);
      if (mode === 'signup') await api('/onboarding', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken, displayName: name.trim(), locale: 'bn' }) });
      if (mode === 'activate') {
        await api('/onboarding/activate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ idToken, activationCode: activationCode.trim().toLowerCase() }),
        });
      }
      await api('/sessions', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': await csrf() }, body: JSON.stringify({ idToken }) });
      setProfile(await api('/me'));
      setActivationCode('');
      setSentPhone('');
      setResendAt(0);
    } finally { await signOut(auth); }
  }
  function selectMode(next: typeof mode) {
    captcha.current?.clear();
    captcha.current = null;
    setConfirmation(null);
    if (next !== mode) setActivationCode('');
    setMode(next);
    setSentPhone('');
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
  return <main className="identity-controls mx-auto max-w-lg space-y-5 p-4 sm:p-8">
    <nav className="flex flex-wrap gap-x-4" aria-label="Account">
      {administrator && <Link href="/identity/admin">Identity administration</Link>}
      {profile && !roles.length && <Link href="/identity/account">Account security</Link>}
      <Link href="/identity/staff">Staff invitation / MFA sign-in</Link>
    </nav>
    <h1 className="text-2xl font-bold">পালিতো · {profile ? 'My account' : 'Palito sign-in'}</h1>
    {checking ? <p role="status">অপেক্ষা করুন · Checking sign-in…</p> : profile ? <><p className="wrap-anywhere">{profile.locale === 'en' ? 'Welcome' : 'স্বাগতম · Welcome'}, {profile.displayName}</p>
      <nav className="flex flex-wrap gap-4" aria-label="Verified dashboards">
        <Link href="/inbox">{profile.locale === "en" ? "Inbox & support" : "বিজ্ঞপ্তি ও সহায়তা · Inbox & support"}</Link>
        {administrator && <Link href="/operations">প্রশাসন · Administration dashboard</Link>}
        {(!roles.length || roles.includes('VET') || profile?.features?.alerts || profile?.features?.partnerships) && <Link href="/care">খামার ও চিকিৎসা · Farm & care</Link>}
        {profile.features?.financeSandbox && <Link href="/finance">{financeStaff ? 'আর্থিক কর্মক্ষেত্র · Bank & insurance workspace' : 'স্যান্ডবক্স ঋণ ও লেজার · Finance sandbox'}</Link>}
      </nav>
      <ProfileSettings key={profile.userId} profile={profile} update={setProfile} busy={busy} />
      <button disabled={busy} onClick={() => void act(logout)}>সাইন আউট · Sign out</button></> : <>
      {connectionError && !sentPhone && <button disabled={busy} onClick={() => {
        setConnectionError(false); setMessage(''); setChecking(true); setRestore(restore + 1);
      }}>সংযোগ আবার পরীক্ষা · Retry connection</button>}
      {!sentPhone && <div className="flex flex-wrap gap-2" role="group" aria-label="Choose how to continue">
        <button type="button" disabled={busy} aria-pressed={mode === 'login'} onClick={() => selectMode('login')}>সাইন ইন · Sign in</button>
        <button type="button" disabled={busy} aria-pressed={mode === 'activate'} onClick={() => selectMode('activate')}>অ্যাকাউন্ট সক্রিয় করুন · Activate existing account</button>
        <button type="button" disabled={busy} aria-pressed={mode === 'signup'} onClick={() => selectMode('signup')}>অ্যাকাউন্ট তৈরি করুন · Create account</button>
      </div>}
      <form className="space-y-4" onSubmit={event => { event.preventDefault(); void act(sentPhone ? verify : send); }}>
      {!sentPhone && mode === 'signup' && <label className="block">নাম · Name<input name="displayName" disabled={busy} required maxLength={120} value={name} onChange={e => setName(e.target.value)} autoComplete="name" /></label>}
      {!sentPhone && mode === 'activate' && <label className="block">
        অ্যাক্টিভেশন কোড · Activation code
        <input name="activationCode" type="password" disabled={busy} required autoComplete="off" maxLength={64}
          value={activationCode} onChange={e => setActivationCode(e.target.value)} />
      </label>}
      {sentPhone ? <p>কোড পাঠানো হয়েছে · Code sent to {sentPhone}</p> : <>
        <label className="block">ফোন · Phone (+880)<input name="phone" disabled={busy} required maxLength={24} type="tel" value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" /></label>
        <label className="flex min-h-11 items-center gap-2"><input type="checkbox" disabled={busy} checked={consent} onChange={e => setConsent(e.target.checked)} /> যাচাইয়ের এসএমএস পেতে সম্মত · I agree to receive a verification SMS.</label>
      </>}
      <div id="recaptcha" className="max-w-full overflow-auto" />
      {sentPhone ? <>
        <label>কোড · Code<input ref={verificationInput} name="verificationCode" disabled={busy} inputMode="numeric" maxLength={6} value={code} onChange={e => setCode(asciiDigits(e.target.value))} autoComplete="one-time-code" /></label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="identity-primary" disabled={busy || !confirmation}>যাচাই করুন · Verify</button>
          <button type="button" disabled={busy || !!resendAt} onClick={() => void act(send)}>আবার কোড পাঠান · Resend code</button>
          <button type="button" disabled={busy} onClick={() => selectMode(mode)}>নম্বর বদলান · Change phone number</button>
        </div>
      </> : <button type="submit" className="identity-primary" disabled={busy || !consent || !!resendAt || (mode === 'signup' && !name.trim()) || (mode === 'activate' && !canActivate)}>কোড পাঠান · Send code</button>}
      {!!resendAt && <p className="text-sm">এক মিনিট পর আবার কোড পাঠাতে পারবেন · You can resend one minute after the last code.</p>}
      </form>
    </>}
    <p role="status">{busy ? 'অপেক্ষা করুন · Please wait…' : message}</p>
  </main>;
}
