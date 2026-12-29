import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { requireOwner } from '@/lib/server/appOwner';
import { ACTIVITIES, ACTIVITY_KEYS, type Level, batchActivities, getAcademy, isActivity, levelSets } from '@/lib/server/appActivities';

export const dynamic = 'force-dynamic';

/** What the academy teaches, each batch's activity, and the level lists. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const academy = await getAcademy(ws);
  const { rows } = await (await db()).query<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'batches'`, [ws]);
  return json({
    academy,
    catalog: ACTIVITY_KEYS.map((k) => ({ key: k, label: ACTIVITIES[k].label, marks: ACTIVITIES[k].marks })),
    batchActivity: await batchActivities(ws, rows.map((r) => r.id), academy),
    levels: await levelSets(ws, academy.activities),
  });
}

/**
 *   { action: 'activities', activities: [...], other? }    what the academy teaches
 *   { action: 'tag', tags: { batchId: activity } }           which batch is which (several activities)
 *   { action: 'levels', activity, levels: [{ name, skills: [name] }] }   edit a level list
 *   { action: 'reset-levels', activity }                     back to the ready-made list
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { query } = await db();

  if (b?.action === 'activities') {
    const list = Array.isArray(b.activities) ? [...new Set((b.activities as unknown[]).filter(isActivity))] : [];
    if (!list.length) return json({ error: 'Choose at least one activity.' }, 400);
    const other = String(b.other ?? '').trim().slice(0, 40);
    if (list.includes('other') && !other) return json({ error: 'Type what “Other” is, e.g. Robotics.' }, 400);
    await query(
      `insert into app_academy (workspace_id, activities, other_label, updated_at) values ($1, $2::jsonb, $3, now())
       on conflict (workspace_id) do update set activities = excluded.activities, other_label = excluded.other_label, updated_at = now()`,
      [ws, JSON.stringify(list), list.includes('other') ? other : ''],
    );
    return json({ ok: true });
  }

  if (b?.action === 'tag') {
    const academy = await getAcademy(ws);
    const tags = (b.tags && typeof b.tags === 'object' ? b.tags : {}) as Record<string, unknown>;
    const { rows } = await query<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'batches'`, [ws]);
    const mine = new Set(rows.map((r) => r.id));
    for (const [batchId, act] of Object.entries(tags)) {
      if (!mine.has(batchId) || !isActivity(act) || !academy.activities.includes(act)) continue;
      await query(
        `insert into app_batch_activity (workspace_id, batch_id, activity) values ($1, $2, $3) on conflict (workspace_id, batch_id) do update set activity = excluded.activity`,
        [ws, batchId, act],
      );
    }
    return json({ ok: true });
  }

  if (b?.action === 'levels' || b?.action === 'reset-levels') {
    const activity = b.activity;
    if (!isActivity(activity) || ACTIVITIES[activity].marks) return json({ error: 'This activity uses marks, not levels.' }, 400);
    if (b.action === 'reset-levels') {
      await query(`delete from app_level_sets where workspace_id = $1 and activity = $2`, [ws, activity]);
      return json({ ok: true });
    }
    const raw = Array.isArray(b.levels) ? (b.levels as { name?: unknown; skills?: unknown }[]) : [];
    const levels: Level[] = raw
      .map((l) => ({ name: String(l.name ?? '').trim().slice(0, 60), skills: Array.isArray(l.skills) ? (l.skills as unknown[]).map((s) => String(s).trim().slice(0, 80)).filter(Boolean).slice(0, 15) : [] }))
      .filter((l) => l.name)
      .slice(0, 20)
      .map((l, i) => ({ id: `l${i + 1}`, name: l.name, skills: l.skills.map((s, k) => ({ id: `l${i + 1}s${k + 1}`, name: s })) }));
    if (!levels.length) return json({ error: 'Add at least one level.' }, 400);
    await query(
      `insert into app_level_sets (workspace_id, activity, levels, updated_at) values ($1, $2, $3::jsonb, now())
       on conflict (workspace_id, activity) do update set levels = excluded.levels, updated_at = now()`,
      [ws, activity, JSON.stringify(levels)],
    );
    return json({ ok: true });
  }
  return json({ error: 'Unknown action.' }, 400);
}
