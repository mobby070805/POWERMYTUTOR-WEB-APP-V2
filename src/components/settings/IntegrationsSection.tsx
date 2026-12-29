'use client';

import { Check, ExternalLink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { GoogleLogo } from '@/components/ui/GoogleLogo';
import { CardHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { connectGoogleUrl, disconnectGoogle, useGoogleStatus } from '@/lib/google/client';
import { useStore } from '@/lib/store';

const MESSAGES: Record<string, [string, 'success' | 'info' | 'error']> = {
  connected: ['Google Calendar connected — new online batches can get a Meet link automatically', 'success'],
  cancelled: ['Google connection cancelled', 'info'],
  failed: ['Couldn’t connect Google Calendar. Try again.', 'error'],
  not_configured: ['Google Calendar isn’t set up on the server yet — see the setup guide.', 'info'],
};

/** Settings → Integrations: Google Calendar + Meet. */
export function IntegrationsSection() {
  const toast = useToast();
  const { status, refresh } = useGoogleStatus();
  const { batches } = useStore();
  const [busy, setBusy] = useState(false);
  const linked = batches.filter((b) => b.calendarEventId).length;

  // Google sends people back with ?google=connected|cancelled|failed — say what happened, once.
  useEffect(() => {
    const url = new URL(window.location.href);
    const g = url.searchParams.get('google');
    if (!g || !MESSAGES[g]) return;
    toast(...MESSAGES[g]);
    url.searchParams.delete('google');
    url.searchParams.delete('reason');
    window.history.replaceState(null, '', url.toString());
  }, [toast]);

  return (
    <section id="integrations" className="card card-pad scroll-mt-24">
      <CardHeader title="Integrations" sub="Connect the tools your center already uses." />
      <div className="mt-5 rounded-2xl border border-ink/10 p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 items-start gap-3">
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border border-ink/10 bg-white">
              <GoogleLogo className="h-6 w-6" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="font-display text-[15px] font-bold">Google Calendar & Meet</h3>
                {status?.connected && (
                  <span className="pill-green">
                    <Check className="h-3 w-3" strokeWidth={2.4} />
                    Connected
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-[13px] text-ink-muted">
                Each batch becomes a recurring calendar event. Online and hybrid batches get a Google Meet link, and the teacher (and parents, if you choose)
                get calendar invites.
              </p>
              {status?.connected && (
                <p className="mt-1.5 text-[13px] text-ink-soft">
                  Events are created in <span className="font-semibold text-ink">{status.email || 'the connected account'}</span>’s calendar
                  {linked ? ` · ${linked} ${linked === 1 ? 'batch' : 'batches'} linked` : ''}.
                </p>
              )}
            </div>
          </div>
          <div className="shrink-0">
            {status === null ? null : !status.configured ? (
              <span className="pill-outline">Not set up on the server</span>
            ) : status.connected ? (
              <button
                className="btn-ghost btn-sm"
                disabled={busy}
                onClick={async () => {
                  setBusy(true);
                  await disconnectGoogle();
                  refresh();
                  setBusy(false);
                  toast('Google Calendar disconnected. Existing events stay in the calendar.', 'info');
                }}
              >
                Disconnect
              </button>
            ) : (
              <a className="btn-primary btn-sm" href={connectGoogleUrl('/settings#integrations')}>
                <GoogleLogo className="h-4 w-4 rounded-full bg-white p-px" />
                Connect Google
              </a>
            )}
          </div>
        </div>
        {status && !status.configured && (
          <p className="mt-3 rounded-xl bg-cream-soft p-3 text-[13px] text-ink-soft">
            The server needs a Google OAuth client first (a one-time setup by whoever runs Power My Tutor). Until then you can still paste any meeting link —
            Meet, Zoom or Teams — on an online batch. Setup guide: <span className="font-mono text-[12px]">docs/GOOGLE_MEET.md</span>
          </p>
        )}
        {status?.connected && (
          <a
            href="https://calendar.google.com"
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1 text-[13px] font-semibold text-ink hover:underline"
          >
            Open Google Calendar
            <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.8} />
          </a>
        )}
      </div>
    </section>
  );
}
