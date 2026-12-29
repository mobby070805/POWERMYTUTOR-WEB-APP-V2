'use client';

import { MailCheck } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { Field } from '@/components/ui/primitives';
import { AuthShell, SubmitButton } from './AuthShell';

export function ForgotPassword() {
  const [email, setEmail] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/auth/forgot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => ({}))) as { error?: string } | undefined;
    setBusy(false);
    if (!res || !res.ok) return setError(json?.error || 'Couldn’t reach the server. Try again.');
    setDone(true);
  }

  return (
    <AuthShell
      title="Reset your"
      accent="password"
      sub={done ? undefined : 'Enter your account email and we’ll send you a link to choose a new password.'}
      footer={
        <Link href="/login" className="font-semibold text-ink underline">
          Back to log in
        </Link>
      }
    >
      {done ? (
        <div className="text-center">
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-cream-soft">
            <MailCheck className="h-6 w-6" strokeWidth={1.6} />
          </span>
          <p className="mt-4 text-[15px] text-ink-soft">
            If an account exists for <span className="font-semibold text-ink">{email}</span>, a reset link is on its way. It works for 1 hour.
          </p>
          <p className="mt-2 text-[13px] text-ink-muted">Signed up with Google? Just use “Continue with Google” — there’s no password to reset.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="Email">
            <input className="input" type="email" autoComplete="email" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} required />
          </Field>
          {error && <p className="text-[13px] font-medium text-danger">{error}</p>}
          <SubmitButton busy={busy}>Send reset link</SubmitButton>
        </form>
      )}
    </AuthShell>
  );
}
