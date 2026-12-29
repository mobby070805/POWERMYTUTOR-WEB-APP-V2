'use client';

import { Clock, Smartphone } from 'lucide-react';
import Link from 'next/link';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { planById } from '@/lib/plans';
import { useAccount } from '@/lib/store';

/** The phone app on Google Play (same account works there). */
export const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.powermytutor.app';

/** Every day of the free trial: how many days are left, at the top of every page (Admin only). */
export function TrialBanner() {
  const account = useAccount();
  const t = account?.billing.trial;
  const pre = account?.billing.prepaid;
  if (!account || account.user.role !== 'owner') return null;
  // Paid by hand and close to the end: remind them to pay again (2 days before a month, 7 before a year).
  if (pre?.remind && !t?.active) {
    const last = pre.daysLeft <= 1;
    return (
      <div className="no-print mx-auto w-full max-w-content px-4 pt-4 sm:px-8">
        <div className={`flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm ${last ? 'bg-danger/10 text-danger' : 'bg-brand/10 text-ink'}`}>
          <Clock className="h-4 w-4 shrink-0" />
          <span className="flex-1">
            <b>{last ? 'Your plan ends today.' : `Your plan ends in ${pre.daysLeft} days.`}</b> Renew to keep access for everyone.
          </span>
          <Link href="/settings#billing" className="btn btn-primary btn-sm">Pay now</Link>
        </div>
      </div>
    );
  }
  if (!t?.active) return null;
  const plan = planById(account.billing.plan);
  const last = t.daysLeft <= 1;
  return (
    <div className="no-print mx-auto w-full max-w-content px-4 pt-4 sm:px-8">
    <div className={`flex flex-wrap items-center gap-3 rounded-2xl px-4 py-3 text-sm ${last ? 'bg-danger/10 text-danger' : 'bg-brand/10 text-ink'}`}>
      <Clock className="h-4 w-4 shrink-0" />
      <span className="flex-1">
        <b>{last ? 'Last day of your free trial.' : `Free trial: ${t.daysLeft} days left.`}</b>{' '}
        {plan ? `${plan.name} plan.` : ''}
      </span>
      <Link href="/settings#billing" className="btn btn-primary btn-sm">Choose a plan</Link>
    </div>
    </div>
  );
}

/** "Get the app": a QR code to the phone app, for the Admin (and to show teachers and parents). */
/** Set to true once the app is published on Google Play: the card then shows the QR code. */
const APP_LIVE = false;

export function GetAppCard() {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!APP_LIVE) return;
    QRCode.toDataURL(PLAY_URL, { margin: 1, width: 220, color: { dark: '#1a1a1a', light: '#ffffff' } }).then(setSrc).catch(() => setSrc(''));
  }, []);
  if (!APP_LIVE) {
    return (
      <section className="card card-pad mt-5 flex items-center gap-3">
        <Smartphone className="h-5 w-5 shrink-0 text-ink-muted" />
        <div>
          <h2 className="h2">Mobile app</h2>
          <p className="mt-0.5 text-sm text-ink-muted">Coming soon on Google Play.</p>
        </div>
      </section>
    );
  }
  return (
    <section className="card card-pad mt-5 flex flex-wrap items-center gap-5">
      {src ? <img src={src} alt="QR code for the Power My Tutor app on Google Play" width={132} height={132} className="rounded-xl ring-1 ring-ink/10" /> : <div className="h-[132px] w-[132px] rounded-xl bg-cream-soft" />}
      <div className="min-w-[200px] flex-1">
        <h2 className="h2 flex items-center gap-2"><Smartphone className="h-5 w-5" /> Get the phone app</h2>
        <p className="mt-1 text-sm text-ink-soft">Scan to download from Google Play. Sign in with the same email and password.</p>
        <a href={PLAY_URL} target="_blank" rel="noreferrer" className="btn btn-ghost btn-sm mt-3">Open Google Play</a>
      </div>
    </section>
  );
}
