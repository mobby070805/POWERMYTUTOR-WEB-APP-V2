/**
 * Trial and plan reminder emails (server only). Runs with the housekeeping job (on start and every
 * 6 hours) and from /api/cron/reminders. Each email is sent once: app_plan_reminders remembers it.
 *
 *   trial-soon   free trial ends in 2 days or less
 *   trial-ended  free trial ended in the last 3 days and nothing paid
 *   plan-soon    paid-by-hand time ends soon (2 days for monthly, 7 for yearly)
 *   plan-ended   paid-by-hand time ended in the last 3 days and not paid again
 *
 * Skipped: free access, blocked academies, auto-renew subscriptions, and the FREE_ACCESS_EMAILS list.
 * Only when billing is switched on.
 */
import { OPEN_STATUSES } from '@/lib/plans';
import { billingEnforced } from './access';
import { hasFreeAccess } from './auth';
import type { Query } from './db';
import { emailConfigured, sendPlanEmail } from './email';
import { REMIND_DAYS } from './prepaid';
import { daysLeft } from './trial';

interface Row {
  workspace_id: string;
  email: string;
  name: string;
  trial_ends_at: string | Date | null;
  paid_until: string | Date | null;
  paid_interval: string | null;
  sub_status: string | null;
}

const iso = (d: string | Date | null) => (d ? new Date(d).toISOString() : null);
const DAY = 86_400_000;

export async function runPlanReminders(query: Query, now = Date.now()) {
  if (!billingEnforced()) return { sent: 0 };
  if (!emailConfigured() && process.env.NODE_ENV === 'production') return { sent: 0 };
  const { rows } = await query<Row>(
    `select c.workspace_id, u.email, u.name, c.trial_ends_at, c.paid_until, c.paid_interval, w.sub_status
       from app_workspace_controls c
       join workspaces w on w.id = c.workspace_id
       join users u on u.workspace_id = c.workspace_id and u.role = 'owner' and u.email_verified_at is not null
      where not c.free_access and not c.blocked
        and (c.trial_ends_at > now() - interval '3 days' or c.paid_until > now() - interval '3 days')`,
  );
  const link = `${(process.env.APP_URL?.trim() || 'https://app.powermytutor.com').replace(/\/$/, '')}/billing`;
  let sent = 0;
  for (const r of rows) {
    if (OPEN_STATUSES.includes(r.sub_status ?? 'none') || hasFreeAccess(r.email)) continue;
    const trialEnd = iso(r.trial_ends_at);
    const paidEnd = iso(r.paid_until);
    const paidLeft = daysLeft(paidEnd, now);
    const paidOpen = paidLeft > 0;
    const first = r.name ? r.name.split(' ')[0] : '';
    const hi = first ? `Hi ${first}, ` : '';
    const jobs: { kind: string; ref: string; subject: string; heading: string; body: string }[] = [];

    if (trialEnd && !paidEnd) {
      const left = daysLeft(trialEnd, now);
      if (left > 0 && left <= 2) {
        jobs.push({
          kind: 'trial-soon',
          ref: trialEnd,
          subject: `Your free trial ends in ${left} day${left === 1 ? '' : 's'}`,
          heading: `Your free trial ends in ${left} day${left === 1 ? '' : 's'}`,
          body: `${hi}choose a plan to keep using Power My Tutor. Your data stays as it is.`,
        });
      } else if (left === 0 && now - Date.parse(trialEnd) < 3 * DAY) {
        jobs.push({
          kind: 'trial-ended',
          ref: trialEnd,
          subject: 'Your free trial has ended',
          heading: 'Your free trial has ended',
          body: `${hi}choose a plan to carry on. Your data is safe and opens again as soon as you pay.`,
        });
      }
    }

    if (paidEnd) {
      const remind = REMIND_DAYS[(r.paid_interval as 'month' | 'year') ?? 'month'] ?? 2;
      if (paidOpen && paidLeft <= remind) {
        jobs.push({
          kind: 'plan-soon',
          ref: paidEnd,
          subject: `Your plan ends in ${paidLeft} day${paidLeft === 1 ? '' : 's'}`,
          heading: `Your plan ends in ${paidLeft} day${paidLeft === 1 ? '' : 's'}`,
          body: `${hi}pay for the next ${r.paid_interval === 'year' ? 'year' : 'month'} to keep everyone signed in. Nothing is charged automatically.`,
        });
      } else if (!paidOpen && now - Date.parse(paidEnd) < 3 * DAY) {
        jobs.push({
          kind: 'plan-ended',
          ref: paidEnd,
          subject: 'Your plan has ended',
          heading: 'Your plan has ended',
          body: `${hi}teachers and parents can't sign in until the plan is paid. Your data is safe.`,
        });
      }
    }

    for (const j of jobs) {
      // Claim it first, so two servers (or two runs) never send the same email.
      const claim = (await query(
        `insert into app_plan_reminders (workspace_id, kind, ref) values ($1, $2, $3) on conflict do nothing returning 1 as ok`,
        [r.workspace_id, j.kind, j.ref],
      )) as { rows: unknown[] };
      if (!claim.rows.length) continue;
      try {
        await sendPlanEmail(r.email, j.subject, j.heading, j.body, link);
        sent++;
      } catch (e) {
        // Let the next run try again.
        await query(`delete from app_plan_reminders where workspace_id = $1 and kind = $2 and ref = $3`, [r.workspace_id, j.kind, j.ref]).catch(() => undefined);
        console.error('plan reminder', e);
      }
    }
  }
  return { sent };
}
