'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Field } from '@/components/ui/primitives';
import { AuthShell, PasswordInput, SubmitButton, safeNext } from './AuthShell';
import { SignInAs } from './SignInAs';
import { GOOGLE_ERRORS, GoogleButton, OrDivider } from './GoogleButton';

export function LoginForm({ google }: { google: boolean }) {
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(GOOGLE_ERRORS[params.get('error') ?? ''] ?? '');
  const verified = params.get('verified') === '1';
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; next?: string };
      if (!res.ok) throw new Error(json.error || 'Couldn’t log in. Try again.');
      // Unfinished steps (confirm email, pay, set up) come first; otherwise back to where they were.
      window.location.replace(json.next && json.next !== '/dashboard' ? json.next : safeNext(params.get('next'), '/dashboard'));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Couldn’t log in. Try again.');
      setBusy(false);
    }
  }

  return (
    <AuthShell
      title="Welcome"
      accent="back"
      sub="Log in to your center."
      footer={
        <>
          New to Power My Tutor?{' '}
          <Link href="/signup" className="font-semibold text-ink underline">
            Create an account
          </Link>
        </>
      }
    >
      <SignInAs current="owner" />
      {verified && (
        <p className="mb-4 rounded-2xl bg-cream-soft px-3.5 py-2.5 text-[13px] font-medium text-ink">Email confirmed. Log in to continue.</p>
      )}
      {google && (
        <>
          <GoogleButton next={params.get('next')} />
          <OrDivider />
        </>
      )}
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Email">
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        </Field>
        <Field label="Password">
          <PasswordInput value={password} onChange={setPassword} autoComplete="current-password" />
          <Link href="/forgot-password" className="mt-1.5 inline-block text-[12px] font-medium text-ink-muted underline hover:text-ink">
            Forgot password?
          </Link>
        </Field>
        {error && <p className="text-[13px] font-medium text-danger">{error}</p>}
        <SubmitButton busy={busy}>Log in</SubmitButton>
      </form>
    </AuthShell>
  );
}
