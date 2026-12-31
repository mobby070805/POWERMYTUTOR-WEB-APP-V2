'use client';

import { KeyRound, LogOut, Trash2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { CardHeader, Field, PageHeader } from '@/components/ui/primitives';
import { ConfirmDialog } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { appApi } from '@/lib/appApi';
import { formatDate } from '@/lib/format';
import { localDay } from '@/lib/region';

/** The phone app's "Password & phones" and "Delete my account", for the Admin on the website. */
export function AccountView() {
  return (
    <div>
      <PageHeader title="Your account"/>
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        <PasswordCard />
        <div className="space-y-4">
          <PhonesCard />
          <DeleteCard />
        </div>
      </div>
    </div>
  );
}

function PasswordCard() {
  const toast = useToast();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (next.length < 8) return setError('The new password must be at least 8 characters.');
    if (next !== again) return setError('The two new passwords don’t match.');
    setBusy(true);
    try {
      await appApi('/api/app/owner/password', { body: { current, next } });
      setCurrent('');
      setNext('');
      setAgain('');
      toast('Password changed');
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className="card card-pad">
      <CardHeader title="Change password" sub="Other devices will be signed out." />
      <form onSubmit={save} className="mt-4 space-y-3">
        <Field label="Current password"><input type="password" className="input" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} /></Field>
        <Field label="New password" hint="At least 8 characters"><input type="password" className="input" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} /></Field>
        <Field label="New password again"><input type="password" className="input" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} /></Field>
        {error && <p className="text-sm text-danger">{error}</p>}
        <button className="btn-primary btn-sm" type="submit" disabled={busy || !current || !next}>
          <KeyRound className="h-4 w-4" strokeWidth={1.8} />
          Change password
        </button>
      </form>
    </section>
  );
}

function PhonesCard() {
  const toast = useToast();
  const [open, setOpen] = useState(false);
  return (
    <section className="card card-pad">
      <CardHeader title="Phones"/>
      <button className="btn-ghost btn-sm mt-4" onClick={() => setOpen(true)}>
        <LogOut className="h-4 w-4" strokeWidth={1.8} />
        Sign out of all other phones
      </button>
      <ConfirmDialog
        open={open}
        onClose={() => setOpen(false)}
        title="Sign out of all other phones?"
        message="All other devices will be signed out. This browser stays signed in."
        confirmLabel="Sign out others"
        destructive={false}
        onConfirm={async () => {
          try {
            const r = await appApi<{ signedOut: number }>('/api/app/auth/logout-others', { body: {} });
            toast(r.signedOut ? `Signed out of ${r.signedOut} other sign-in${r.signedOut === 1 ? '' : 's'}` : 'No other sign-ins');
          } catch (e) {
            toast((e as Error).message, 'error');
          }
          setOpen(false);
        }}
      />
    </section>
  );
}

function DeleteCard() {
  const [sent, setSent] = useState<string | null | undefined>(undefined);
  const [reason, setReason] = useState('');
  const [open, setOpen] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    appApi<{ request: { at: string } | null }>('/api/app/owner/delete-request').then((r) => setSent(r.request?.at ?? null)).catch(() => setSent(null));
  }, []);
  return (
    <section className="card card-pad">
      <CardHeader title="Delete my account" />
      {sent ? (
        <>
          <p className="mt-3 text-sm">Request sent on {formatDate(localDay(sent))}.</p>
          <p className="mt-1 text-[13px] text-ink-muted">We will email you to confirm first.</p>
        </>
      ) : (
        <>
          <p className="mt-3 text-[13px] text-ink-muted">Request deletion of your account and all its data. We will email you to confirm first.</p>
          <Field label="Why are you leaving? (optional)">
            <textarea className="input mt-1 min-h-[70px]" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} placeholder="Tell us in a few words" />
          </Field>
          {error && <p className="mt-2 text-sm text-danger">{error}</p>}
          <button className="btn-sm mt-3 inline-flex items-center gap-1.5 rounded-full border border-danger/30 px-3 py-1.5 font-semibold text-danger hover:bg-danger/5" onClick={() => setOpen(true)} disabled={sent === undefined}>
            <Trash2 className="h-4 w-4" strokeWidth={1.8} />
            Send delete request
          </button>
          <ConfirmDialog
            open={open}
            onClose={() => setOpen(false)}
            title="Ask to delete your account?"
            message="We will email you to confirm first."
            confirmLabel="Send request"
            onConfirm={async () => {
              try {
                await appApi('/api/app/owner/delete-request', { body: { reason } });
                setSent(new Date().toISOString());
              } catch (e) {
                setError((e as Error).message);
              }
              setOpen(false);
            }}
          />
        </>
      )}
    </section>
  );
}
