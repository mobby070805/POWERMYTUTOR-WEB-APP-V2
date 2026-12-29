import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, requireOwner, todayIso } from '@/lib/server/appOwner';
import { applyLateFees, lateFeeList, lateFeeSettings, saveLateFeeSettings, waiveLateFee } from '@/lib/server/appLateFee';

export const dynamic = 'force-dynamic';

/** Late fee settings and the late fees added so far. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { query } = await db();
  return json({ today: todayIso(ws), settings: await lateFeeSettings(query, ws), fees: await lateFeeList(query, ws) });
}

/**
 *   { action: 'settings', enabled, amount, graceDays }   switching on starts from today's due dates
 *   { action: 'waive', invoiceId }                       removes the late fee from that bill
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const today = todayIso(ws);

  if (b?.action === 'settings') {
    const enabled = b.enabled === true;
    const amount = Math.round(Number(b.amount));
    const graceDays = Math.round(Number(b.graceDays));
    if (enabled && (!Number.isFinite(amount) || amount < 1 || amount > 1_000_000)) return json({ error: 'Enter the late fee amount.' }, 400);
    if (!Number.isFinite(graceDays) || graceDays < 0 || graceDays > 90) return json({ error: 'Grace days must be 0 to 90.' }, 400);
    const { query } = await db();
    const before = await lateFeeSettings(query, ws);
    // Switching on (again) starts from bills due today onwards; changing amount / days keeps the start date.
    const since = enabled ? (before.enabled && before.since ? before.since : today) : '';
    await saveLateFeeSettings(query, ws, { enabled, amount: enabled ? amount : before.amount || 0, graceDays, since });
    const added = enabled ? await applyLateFees(ws, today) : 0;
    return json({ ok: true, added });
  }

  if (b?.action === 'waive') {
    const invoiceId = String(b.invoiceId ?? '');
    if (!ID.test(invoiceId)) return json({ error: 'Bill not found.' }, 404);
    const out = await waiveLateFee(ws, invoiceId);
    if ('error' in out) return json({ error: out.error }, out.status);
    return json({ ok: true });
  }
  return json({ error: 'Unknown action.' }, 400);
}
