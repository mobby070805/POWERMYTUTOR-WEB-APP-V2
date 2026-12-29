'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { AuthShell, PasswordInput } from '@/components/auth/AuthShell';
import { SignInAs } from '@/components/auth/SignInAs';
import { Field } from '@/components/ui/primitives';
import { portalApi } from '@/lib/portalApi';

type Door = 'teacher' | 'family';

/**
 * Teacher and parent sign-in on the web, with the SAME login as the phone app: institute code, then the
 * mobile number (teacher) or student ID (parent), and the password the institute gave.
 */
export function AppLogin() {
  const params = useSearchParams();
  // "Add another child" from a parent's pages: the child signed in now stays, to switch back.
  const adding = params.get('add') === 'child';
  const [door, setDoor] = useState<Door>(params.get('as') === 'teacher' && !adding ? 'teacher' : 'family');
  const [code, setCode] = useState('');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [forgot, setForgot] = useState(false);
  const [sent, setSent] = useState('');
  const isTeacher = door === 'teacher';

  useEffect(() => {
    const saved = window.localStorage.getItem('pmt_code');
    if (saved) setCode(saved);
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setSent('');
    if (!code.trim() || !login.trim()) return setError(`Enter the institute code and your ${isTeacher ? 'mobile number' : 'student ID'}.`);
    setBusy(true);
    try {
      if (forgot) {
        await portalApi('/api/app/auth/reset-request', { body: { door, code: code.trim(), login: login.trim() } });
        setSent('Request sent to your institute.');
        return;
      }
      const r = await portalApi<{ role: Door }>('/api/app/auth/login', { body: { web: true, door, code: code.trim(), login: login.trim(), password, addChild: adding && door === 'family' } });
      window.localStorage.setItem('pmt_code', code.trim().toUpperCase());
      const home = r.role === 'teacher' ? '/teach' : '/family';
      const next = params.get('next');
      window.location.replace(next && next.startsWith(home) ? next : home);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title={adding ? 'Add another' : 'Welcome'}
      accent={adding ? 'child' : 'back'}
      sub={adding ? 'Sign in with the other child’s student ID.' : 'Log in to your institute.'}
      footer={adding ? <Link className="font-semibold text-ink underline" href="/family">Back</Link> : <>New academy? <Link className="font-semibold text-ink underline" href="/signup">Create an account</Link></>}
    >
      {!adding && <SignInAs current={door} onPick={(d) => { setDoor(d); setError(''); setSent(''); }} />}
      <form className="space-y-4" onSubmit={submit}>
        <Field label="Institute code" hint="Given by your institute">
          <input className="input uppercase" autoCapitalize="characters" autoComplete="organization" value={code} onChange={(e) => setCode(e.target.value.toUpperCase().replace(/\s/g, ''))} placeholder="e.g. MATHS1" />
        </Field>
        <Field label={isTeacher ? 'Mobile number' : 'Student ID'}>
          <input className="input" inputMode={isTeacher ? 'tel' : 'text'} autoComplete="username" value={login} onChange={(e) => setLogin(e.target.value)} placeholder={isTeacher ? 'Mobile number' : 'e.g. STU-2007'} />
        </Field>
        {!forgot && (
          <Field label="Password">
            <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
          </Field>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
        {sent && <p className="text-sm text-green">{sent}</p>}
        <button className="btn btn-primary w-full" disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />} {forgot ? 'Ask my institute to reset it' : 'Sign in'}
        </button>
        <button type="button" className="w-full text-center text-sm text-ink-muted hover:text-ink" onClick={() => { setForgot((v) => !v); setError(''); setSent(''); }}>
          {forgot ? 'Back to sign in' : 'Forgot password?'}
        </button>
      </form>
    </AuthShell>
  );
}
