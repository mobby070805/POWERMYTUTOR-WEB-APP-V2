'use client';

import { GoogleLogo } from '@/components/ui/GoogleLogo';

/** "Continue with Google" — a full-page redirect to Google and back (no popup, no Google script). */
export function GoogleButton({ next }: { next?: string | null }) {
  const href = `/api/auth/google${next ? `?next=${encodeURIComponent(next)}` : ''}`;
  return (
    <a href={href} className="btn-ghost w-full gap-2.5 bg-white py-2.5 font-semibold">
      <GoogleLogo className="h-[18px] w-[18px]" />
      Continue with Google
    </a>
  );
}

export function OrDivider() {
  return (
    <div className="my-5 flex items-center gap-3 text-[12px] text-ink-faint" aria-hidden>
      <span className="h-px flex-1 bg-ink/10" />
      or with email
      <span className="h-px flex-1 bg-ink/10" />
    </div>
  );
}

/** Messages for the ?error= codes the Google callback sends back to /login. */
export const GOOGLE_ERRORS: Record<string, string> = {
  google_off: 'Google sign-in isn’t available right now. Use your email and password.',
  google_cancelled: 'Google sign-in was cancelled.',
  google_state: 'That sign-in link expired. Try “Continue with Google” again.',
  google_failed: 'Google didn’t complete the sign-in. Try again.',
  google_unverified: 'That Google account’s email isn’t verified with Google.',
  google_mismatch: 'This email is already linked to a different Google account.',
  signups_closed: 'Sign-ups are closed right now.',
};
