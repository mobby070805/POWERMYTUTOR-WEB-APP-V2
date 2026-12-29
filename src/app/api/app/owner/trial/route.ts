import type { NextRequest } from 'next/server';
import { billingFor } from '@/lib/server/access';
import { json } from '@/lib/server/auth';
import { requireAppRole } from '@/lib/server/appAuth';
import { accessFor } from '@/lib/server/appOwner';
import { startTrial } from '@/lib/server/trial';
import { PLANS } from '@/lib/plans';

export const dynamic = 'force-dynamic';

/**
 * The Admin's plans screen in the app (works while the institute is closed, so they can start the trial).
 * GET → { plans, access, billing }   POST { plan } → starts the 5-day free trial on that plan.
 */
async function owner(req: NextRequest) {
  const auth = await requireAppRole(req, ['owner']);
  if (!auth.user) return { error: auth.error as Response };
  if (!auth.user.emailVerified) return { error: json({ error: 'Confirm your email first. We sent you a link.', gate: 'verify' }, 403) };
  return { user: auth.user };
}

export async function GET(req: NextRequest) {
  const a = await owner(req);
  if (a.error) return a.error;
  const u = a.user;
  const billing = await billingFor({ id: u.subjectId, email: u.login, name: u.name, role: 'owner', workspaceId: u.workspaceId, emailVerified: true });
  return json({ plans: PLANS, access: await accessFor(u.workspaceId), trial: billing.trial, status: billing.status, plan: billing.plan });
}

export async function POST(req: NextRequest) {
  const a = await owner(req);
  if (a.error) return a.error;
  const u = a.user;
  const body = ((await req.json().catch(() => null)) ?? {}) as { plan?: string };
  const su = { id: u.subjectId, email: u.login, name: u.name, role: 'owner', workspaceId: u.workspaceId, emailVerified: true };
  const billing = await billingFor(su);
  if (!billing.trial.available) return json({ error: billing.trial.active ? 'Your free trial is already running.' : 'Your free trial has already been used. Choose a plan to continue.' }, 409);
  const r = await startTrial(u.workspaceId, u.login, String(body.plan ?? ''));
  if ('error' in r) return json({ error: r.error }, 409);
  return json({ ok: true, endsAt: r.endsAt, access: await accessFor(u.workspaceId) });
}
