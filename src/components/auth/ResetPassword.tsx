'use client';

import { Check } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { Field } from '@/components/ui/primitives';
import { AuthShell, PasswordInput, SubmitButton } from './AuthShell';

export function ResetPassword() {
  const token = useSearchParams().get('token') ?? '';
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/auth/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, password }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => ({}))) as { error?: string; next?: string } | undefined;
    if (!res || !res.ok) {
      setError(json?.error || 'Couldn’t reach the server. Try again.');
      setBusy(false);
      return;
    }
    window.location.replace(json?.next || '/dashboard');
  }

  return (
    <AuthShell
      title="Choose a new"
      accent="password"
      sub="You’ll be signed out everywhere else."
      footer={
        <Link href="/forgot-password" className="font-semibold text-ink underline">
          Need a new link?
        </Link>
      }
    >
      {!token ? (
        <p className="text-center text-sm text-ink-soft">This link is incomplete. Open the link from the email again, or ask for a new one.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          <Field label="New password">
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" />
            <span className={`mt-1.5 flex items-center gap-1 text-[12px] ${password.length >= 8 ? 'text-green' : 'text-ink-muted'}`}>
              <Check className="h-3.5 w-3.5" strokeWidth={2.4} /> At least 8 characters
            </span>
          </Field>
          {error && <p className="text-[13px] font-medium text-danger">{error}</p>}
          <SubmitButton busy={busy}>Save and log in</SubmitButton>
        </form>
      )}
    </AuthShell>
  );
}
