'use client';

import { Eye, EyeOff, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { APP_NAME } from '@/lib/nav';
import { AppLogo } from '@/components/ui/AppLogo';

/** Shared frame for login, sign-up and onboarding: brand, a headline with one green word, a card. */
export function AuthShell({
  title,
  accent,
  sub,
  children,
  footer,
  wide,
  bare,
}: {
  title: string;
  accent: string;
  sub?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  /** true: forms with two columns; 'xl': the pricing page. */
  wide?: boolean | 'xl';
  /** Children sit on the page instead of inside the white card. */
  bare?: boolean;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-cream-soft">
      <header className="mx-auto flex w-full max-w-5xl items-center px-5 py-5 sm:px-8">
        <span className="flex items-center gap-2.5">
          <AppLogo size={32} />
          <span className="font-display text-[15px] font-extrabold tracking-tight">
            {APP_NAME}
          </span>
        </span>
      </header>
      <main className="flex flex-1 items-start justify-center px-4 pb-16 pt-4 sm:items-center sm:pt-0">
        <div className={`w-full ${wide === 'xl' ? 'max-w-5xl' : wide ? 'max-w-2xl' : 'max-w-md'}`}>
          <h1 className="text-center font-display text-[1.9rem] font-extrabold leading-tight tracking-tight sm:text-[2.3rem]">
            {title} <span className="text-green">{accent}</span>
          </h1>
          {sub && <p className="mx-auto mt-2 max-w-md text-center text-[15px] text-ink-muted">{sub}</p>}
          {bare ? <div className="mt-7">{children}</div> : <div className="card mt-7 p-5 shadow-soft sm:p-7">{children}</div>}
          {footer && <div className="mt-5 text-center text-sm text-ink-muted">{footer}</div>}
        </div>
      </main>
    </div>
  );
}

export function PasswordInput({
  value,
  onChange,
  autoComplete,
  invalid,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: 'current-password' | 'new-password';
  invalid?: boolean;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative">
      <input
        className={`input pr-11 ${invalid ? 'input-error' : ''}`}
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        required
      />
      <button
        type="button"
        onClick={() => setShow((s) => !s)}
        className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:text-ink"
        aria-label={show ? 'Hide password' : 'Show password'}
      >
        {show ? <EyeOff className="h-4 w-4" strokeWidth={1.8} /> : <Eye className="h-4 w-4" strokeWidth={1.8} />}
      </button>
    </div>
  );
}

export function SubmitButton({ busy, children }: { busy: boolean; children: React.ReactNode }) {
  return (
    <button type="submit" className="btn-primary w-full py-2.5" disabled={busy}>
      {busy && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

/** Only allow same-site paths as a post-login destination. */
export function safeNext(next: string | null, fallback: string) {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.includes('\\') && !next.startsWith('/login') && !next.startsWith('/signup') ? next : fallback;
}
