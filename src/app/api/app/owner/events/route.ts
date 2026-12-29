import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { DATE, ID, requireOwner } from '@/lib/server/appOwner';
import { familiesOf, notify } from '@/lib/server/appNotify';

export const dynamic = 'force-dynamic';

const EVENT_KINDS = ['recital', 'tournament', 'grading', 'competition', 'other'] as const;
const RESULTS = ['Winner', 'Runner-up', 'Third place', 'Passed', 'Participated', 'Absent'] as const;
const KIND_LABEL: Record<string, string> = { recital: 'Recital / show', tournament: 'Tournament', grading: 'Belt grading / exam', competition: 'Competition', other: 'Event' };
const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
const day = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** All events (newest first) with who takes part and their results. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const { rows } = await (await db()).query<{ id: string; center_id: string | null; kind: string; title: string; event_date: string; place: string; student_ids: unknown; results: unknown; results_at: string | null }>(
    `select id, center_id, kind, title, event_date, place, student_ids, results, results_at from app_events where workspace_id = $1 order by event_date desc limit 100`,
    [auth.user.workspaceId],
  );
  return json({
    events: rows.map((e) => ({ id: e.id, centerId: e.center_id, kind: e.kind, title: e.title, date: e.event_date, place: e.place, studentIds: parse<string[]>(e.student_ids), results: parse<Record<string, string>>(e.results), resultsGiven: !!e.results_at })),
  });
}

/**
 *   { action: 'create', kind, title, date, place, studentIds }
 *   { action: 'results', id, results: { studentId: 'Winner' | 'Passed' | … } }   → certificates + parents told
 *   { action: 'delete', id }
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { query, tx } = await db();
  const active = async () => {
    const { rows } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students'`, [ws]);
    return new Map(rows.map((r) => parse<{ id: string; name: string; status: string; centerId: string }>(r.data)).filter((s) => s.status === 'active').map((s) => [s.id, s]));
  };

  if (b?.action === 'create') {
    const kind = String(b.kind ?? '');
    const title = String(b.title ?? '').trim().slice(0, 100);
    const date = String(b.date ?? '');
    const place = String(b.place ?? '').trim().slice(0, 100);
    if (!(EVENT_KINDS as readonly string[]).includes(kind)) return json({ error: 'Choose the type of event.' }, 400);
    if (!title) return json({ error: 'Give the event a name.' }, 400);
    if (!DATE.test(date)) return json({ error: 'Choose the date.' }, 400);
    const students = await active();
    const ids = Array.isArray(b.studentIds) ? [...new Set((b.studentIds as unknown[]).map(String))].filter((id) => students.has(id)) : [];
    if (!ids.length) return json({ error: 'Choose who takes part.' }, 400);
    const id = newId('evt');
    await query(`insert into app_events (id, workspace_id, kind, title, event_date, place, student_ids) values ($1, $2, $3, $4, $5, $6, $7::jsonb)`, [id, ws, kind, title, date, place, JSON.stringify(ids)]);
    void familiesOf(ws, ids)
      .then((who) => notify(ws, who, { kind: 'event', title: `${KIND_LABEL[kind]}: ${title}`, body: `On ${day(date)}${place ? ` at ${place}` : ''}. Your child is taking part.`, url: '/family/marks', dedupe: `event:${id}` }))
      .catch(() => undefined);
    return json({ ok: true, id });
  }

  const id = String(b?.id ?? '');
  if (!ID.test(id)) return json({ error: 'Event not found.' }, 404);
  const { rows } = await query<{ title: string; kind: string; event_date: string; student_ids: unknown }>(`select title, kind, event_date, student_ids from app_events where id = $1 and workspace_id = $2`, [id, ws]);
  const ev = rows[0];
  if (!ev) return json({ error: 'Event not found.' }, 404);

  if (b?.action === 'delete') {
    await tx(async (q) => {
      await q(`delete from app_awards where workspace_id = $1 and event_id = $2`, [ws, id]);
      await q(`delete from app_events where id = $1`, [id]);
    });
    return json({ ok: true });
  }

  if (b?.action === 'results') {
    const inEvent = new Set(parse<string[]>(ev.student_ids));
    const raw = (b.results && typeof b.results === 'object' ? b.results : {}) as Record<string, unknown>;
    const results: Record<string, string> = {};
    for (const [sid, r] of Object.entries(raw)) if (inEvent.has(sid) && (RESULTS as readonly string[]).includes(String(r))) results[sid] = String(r);
    if (!Object.keys(results).length) return json({ error: 'Choose a result for at least one student.' }, 400);
    const students = await active();
    const certified = Object.entries(results).filter(([, r]) => r !== 'Absent');
    await tx(async (q) => {
      await q(`update app_events set results = $2::jsonb, results_at = now() where id = $1`, [id, JSON.stringify(results)]);
      // One certificate per child (re-saving replaces the old ones).
      await q(`delete from app_awards where workspace_id = $1 and event_id = $2`, [ws, id]);
      for (const [sid, r] of certified) {
        await q(`insert into app_awards (id, workspace_id, student_id, kind, title, detail, event_id, given_by) values ($1, $2, $3, 'event', $4, $5, $6, $7)`, [
          newId('awd'), ws, sid, `${r} · ${ev.title}`, `${KIND_LABEL[ev.kind] ?? 'Event'} on ${day(ev.event_date)}`, id, auth.user.name || 'Admin',
        ]);
      }
    });
    for (const [sid, r] of certified) {
      const name = students.get(sid)?.name ?? 'Your child';
      void familiesOf(ws, [sid])
        .then((who) => notify(ws, who, { kind: 'award', title: `${name}: ${r} 🎉`, body: `${ev.title}. The certificate is ready in the app.`, url: '/family/marks', dedupe: `evres:${id}:${sid}:${r}` }))
        .catch(() => undefined);
    }
    return json({ ok: true, certificates: certified.length });
  }
  return json({ error: 'Unknown action.' }, 400);
}
