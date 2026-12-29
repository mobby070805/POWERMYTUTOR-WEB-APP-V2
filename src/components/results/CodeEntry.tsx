'use client';

import { KeyRound, Loader2 } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/**
 * "Enter the exam password": the center sends each batch's parents a password per exam. A valid one
 * opens that exam for the parent's batch and is remembered on this phone.
 */
export function CodeEntry({ slug, compact }: { slug: string; compact?: boolean }) {
  const router = useRouter();
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/results/unlock', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ slug, code }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => ({}))) as { error?: string; batchId?: string; groupId?: string; test?: string } | undefined;
    setBusy(false);
    if (!res || !res.ok || !json?.batchId) return setError(json?.error || 'Couldn’t check the password. Check your connection and try again.');
    setCode('');
    const q = new URLSearchParams({ batch: json.batchId, type: json.groupId ?? '', test: json.test ?? '' });
    router.replace(`?${q}`, { scroll: false });
    router.refresh();
  }

  return (
    <form
      onSubmit={submit}
      className={compact ? 'flex flex-col gap-2 sm:flex-row sm:items-start' : 'rounded-3xl bg-white p-6 text-center ring-1 ring-ink/[0.06] sm:p-8'}
      noValidate
    >
      {!compact && (
        <>
          <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-cream-soft">
            <KeyRound className="h-6 w-6" strokeWidth={1.6} />
          </span>
          <h1 className="mt-4 font-display text-[1.4rem] font-extrabold leading-tight">Enter the exam password</h1>
          <p className="mx-auto mt-1 max-w-xs text-sm text-ink-muted">Your center sends a password with each exam’s results. It opens your child’s batch.</p>
        </>
      )}
      <div className={compact ? 'flex-1' : 'mx-auto mt-5 max-w-xs'}>
        <input
          className={`input num text-center text-lg tracking-[0.2em] ${error ? 'input-error' : ''}`}
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          maxLength={20}
          placeholder="Exam password"
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, '').slice(0, 20))}
          aria-label="Exam password"
        />
        {error && <p className="mt-2 text-[13px] font-medium text-danger">{error}</p>}
      </div>
      <button className={`btn-primary ${compact ? 'btn-sm shrink-0 py-2.5' : 'mx-auto mt-3 w-full max-w-xs py-2.5'}`} disabled={busy || code.length < 4}>
        {busy && <Loader2 className="h-4 w-4 animate-spin" />}
        {compact ? 'Open' : 'Open results'}
      </button>
    </form>
  );
}
