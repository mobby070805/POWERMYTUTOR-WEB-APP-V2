'use client';

import { Check } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Field } from '@/components/ui/primitives';
import { AuthShell, PasswordInput, SubmitButton } from './AuthShell';
import { GoogleButton, OrDivider } from './GoogleButton';

export function SignupForm({ google, password: passwordAllowed }: { google: boolean; password: boolean }) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<{ text: string; field?: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const json = (await res.json().catch(() => ({}))) as { error?: string; field?: string; next?: string };
      if (!res.ok) {
        setError({ text: json.error || 'Couldn’t create the account. Try again.', field: json.field });
        setBusy(false);
        return;
      }
      window.location.replace((json as { next?: string }).next || '/verify-email');
    } catch {
      setError({ text: 'Couldn’t reach the server. Check your connection and try again.' });
      setBusy(false);
    }
  }

  const long = password.length >= 8;

  return (
    <AuthShell
      title="Run your center,"
      accent="simply"
      sub="Students, batches, exams, attendance and fees in one place. Your data stays private to your center."
      footer={
        <>
          Already have an account?{' '}
          <Link href="/login" className="font-semibold text-ink underline">
            Log in
          </Link>
        </>
      }
    >
      {google && <GoogleButton />}
      {google && passwordAllowed && <OrDivider />}
      {!passwordAllowed && !google && <p className="text-center text-sm text-ink-soft">Sign-ups open shortly. Please check back soon.</p>}
      {passwordAllowed && (
      <form onSubmit={submit} className="space-y-4" noValidate>
        <Field label="Your name" error={error?.field === 'name' ? error.text : undefined}>
          <input className="input" autoComplete="name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Lakshmi Raghavan" />
        </Field>
        <Field label="Work email" error={error?.field === 'email' ? error.text : undefined}>
          <input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@yourcenter.in" />
        </Field>
        <Field label="Password" error={error?.field === 'password' ? error.text : undefined}>
          <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" invalid={error?.field === 'password'} />
          <span className={`mt-1.5 flex items-center gap-1 text-[12px] ${long ? 'text-green' : 'text-ink-muted'}`}>
            <Check className="h-3.5 w-3.5" strokeWidth={2.4} /> At least 8 characters
          </span>
        </Field>
        {error && !error.field && <p className="text-[13px] font-medium text-danger">{error.text}</p>}
        <SubmitButton busy={busy}>Create account</SubmitButton>
      </form>
      )}
      <p className="mt-5 text-center text-[12px] text-ink-muted">Next: choose a plan, then set up your center.</p>
    </AuthShell>
  );
}
