import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { ID, getRecord, requireOwner, upsertRecord } from '@/lib/server/appOwner';
import { defaultBilling } from '@/lib/billing';

export const dynamic = 'force-dynamic';

/**
 * The website's Settings, for the Admin in the phone app. Saved on the branch record (and 'groups' records)
 * exactly like the website's Settings page, so both always show the same.
 *   { action: 'words', centerId, levelLabel, levelLabelPlural }
 *   { action: 'grading', centerId, gradingScale: { aPlus, a, bPlus, b, c }, passPercent, attentionPercent, attendanceAlertPercent }
 *   { action: 'billing', centerId, billing: { day, dueDays, autoCreate, channels, upiId, prefix, note } }
 *   { action: 'group-save', centerId, id?, name, code?, description?, targetCount? }
 *   { action: 'group-archive', id, archived }   { action: 'group-move', id, dir: -1 | 1 }   { action: 'group-delete', id }
 */
type Center = { id: string; code?: string; billing?: Record<string, unknown>; [k: string]: unknown };
interface Group { id: string; centerId: string; name: string; code: string; description: string; order: number; status: 'active' | 'archived'; targetCount: number }
const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
const pct = (v: unknown) => { const n = Number(v); return Number.isFinite(n) && n >= 0 && n <= 100 ? Math.round(n * 10) / 10 : null; };
/** Same as the website: "Unit test" → "UT", "Midterm" → "MIDTE". */
const codeFor = (name: string) => { const w = name.trim().split(/[\s-]+/).filter(Boolean); return w.length > 1 ? w.map((x) => x[0]).join('').slice(0, 5) : name.trim().slice(0, 5); };

export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const str = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
  const { tx } = await db();

  const out = await tx(async (q) => {
    const centerFor = async () => {
      const centerId = str(b?.centerId, 160);
      if (!ID.test(centerId)) return null;
      return getRecord<Center>(q, ws, 'centers', centerId);
    };
    const saveCenter = (c: Center, patch: Record<string, unknown>) => upsertRecord(q, ws, 'centers', c.id, c.id, { ...c, ...patch });

    if (action === 'words') {
      const c = await centerFor();
      if (!c) return { error: 'Branch not found.', status: 404 };
      const levelLabel = str(b?.levelLabel, 24) || 'Class';
      await saveCenter(c, { levelLabel, levelLabelPlural: str(b?.levelLabelPlural, 24) || `${levelLabel}s` });
      return { ok: true };
    }

    if (action === 'grading') {
      const c = await centerFor();
      if (!c) return { error: 'Branch not found.', status: 404 };
      const g = (b?.gradingScale ?? {}) as Record<string, unknown>;
      const keys = ['aPlus', 'a', 'bPlus', 'b', 'c'] as const;
      const vals = keys.map((k) => pct(g[k]));
      if (vals.some((v) => v === null)) return { error: 'Cut-offs must be between 0 and 100.', status: 400 };
      if (vals.some((v, i) => i > 0 && (v as number) >= (vals[i - 1] as number))) return { error: 'Each grade’s cut-off must be lower than the one above it.', status: 400 };
      const [p, a, at] = [pct(b?.passPercent), pct(b?.attentionPercent), pct(b?.attendanceAlertPercent)];
      if (p === null || a === null || at === null) return { error: 'Percentages must be between 0 and 100.', status: 400 };
      const gradingScale = Object.fromEntries(keys.map((k, i) => [k, vals[i]]));
      await saveCenter(c, { gradingScale, passPercent: p, attentionPercent: a, attendanceAlertPercent: at });
      return { ok: true };
    }

    if (action === 'billing') {
      const c = await centerFor();
      if (!c) return { error: 'Branch not found.', status: 404 };
      const x = (b?.billing ?? {}) as Record<string, unknown>;
      const day = Math.round(Number(x.day));
      const dueDays = Math.round(Number(x.dueDays));
      const channels = (Array.isArray(x.channels) ? x.channels : []).filter((v): v is 'whatsapp' | 'email' => v === 'whatsapp' || v === 'email');
      const upiId = str(x.upiId, 60);
      if (!(day >= 1 && day <= 28)) return { error: 'Pick a billing day from 1 to 28.', status: 400 };
      if (![0, 3, 5, 7, 10, 15, 20, 30].includes(dueDays)) return { error: 'Pick when payment is due.', status: 400 };
      if (!channels.length) return { error: 'Pick at least one way to send invoices.', status: 400 };
      if (upiId && !/^[\w.-]{2,}@[a-z]{2,}$/i.test(upiId)) return { error: 'A UPI ID looks like name@bank, e.g. yourcenter@okicici.', status: 400 };
      const base = { ...defaultBilling(String(c.code ?? '')), ...(c.billing ?? {}) };
      const prefix = str(x.prefix, 10).toUpperCase().replace(/[^A-Z0-9-]/g, '') || String(c.code ?? base.prefix ?? 'INV').toUpperCase();
      await saveCenter(c, { billing: { ...base, day, dueDays, autoCreate: x.autoCreate !== false, channels: [...new Set(channels)], upiId, prefix, note: str(x.note, 300) } });
      return { ok: true };
    }

    if (action.startsWith('group-')) {
      const groupsOf = async (centerId: string) => {
        const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'groups' and center_id = $2`, [ws, centerId]);
        return rows.map((r) => parse<Group>(r.data)).sort((x, y) => x.order - y.order);
      };
      if (action === 'group-save') {
        const id = str(b?.id, 160);
        const existing = id ? await getRecord<Group>(q, ws, 'groups', id) : null;
        if (id && (!ID.test(id) || !existing)) return { error: 'Exam type not found.', status: 404 };
        const c = existing ? await getRecord<Center>(q, ws, 'centers', existing.centerId) : await centerFor();
        if (!c) return { error: 'Branch not found.', status: 404 };
        const name = str(b?.name, 40);
        if (name.length < 2) return { error: 'Enter the exam type’s name.', status: 400 };
        const list = await groupsOf(c.id);
        if (list.some((g) => g.id !== id && g.name.toLowerCase() === name.toLowerCase())) return { error: 'That exam type already exists.', status: 409 };
        const target = Math.round(Number(b?.targetCount ?? existing?.targetCount ?? 10));
        const item: Group = {
          id: existing?.id ?? newId('grp'),
          centerId: c.id,
          name,
          code: (str(b?.code, 6) || codeFor(name)).toUpperCase(),
          description: b?.description !== undefined ? str(b?.description, 200) : existing?.description ?? '',
          order: existing?.order ?? list.length + 1,
          status: existing?.status ?? 'active',
          targetCount: Number.isFinite(target) && target >= 1 && target <= 100 ? target : 10,
        };
        await upsertRecord(q, ws, 'groups', item.id, item.centerId, item);
        return { ok: true, group: item };
      }
      const id = str(b?.id, 160);
      const g = ID.test(id) ? await getRecord<Group>(q, ws, 'groups', id) : null;
      if (!g) return { error: 'Exam type not found.', status: 404 };
      if (action === 'group-archive') {
        await upsertRecord(q, ws, 'groups', g.id, g.centerId, { ...g, status: b?.archived === true ? 'archived' : 'active' });
        return { ok: true };
      }
      if (action === 'group-move') {
        const list = await groupsOf(g.centerId);
        const i = list.findIndex((x) => x.id === g.id);
        const j = i + (Number(b?.dir) < 0 ? -1 : 1);
        if (i < 0 || j < 0 || j >= list.length) return { ok: true };
        [list[i], list[j]] = [list[j], list[i]];
        for (const [k, x] of list.entries()) if (x.order !== k + 1) await upsertRecord(q, ws, 'groups', x.id, x.centerId, { ...x, order: k + 1 });
        return { ok: true };
      }
      if (action === 'group-delete') {
        const { rows } = await q<{ n: number }>(`select count(*)::int as n from records where workspace_id = $1 and kind = 'exams' and data->>'groupId' = $2`, [ws, g.id]);
        const n = Number(rows[0]?.n ?? 0);
        if (n) return { error: `${n} exam${n === 1 ? '' : 's'} use this type. Archive it instead.`, status: 409 };
        await q(`delete from records where workspace_id = $1 and kind = 'groups' and id = $2`, [ws, g.id]);
        await q(`update workspaces set updated_at = now(), last_active_at = now() where id = $1`, [ws]);
        return { ok: true };
      }
    }
    return { error: 'Unknown action.', status: 400 };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json(out);
}
