import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, getRecord, requireOwner, todayIso, upsertRecord } from '@/lib/server/appOwner';

export const dynamic = 'force-dynamic';

const METHODS = ['cash', 'upi', 'bank', 'card', 'other'];

/** Marks one fee invoice as paid: { method, reference? }. The same change the website's "Mark paid" makes. */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { method?: string; reference?: string } | null;
  const method = String(body?.method ?? '');
  if (!ID.test(id) || !METHODS.includes(method)) return json({ error: 'Choose how they paid.' }, 400);
  const reference = String(body?.reference ?? '').trim().slice(0, 80);

  const { tx } = await db();
  const out = await tx(async (q) => {
    const inv = await getRecord<Record<string, unknown> & { status: string; centerId: string }>(q, ws, 'invoices', id);
    if (!inv) return { error: 'Invoice not found.', status: 404 };
    if (inv.status === 'paid') return { error: 'This invoice is already paid.', status: 409 };
    if (inv.status === 'void') return { error: 'This invoice was cancelled.', status: 409 };
    const updated = { ...inv, status: 'paid', paidOn: todayIso(ws), method, ...(reference ? { reference } : {}) };
    await upsertRecord(q, ws, 'invoices', id, inv.centerId ?? null, updated);
    return { invoice: updated };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json({ ok: true, invoice: out.invoice });
}
