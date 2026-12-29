/**
 * Housekeeping for the database (server only): clears rows that are only needed for a while, so the
 * tables stay small. Never touches customer data (`records`, `workspaces`, `users`).
 *
 * Runs when the server starts and every 6 hours while it's awake. Postgres' own autovacuum then
 * reclaims the space.
 */
import type { Query } from './db';

const SIX_HOURS = 6 * 3600_000;

export async function housekeeping(query: Query) {
  const run = async (sql: string) => {
    try {
      const r = (await query(sql)) as unknown as { rowCount?: number; affectedRows?: number };
      return Number(r.rowCount ?? r.affectedRows ?? 0);
    } catch (e) {
      console.error('housekeeping', e);
      return 0;
    }
  };
  const removed = {
    sessions: await run(`delete from sessions where expires_at < now()`),
    emailLinks: await run(`delete from email_tokens where expires_at < now() - interval '1 day'`),
    loginAttempts: await run(`delete from login_attempts where window_start < now() - interval '1 day'`),
    // Dodo retries for up to a few days; a month of ids is plenty to recognise duplicates.
    webhookEvents: await run(`delete from webhook_events where received_at < now() - interval '30 days'`),
  };
  return removed;
}

export function scheduleHousekeeping(query: Query) {
  const g = globalThis as unknown as { __pmtHousekeeping?: ReturnType<typeof setInterval> };
  if (g.__pmtHousekeeping) return;
  // Trial and plan reminder emails ride along (each is sent once; see planReminders.ts).
  const reminders = () =>
    import('./planReminders')
      .then((m) => m.runPlanReminders(query))
      .catch((e) => console.error('plan reminders', e));
  void housekeeping(query);
  void reminders();
  g.__pmtHousekeeping = setInterval(() => {
    void housekeeping(query);
    void reminders();
  }, SIX_HOURS);
  // Don't keep an idle server awake just for this.
  g.__pmtHousekeeping.unref?.();
}
