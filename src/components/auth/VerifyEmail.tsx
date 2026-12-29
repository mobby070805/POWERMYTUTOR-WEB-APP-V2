'use client';

import { Loader2, MailCheck } from 'lucide-react';
import { useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { AuthShell } from './AuthShell';

/** "Check your inbox" after an email sign-up. Moves on by itself once the link has been opened. */
export function VerifyEmail() {
  const params = useSearchParams();
  const [email, setEmail] = useState('');
  const [note, setNote] = useState(params.get('link') === 'expired' ? 'That link has expired or was already used. Send a new one below.' : '');
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);

  useEffect(() => {
    let alive = true;
    const check = async () => {
      const res = await fetch('/api/auth/me', { cache: 'no-store' });
      if (res.status === 401) return window.location.replace('/login?next=/verify-email');
      const me = (await res.json()) as { user: { email: string }; gate: string | null; next: string };
      if (me.gate !== 'verify') return window.location.replace(me.next);
      if (alive) setEmail(me.user.email);
    };
    check();
    // Confirmed on the phone? This tab notices when you come back to it.
    const onFocus = () => document.visibilityState === 'visible' && check();
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      alive = false;
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, []);

  async function resend() {
    setBusy(true);
    setNote('');
    const res = await fetch('/api/auth/verify/resend', { method: 'POST' });
    const json = (await res.json().catch(() => ({}))) as { error?: string; verified?: boolean };
    setBusy(false);
    if (json.verified) return window.location.reload();
    if (!res.ok) return setNote(json.error || 'Couldn’t send the email. Try again.');
    setSent(true);
  }

  if (!email) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-cream-soft text-sm text-ink-muted">
        <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading…
      </div>
    );
  }

  return (
    <AuthShell
      title="Check your"
      accent="inbox"
      footer={
        <button
          className="font-semibold text-ink underline"
          onClick={async () => {
            await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
            window.location.replace('/signup');
          }}
        >
          Wrong email? Start again
        </button>
      }
    >
      <div className="text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-cream-soft">
          <MailCheck className="h-6 w-6" strokeWidth={1.6} />
        </span>
        <p className="mt-4 text-[15px] text-ink-soft">
          We sent a confirmation link to <span className="font-semibold text-ink">{email}</span>. Open it to continue — it works for 24 hours.
        </p>
        <p className="mt-2 text-[13px] text-ink-muted">Not there? Check spam or promotions.</p>
        <button className="btn-ghost mt-5 w-full py-2.5" onClick={resend} disabled={busy || sent}>
          {busy && <Loader2 className="h-4 w-4 animate-spin" />}
          {sent ? 'Sent — check your inbox' : 'Send the link again'}
        </button>
        {note && <p className="mt-3 text-[13px] font-medium text-danger">{note}</p>}
      </div>
    </AuthShell>
  );
}
