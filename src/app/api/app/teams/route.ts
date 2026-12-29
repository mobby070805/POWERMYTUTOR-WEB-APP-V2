import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { requireAppRole } from '@/lib/server/appAuth';
import { DATE, ID, instituteClosed, todayIso } from '@/lib/server/appOwner';
import { ACTIVITIES, isActivity, levelSets, progressOf, type ActivityKey } from '@/lib/server/appActivities';
import { readSchool } from '@/lib/server/appSchool';
import { teamDetails, teams } from '@/lib/server/appTeams';
import { familiesOf, notify } from '@/lib/server/appNotify';

export const dynamic = 'force-dynamic';

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
const NO_AWARD = ['Participated', 'Absent', 'Lost'];

/** Signed-in principal (all teams) or teacher (the teams they coach); school institutes only. */
async function who(req: NextRequest) {
  const auth = await requireAppRole(req, ['owner', 'teacher']);
  if (!auth.user) return { error: auth.error as Response };
  const u = auth.user;
  if (u.role === 'owner' && !u.emailVerified) return { error: json({ error: 'Confirm your email first.' }, 403) };
  const closed = await instituteClosed(u.workspaceId, u.role === 'owner' ? { id: u.subjectId, email: u.login, name: u.name } : undefined);
  if (closed) return { error: closed };
  return { u, owner: u.role === 'owner', teacherId: String(u.links.teacherId ?? '') };
}

export async function GET(req: NextRequest) {
  const a = await who(req);
  if ('error' in a) return a.error;
  const ws = a.u.workspaceId;
  const { query } = await db();
  const school = await readSchool(ws);
  const all = await teams(query, ws);
  const mine = a.owner ? all : all.filter((t) => t.coachId === a.teacherId);
  const d = await teamDetails(query, ws, mine.map((t) => t.id));
  const { rows: sr } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students'`, [ws]);
  const { rows: cr } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind in ('classes', 'batches')`, [ws]);
  const names = new Map(cr.map((r) => parse<{ id: string; name: string }>(r.data)).map((x) => [x.id, x.name]));
  const students = sr.map((r) => parse<{ id: string; name: string; code: string; classId: string; batchId: string; status: string }>(r.data))
    .filter((s) => s.status === 'active')
    .map((s) => ({ id: s.id, name: s.name, code: s.code, section: `${names.get(s.classId) ?? ''}-${names.get(s.batchId) ?? ''}` }));
  const sports = [...new Set([...(school?.sports ?? []), ...mine.map((t) => t.sport)])].filter(isActivity) as ActivityKey[];
  const memberIds = [...new Set(d.members.map((m) => m.studentId))];
  const { rows: aw } = memberIds.length
    ? await query<{ id: string; student_id: string; kind: string; title: string; detail: string; created_at: string }>(
        `select id, student_id, kind, title, detail, created_at from app_awards where workspace_id = $1 and student_id = any($2) order by created_at desc limit 500`, [ws, memberIds])
    : { rows: [] };
  const { rows: tr } = a.owner ? await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'teachers'`, [ws]) : { rows: [] };
  return json({
    today: todayIso(ws),
    isOwner: a.owner,
    sports: sports.map((k) => ({ key: k, label: ACTIVITIES[k].label })),
    teams: mine,
    ...d,
    students,
    teachers: tr.map((r) => parse<{ id: string; name: string; status?: string }>(r.data)).filter((t) => t.status !== 'inactive').map((t) => ({ id: t.id, name: t.name })),
    levels: await levelSets(ws, sports),
    progress: (await progressOf(ws, memberIds)).filter((p) => sports.includes(p.activity as ActivityKey)),
    awards: aw.map((x) => ({ id: x.id, studentId: x.student_id, kind: x.kind, title: x.title, detail: x.detail, at: new Date(x.created_at).toISOString() })),
  });
}

export async function POST(req: NextRequest) {
  const a = await who(req);
  if ('error' in a) return a.error;
  const ws = a.u.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const action = String(b?.action ?? '');
  const { tx, query } = await db();
  const all = await teams(query, ws);
  const s = (k: string, n: number) => String(b?.[k] ?? '').trim().slice(0, n);

  if (action === 'team') {
    if (!a.owner) return json({ error: 'Only the principal can create or change teams.' }, 403);
    const sport = s('sport', 30);
    const name = s('name', 60);
    const coachId = s('coachId', 80);
    const weekdays = Array.isArray(b?.weekdays) ? [...new Set((b.weekdays as unknown[]).map(Number).filter((x) => x >= 0 && x <= 6))] : [];
    if (!isActivity(sport) || ACTIVITIES[sport].marks) return json({ error: 'Choose the sport.' }, 400);
    if (!name) return json({ error: 'Give the team a name, e.g. Under-14 Boys.' }, 400);
    const id = b?.id ? String(b.id) : '';
    if (id) {
      if (!all.some((t) => t.id === id)) return json({ error: 'Team not found.' }, 404);
      await query(`update app_teams set sport = $3, name = $4, coach_id = $5, weekdays = $6::jsonb, start_time = $7, end_time = $8 where id = $1 and workspace_id = $2`,
        [id, ws, sport, name, coachId, JSON.stringify(weekdays), s('startTime', 5), s('endTime', 5)]);
      return json({ ok: true, id });
    }
    const nid = newId('team');
    await query(`insert into app_teams (id, workspace_id, sport, name, coach_id, weekdays, start_time, end_time) values ($1, $2, $3, $4, $5, $6::jsonb, $7, $8)`,
      [nid, ws, sport, name, coachId, JSON.stringify(weekdays), s('startTime', 5), s('endTime', 5)]);
    return json({ ok: true, id: nid });
  }

  if (action === 'levels') {
    const sport = s('sport', 30);
    if (!isActivity(sport) || ACTIVITIES[sport].marks) return json({ error: 'Choose the sport.' }, 400);
    if (!a.owner && !all.some((t) => t.sport === sport && t.coachId === a.teacherId)) return json({ error: 'Only this sport’s coach can change its levels.' }, 403);
    const raw = Array.isArray(b?.levels) ? (b.levels as { name?: unknown; skills?: unknown[] }[]) : [];
    const levels = raw.slice(0, 20).map((l, i) => ({
      id: `l${i + 1}`, name: String(l?.name ?? '').trim().slice(0, 60) || `Level ${i + 1}`,
      skills: (Array.isArray(l?.skills) ? l.skills : []).map((x) => String(x ?? '').trim().slice(0, 60)).filter(Boolean).slice(0, 15).map((n, k) => ({ id: `l${i + 1}s${k + 1}`, name: n })),
    }));
    if (!levels.length || levels.some((l) => !l.skills.length)) return json({ error: 'Each level needs at least one skill.' }, 400);
    await query(`insert into app_level_sets (workspace_id, activity, levels, updated_at) values ($1, $2, $3::jsonb, now())
      on conflict (workspace_id, activity) do update set levels = excluded.levels, updated_at = now()`, [ws, sport, JSON.stringify(levels)]);
    return json({ ok: true });
  }

  // Everything else is about one team, by its principal or its coach.
  const teamId = String(b?.teamId ?? '');
  const team = all.find((t) => t.id === teamId);
  if (!team) return json({ error: 'Team not found.' }, 404);
  if (!a.owner && team.coachId !== a.teacherId) return json({ error: 'Only this team’s coach can do this.' }, 403);
  const { rows: mr } = await query<{ student_id: string }>(`select student_id from app_team_members where workspace_id = $1 and team_id = $2`, [ws, teamId]);
  const members = new Set(mr.map((r) => r.student_id));
  const by = a.u.name || (a.owner ? 'Principal' : 'Coach');

  if (action === 'members') {
    const add = Array.isArray(b?.add) ? (b.add as unknown[]).map(String).filter((x) => ID.test(x)) : [];
    const remove = Array.isArray(b?.remove) ? (b.remove as unknown[]).map(String) : [];
    if (add.length) {
      const { rows } = await query<{ id: string }>(`select id from records where workspace_id = $1 and kind = 'students' and id = any($2) and data->>'status' = 'active'`, [ws, add]);
      for (const r of rows) await query(`insert into app_team_members (workspace_id, team_id, student_id) values ($1, $2, $3) on conflict do nothing`, [ws, teamId, r.id]);
    }
    if (remove.length) await query(`delete from app_team_members where workspace_id = $1 and team_id = $2 and student_id = any($3)`, [ws, teamId, remove]);
    return json({ ok: true });
  }

  if (action === 'practice') {
    const day = s('day', 10);
    const absentIds = Array.isArray(b?.absentIds) ? [...new Set((b.absentIds as unknown[]).map(String))].filter((x) => members.has(x)) : [];
    if (!DATE.test(day) || day > todayIso(ws)) return json({ error: 'Choose today or an earlier day.' }, 400);
    await query(`insert into app_team_attendance (workspace_id, team_id, day, absent_ids) values ($1, $2, $3, $4::jsonb)
      on conflict (workspace_id, team_id, day) do update set absent_ids = excluded.absent_ids`, [ws, teamId, day, JSON.stringify(absentIds)]);
    return json({ ok: true });
  }

  if (action === 'progress') {
    const studentId = s('studentId', 80);
    if (!members.has(studentId)) return json({ error: 'This student isn’t in the team.' }, 400);
    const sport = team.sport as ActivityKey;
    const levels = (await levelSets(ws, [sport]))[sport] ?? [];
    const out = await tx(async (q) => {
      const { rows } = await q<{ level_index: number }>(`select level_index from app_progress where workspace_id = $1 and student_id = $2 and activity = $3`, [ws, studentId, sport]);
      const index = rows[0]?.level_index ?? 0;
      const lvl = levels[index];
      if (!lvl) return { error: 'All levels are complete.' };
      const ok = new Set(lvl.skills.map((k) => k.id));
      const skillsDone = (Array.isArray(b?.skillsDone) ? (b.skillsDone as unknown[]).map(String) : []).filter((x) => ok.has(x));
      if (b?.complete === true) {
        await q(`insert into app_progress (workspace_id, student_id, activity, level_index, skills_done, updated_at) values ($1, $2, $3, $4, '[]'::jsonb, now())
          on conflict (workspace_id, student_id, activity) do update set level_index = excluded.level_index, skills_done = '[]'::jsonb, updated_at = now()`, [ws, studentId, sport, index + 1]);
        await q(`insert into app_awards (id, workspace_id, student_id, kind, title, detail, activity, given_by) values ($1, $2, $3, 'level', $4, $5, $6, $7)`,
          [newId('awd'), ws, studentId, lvl.name, `${ACTIVITIES[sport].label} · ${team.name} · completed`, sport, by]);
        return { completed: lvl.name };
      }
      await q(`insert into app_progress (workspace_id, student_id, activity, level_index, skills_done, updated_at) values ($1, $2, $3, $4, $5::jsonb, now())
        on conflict (workspace_id, student_id, activity) do update set skills_done = excluded.skills_done, updated_at = now()`, [ws, studentId, sport, index, JSON.stringify(skillsDone)]);
      return { ok: true };
    });
    if ('error' in out) return json({ error: out.error }, 400);
    if ('completed' in out) void familiesOf(ws, [studentId]).then((f) => notify(ws, f, { kind: 'award', title: `New badge: ${out.completed}`, body: `${ACTIVITIES[sport].label} · ${team.name}. Tap to see the certificate.`, url: '/family/marks', dedupe: `tlvl:${studentId}:${out.completed}` })).catch(() => undefined);
    return json({ ok: true, ...out });
  }

  if (action === 'match') {
    const title = s('title', 80);
    const date = s('date', 10);
    const kind = b?.kind === 'tournament' ? 'tournament' : 'match';
    const studentIds = (Array.isArray(b?.studentIds) ? (b.studentIds as unknown[]).map(String) : []).filter((x) => members.has(x));
    if (!title) return json({ error: 'Give it a name, e.g. Inter-school final.' }, 400);
    if (!DATE.test(date)) return json({ error: 'Choose the date.' }, 400);
    if (!studentIds.length) return json({ error: 'Pick the players.' }, 400);
    const id = newId('mat');
    await query(`insert into app_team_matches (id, workspace_id, team_id, kind, title, match_date, place, student_ids) values ($1, $2, $3, $4, $5, $6, $7, $8::jsonb)`,
      [id, ws, teamId, kind, title, date, s('place', 80), JSON.stringify(studentIds)]);
    return json({ ok: true, id });
  }

  if (action === 'results') {
    const matchId = s('matchId', 80);
    const { rows } = await query<{ title: string; match_date: string; student_ids: unknown }>(`select title, match_date, student_ids from app_team_matches where id = $1 and workspace_id = $2 and team_id = $3`, [matchId, ws, teamId]);
    const m = rows[0];
    if (!m) return json({ error: 'Match not found.' }, 404);
    const players = new Set(parse<string[]>(m.student_ids));
    const raw = (b?.results && typeof b.results === 'object' ? b.results : {}) as Record<string, unknown>;
    const results = Object.fromEntries(Object.entries(raw).filter(([sid]) => players.has(sid)).map(([sid, r]) => [sid, String(r ?? '').trim().slice(0, 40)]).filter(([, r]) => r));
    await tx(async (q) => {
      await q(`update app_team_matches set results = $3::jsonb where id = $1 and workspace_id = $2`, [matchId, ws, JSON.stringify(results)]);
      await q(`delete from app_awards where workspace_id = $1 and event_id = $2`, [ws, matchId]);
      for (const [sid, r] of Object.entries(results)) {
        if (NO_AWARD.includes(String(r))) continue;
        await q(`insert into app_awards (id, workspace_id, student_id, kind, title, detail, activity, event_id, given_by) values ($1, $2, $3, 'event', $4, $5, $6, $7, $8)`,
          [newId('awd'), ws, sid, `${r} · ${m.title}`, `${ACTIVITIES[team.sport as ActivityKey]?.label ?? 'Sport'} · ${team.name} · ${m.match_date}`, team.sport, matchId, by]);
      }
    });
    void familiesOf(ws, Object.keys(results)).then((f) => notify(ws, f, { kind: 'event', title: `Result: ${m.title}`, body: 'Tap to see the result.', url: '/family/marks', dedupe: `tmatch:${matchId}` })).catch(() => undefined);
    return json({ ok: true });
  }

  if (action === 'fitness') {
    const studentId = s('studentId', 80);
    const test = s('test', 40);
    const value = Number(b?.value);
    const date = DATE.test(s('date', 10)) ? s('date', 10) : todayIso(ws);
    if (!members.has(studentId)) return json({ error: 'This student isn’t in the team.' }, 400);
    if (!test) return json({ error: 'Choose the test.' }, 400);
    if (!Number.isFinite(value) || value < 0 || value > 100000) return json({ error: 'Enter the result as a number.' }, 400);
    const id = newId('fit');
    await query(`insert into app_fitness (id, workspace_id, team_id, student_id, test, value, unit, on_date) values ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [id, ws, teamId, studentId, test, value, s('unit', 12), date]);
    return json({ ok: true, id });
  }

  return json({ error: 'Unknown action.' }, 400);
}
