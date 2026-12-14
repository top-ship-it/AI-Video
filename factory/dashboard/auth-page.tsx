// Login screens: create password (first start), log in, forgot password (recovery code), change password + log out.
import React, { useEffect, useState } from 'react';
import { api, copy, Field, I, Modal, Spinner, useConfirm, useToast } from './ui';

type Gate = 'loading' | 'setup' | 'login' | 'ok';

/** Shows the dashboard only after login. Any API answer "please log in" (401) brings the login screen back. */
export function AuthGate({ children }: { children: React.ReactNode }) {
  const [gate, setGate] = useState<Gate>('loading');
  const check = () => fetch('/api/auth/state').then((r) => r.json()).then((s) => setGate(!s.setup ? 'setup' : s.loggedIn ? 'ok' : 'login')).catch(() => setGate('login'));
  useEffect(() => { check(); const on = () => setGate('login'); window.addEventListener('rf-login', on); return () => window.removeEventListener('rf-login', on); }, []);
  if (gate === 'loading') return <div className="auth-wrap"><Spinner /></div>;
  if (gate === 'ok') return <>{children}</>;
  return <AuthScreen first={gate === 'setup'} onDone={() => setGate('ok')} />;
}

function AuthScreen({ first, onDone }: { first: boolean; onDone: () => void }) {
  const [mode, setMode] = useState<'setup' | 'login' | 'reset'>(first ? 'setup' : 'login');
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState(''); const [code, setCode] = useState('');
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const [recovery, setRecovery] = useState<string | null>(null);
  const toast = useToast();
  const submit = async (e: React.FormEvent) => {
    e.preventDefault(); setErr('');
    if (mode !== 'login' && pw !== pw2) { setErr('The two passwords are not the same.'); return; }
    setBusy(true);
    try {
      if (mode === 'login') { await api('/auth/login', { body: { password: pw } }); onDone(); }
      else if (mode === 'setup') { const r = await api<any>('/auth/setup', { body: { password: pw } }); setRecovery(r.recovery); }
      else { const r = await api<any>('/auth/reset', { body: { code, password: pw } }); setRecovery(r.recovery); }
    } catch (e2) { setErr((e2 as Error).message); }
    setBusy(false);
  };
  if (recovery) return (
    <div className="auth-wrap"><div className="card auth-card">
      <img className="brand-logo big" src="/logo-mark.png" alt="Top Grills" style={{ margin: '0 auto 14px' }} />
      <h2>Save your recovery code</h2>
      <p className="muted">If you ever forget your password, this code lets you set a new one. Write it down or keep it somewhere safe: it is shown only once.</p>
      <div className="recovery mono">{recovery}</div>
      <button className="btn sm" type="button" onClick={() => copy(recovery, toast, 'Recovery code copied')}><I.copy /> Copy</button>
      <button className="btn primary" style={{ width: '100%', marginTop: 18 }} onClick={onDone}><I.check /> I saved it, open the dashboard</button>
    </div></div>
  );
  return (
    <div className="auth-wrap">
      <form className="card auth-card" onSubmit={submit}>
        <img className="brand-logo big" src="/logo-mark.png" alt="Top Grills" style={{ margin: '0 auto 14px' }} />
        <h2>{mode === 'setup' ? 'Create your dashboard password' : mode === 'login' ? 'Reel Factory' : 'Reset your password'}</h2>
        <p className="muted">{mode === 'setup' ? 'Only someone with this password can open the dashboard, run Claude or change keys.' : mode === 'login' ? 'Log in to continue.' : 'Enter the recovery code you saved when you created the password.'}</p>
        <div className="stack" style={{ gap: 12, textAlign: 'left' }}>
          {mode === 'reset' && <Field label="Recovery code"><input className="input mono" value={code} onChange={(e) => setCode(e.target.value)} placeholder="XXXXXX-XXXXXX-XXXXXX-XXXXXX" autoFocus /></Field>}
          <Field label={mode === 'login' ? 'Password' : 'New password'} hint={mode === 'login' ? undefined : 'At least 8 characters.'}>
            <input className="input" type="password" autoComplete={mode === 'login' ? 'current-password' : 'new-password'} value={pw} onChange={(e) => setPw(e.target.value)} autoFocus={mode !== 'reset'} />
          </Field>
          {mode !== 'login' && <Field label="Type it again"><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>}
          {err && <div className="note warn">{err}</div>}
          <button className="btn primary" type="submit" disabled={busy || !pw || (mode === 'reset' && !code)}>{busy ? <Spinner /> : <I.key />} {mode === 'setup' ? 'Create password' : mode === 'login' ? 'Log in' : 'Set new password'}</button>
          {mode === 'login' && <button type="button" className="linkish" onClick={() => { setMode('reset'); setErr(''); setPw(''); }}>Forgot password?</button>}
          {mode === 'reset' && <>
            <button type="button" className="linkish" onClick={() => { setMode('login'); setErr(''); }}>Back to log in</button>
            <p className="dim" style={{ fontSize: 12, margin: 0, lineHeight: 1.5 }}>Lost the recovery code too? On this computer, open a terminal in the project folder and run <span className="mono">bun factory/dashboard/reset-password.ts</span>, then open the dashboard and create a new password.</p>
          </>}
        </div>
      </form>
    </div>
  );
}

/** Sidebar footer: change password, new recovery code, log out. */
export function AccountMenu() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState(''); const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const [err, setErr] = useState(''); const [rec, setRec] = useState<string | null>(null);
  const reset = () => { setCur(''); setPw(''); setPw2(''); setErr(''); setRec(null); };
  const change = async () => {
    setErr('');
    if (pw !== pw2) { setErr('The two new passwords are not the same.'); return; }
    try { await api('/auth/change', { body: { current: cur, password: pw } }); toast('Password changed. Other devices are logged out.'); setOpen(false); reset(); } catch (e) { setErr((e as Error).message); }
  };
  const newCode = async () => { setErr(''); try { const r = await api<any>('/auth/recovery', { body: { password: cur } }); setRec(r.recovery); } catch (e) { setErr((e as Error).message); } };
  const confirm = useConfirm();
  const logout = async () => {
    if (!(await confirm({ title: 'Log out?', text: 'You need the dashboard password to open it again on this device.', ok: 'Log out' }))) return;
    await api('/auth/logout', { body: {} }).catch(() => {}); window.dispatchEvent(new Event('rf-login'));
  };
  return (
    <>
      <div className="account">
        <button className="btn sm ghost" onClick={() => { reset(); setOpen(true); }}><I.key /> <span className="lbl">Password</span></button>
        <button className="btn sm ghost" onClick={logout}><I.logout /> <span className="lbl">Log out</span></button>
      </div>
      {open && <Modal title="Password & recovery" onClose={() => setOpen(false)} footer={<><button className="btn ghost" onClick={() => setOpen(false)}>Close</button><button className="btn primary" disabled={!cur || !pw} onClick={change}><I.check /> Change password</button></>}>
        <div className="stack" style={{ gap: 12 }}>
          <Field label="Current password"><input className="input" type="password" autoComplete="current-password" value={cur} onChange={(e) => setCur(e.target.value)} autoFocus /></Field>
          <Field label="New password" hint="At least 8 characters. Every other device is logged out."><input className="input" type="password" autoComplete="new-password" value={pw} onChange={(e) => setPw(e.target.value)} /></Field>
          <Field label="Type the new password again"><input className="input" type="password" autoComplete="new-password" value={pw2} onChange={(e) => setPw2(e.target.value)} /></Field>
          {err && <div className="note warn">{err}</div>}
          <div className="sep" />
          <div className="row between"><span className="muted" style={{ fontSize: 13.5 }}>Lost your recovery code? Make a new one (needs the current password).</span><button className="btn sm" disabled={!cur} onClick={newCode}>New recovery code</button></div>
          {rec && <div className="stack" style={{ gap: 6 }}><div className="recovery mono">{rec}</div><button className="btn sm" onClick={() => copy(rec, toast, 'Recovery code copied')}><I.copy /> Copy · the old code no longer works</button></div>}
        </div>
      </Modal>}
    </>
  );
}
