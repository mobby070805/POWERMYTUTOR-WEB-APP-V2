import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, getRecord, requireOwner, upsertRecord } from '@/lib/server/appOwner';
import { academicYearFor } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * Academic years in the phone app, saved on the branch exactly like the website's Academic years page.
 *   { action: 'view', centerId, year }  → the year results and Insights show (website: "View")
 *   { action: 'add', centerId, year }   → adds e.g. "2027–28" (website: "Add year")
 */
interface Center { id: string; activeYear?: string; academicYears?: string[]; [k: string]: unknown }

export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const centerId = String(b?.centerId ?? '');
  const raw = String(b?.year ?? '').trim();
  if (!ID.test(centerId)) return json({ error: 'Branch not found.' }, 404);
  if (!/^\d{4}[–-]\d{2}$/.test(raw)) return json({ error: 'Use the format 2027–28.' }, 400);
  const year = raw.replace('-', '–');
  const start = Number(year.slice(0, 4));
  if (String((start + 1) % 100).padStart(2, '0') !== year.slice(5)) return json({ error: `A year runs June to May, e.g. ${start}–${String((start + 1) % 100).padStart(2, '0')}.` }, 400);

  const { tx } = await db();
  const out = await tx(async (q) => {
    const c = await getRecord<Center>(q, ws, 'centers', centerId);
    if (!c) return { error: 'Branch not found.', status: 404 };
    const current = academicYearFor(new Date().toISOString().slice(0, 10));
    const years = c.academicYears?.length ? [...c.academicYears] : [c.activeYear || current];
    if (b?.action === 'add') {
      if (years.includes(year)) return { error: 'That year already exists.', status: 409 };
      await upsertRecord(q, ws, 'centers', centerId, centerId, { ...c, academicYears: [...years, year].sort().reverse(), activeYear: c.activeYear || current });
      return { ok: true };
    }
    if (b?.action === 'view') {
      if (!years.includes(year)) return { error: 'Add that year first.', status: 404 };
      await upsertRecord(q, ws, 'centers', centerId, centerId, { ...c, academicYears: years, activeYear: year });
      return { ok: true };
    }
    return { error: 'Unknown action.', status: 400 };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json(out);
}
