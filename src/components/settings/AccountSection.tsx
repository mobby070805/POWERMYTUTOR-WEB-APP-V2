'use client';

import { Check, KeyRound, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { PasswordInput } from '@/components/auth/AuthShell';
import { GoogleLogo } from '@/components/ui/GoogleLogo';
import { CardHeader, Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';

interface SignIn {
  email: string;
  hasPassword: boolean;
  google: boolean;
}

/**
 * Settings → Account & sign-in: how this account signs in, and a password. Accounts created with
 * Google have none, so they can add one and then also log in with email + password.
 */
export function AccountSection() {
  const toast = useToast();
  const [info, setInfo] = useState<SignIn | null>(null);
  const [open, setOpen] = useState(false);
  const [current, setCurrent] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState<{ field?: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    fetch('/api/auth/password', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: SignIn | null) => setInfo(j))
      .catch(() => setInfo(null));
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (password !== confirm) return setError({ field: 'confirm', text: 'The two passwords don’t match.' });
    setBusy(true);
    setError(null);
    const res = await fetch('/api/auth/password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ current, password }),
    });
    const json = (await res.json().catch(() => ({}))) as { error?: string; field?: string; created?: boolean };
    setBusy(false);
    if (!res.ok) return setError({ field: json.field, text: json.error || 'Couldn’t save the password.' });
    toast(json.created ? 'Password created — you can now also log in with your email and this password' : 'Password changed — other devices were signed out');
    setInfo((i) => (i ? { ...i, hasPassword: true } : i));
    setOpen(false);
    setCurrent('');
    setPassword('');
    setConfirm('');
  }

  if (!info) return null;
  const long = password.length >= 8;

  return (
    <section id="account" className="card card-pad scroll-mt-24">
      <CardHeader title="Account & sign-in" sub="How you log in to Power My Tutor." />

      <div className="mt-4 divide-y divide-ink/[0.07] rounded-2xl border border-ink/10">
        <div className="flex items-center gap-3 px-4 py-3">
          <GoogleLogo className="h-4 w-4 shrink-0" />
          <span className="flex-1 text-sm">
            Google <span className="text-ink-muted">· {info.email}</span>
          </span>
          <span className={`text-[13px] font-medium ${info.google ? 'text-green' : 'text-ink-muted'}`}>{info.google ? 'Connected' : 'Not used'}</span>
        </div>
        <div className="flex items-center gap-3 px-4 py-3">
          <KeyRound className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.8} />
          <span className="flex-1 text-sm">
            Email + password <span className="text-ink-muted">· {info.email}</span>
          </span>
          {!open && (
            <button className="btn-ghost btn-sm" onClick={() => setOpen(true)}>
              {info.hasPassword ? 'Change password' : 'Create password'}
            </button>
          )}
        </div>
      </div>

      {open && (
        <form onSubmit={submit} className="mt-4 grid max-w-md grid-cols-1 gap-3" noValidate>
          {!info.hasPassword && (
            <p className="text-[13px] text-ink-soft">
              You sign in with Google today. Add a password to also log in with <span className="font-medium text-ink">{info.email}</span> and a password.
            </p>
          )}
          {info.hasPassword && (
            <Field label="Current password" error={error?.field === 'current' ? error.text : undefined}>
              <PasswordInput value={current} onChange={setCurrent} autoComplete="current-password" invalid={error?.field === 'current'} />
            </Field>
          )}
          <Field label={info.hasPassword ? 'New password' : 'Password'} error={error?.field === 'password' ? error.text : undefined}>
            <PasswordInput value={password} onChange={setPassword} autoComplete="new-password" invalid={error?.field === 'password'} />
            <span className={`mt-1.5 flex items-center gap-1 text-[12px] ${long ? 'text-green' : 'text-ink-muted'}`}>
              <Check className="h-3.5 w-3.5" strokeWidth={2.4} /> At least 8 characters
            </span>
          </Field>
          <Field label="Type it again" error={error?.field === 'confirm' ? error.text : undefined}>
            <PasswordInput value={confirm} onChange={setConfirm} autoComplete="new-password" invalid={error?.field === 'confirm'} />
          </Field>
          {error && !error.field && <p className="text-[13px] font-medium text-danger">{error.text}</p>}
          <div className="flex gap-2">
            <button className="btn-ink btn-sm" disabled={busy || !long || !confirm}>
              {busy && <Loader2 className="h-4 w-4 animate-spin" />}
              {info.hasPassword ? 'Change password' : 'Create password'}
            </button>
            <button
              type="button"
              className="btn-ghost btn-sm"
              onClick={() => {
                setOpen(false);
                setError(null);
              }}
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </section>
  );
}
