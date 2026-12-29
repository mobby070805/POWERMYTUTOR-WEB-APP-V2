import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, getRecord, requireOwner, upsertRecord } from '@/lib/server/appOwner';
import { PE } from '@/lib/server/appSchool';

export const dynamic = 'force-dynamic';

/**
 * Subjects in the phone app, saved exactly like the website's Subjects page (records kind 'subjects').
 *   { action: 'save', centerId, id?, name, code?, description? }
 *   { action: 'delete', id }  → refused while exams use it; teachers stop teaching it
 */
interface Subject { id: string; centerId: string; name: string; code: string; description: string }
interface Teacher { id: string; subjectIds?: string[]; [k: string]: unknown }
const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (k: string, n: number) => String(b?.[k] ?? '').trim().slice(0, n);
  const { tx } = await db();

  if (b?.action === 'save') {
    const centerId = str('centerId', 160);
    const id = str('id', 160);
    const name = str('name', 60);
    if (!ID.test(centerId)) return json({ error: 'Branch not found.' }, 404);
    if (id && !ID.test(id)) return json({ error: 'Subject not found.' }, 404);
    if (name.length < 2) return json({ error: 'Enter the subject’s name.' }, 400);
    const out = await tx(async (q) => {
      if (!(await getRecord(q, ws, 'centers', centerId))) return { error: 'Branch not found.', status: 404 };
      const existing = id ? await getRecord<Subject>(q, ws, 'subjects', id) : null;
      if (id && !existing) return { error: 'Subject not found.', status: 404 };
      const { rows } = await q<{ id: string; data: unknown }>(`select id, data from records where workspace_id = $1 and kind = 'subjects' and center_id = $2`, [ws, existing?.centerId ?? centerId]);
      if (rows.some((r) => r.id !== id && parse<Subject>(r.data).name.trim().toLowerCase() === name.toLowerCase())) return { error: 'That subject already exists.', status: 409 };
      if (existing && existing.name === PE && name !== PE) return { error: 'Physical Education can’t be renamed.', status: 400 };
      const item: Subject = {
        id: existing?.id ?? newId('sub'),
        centerId: existing?.centerId ?? centerId,
        name,
        code: (str('code', 8) || name.slice(0, 4)).toUpperCase(),
        description: b?.description !== undefined ? str('description', 200) : existing?.description ?? '',
      };
      await upsertRecord(q, ws, 'subjects', item.id, item.centerId, item);
      return { ok: true, subject: item };
    });
    if ('error' in out) return json({ error: out.error }, out.status);
    return json(out);
  }

  if (b?.action === 'delete') {
    const id = str('id', 160);
    if (!ID.test(id)) return json({ error: 'Subject not found.' }, 404);
    const out = await tx(async (q) => {
      const s = await getRecord<Subject>(q, ws, 'subjects', id);
      if (!s) return { error: 'Subject not found.', status: 404 };
      if (s.name === PE) return { error: 'Physical Education stays: it’s on every report card.', status: 400 };
      const { rows } = await q<{ n: number }>(`select count(*)::int as n from records where workspace_id = $1 and kind = 'exams' and data->>'subjectId' = $2`, [ws, id]);
      const n = Number(rows[0]?.n ?? 0);
      if (n) return { error: `${n} exam${n === 1 ? '' : 's'} use this subject.`, status: 409 };
      const { rows: tr } = await q<{ id: string; center_id: string | null; data: unknown }>(`select id, center_id, data from records where workspace_id = $1 and kind = 'teachers'`, [ws]);
      for (const r of tr) {
        const t = parse<Teacher>(r.data);
        if (t.subjectIds?.includes(id)) await upsertRecord(q, ws, 'teachers', r.id, r.center_id, { ...t, subjectIds: t.subjectIds.filter((x) => x !== id) });
      }
      await q(`delete from app_subject_teachers where workspace_id = $1 and subject_id = $2`, [ws, id]);
      await q(`delete from records where workspace_id = $1 and kind = 'subjects' and id = $2`, [ws, id]);
      await q(`update workspaces set updated_at = now(), last_active_at = now() where id = $1`, [ws]);
      return { ok: true };
    });
    if ('error' in out) return json({ error: out.error }, out.status);
    return json(out);
  }
  return json({ error: 'Unknown action.' }, 400);
}
