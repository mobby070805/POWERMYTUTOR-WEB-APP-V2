/** School sports teams (server only): teams, players, practice attendance, matches and fitness tests. */
import type { Query } from './db';
import { localToday } from './appRegion';

export interface Team { id: string; centerId: string | null; sport: string; name: string; coachId: string; weekdays: number[]; startTime: string; endTime: string; active: boolean }
export interface Match { id: string; teamId: string; kind: string; title: string; date: string; place: string; studentIds: string[]; results: Record<string, string> }
export interface Fitness { id: string; teamId: string; studentId: string; test: string; value: number; unit: string; date: string }

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

export async function teams(q: Query, ws: string): Promise<Team[]> {
  const { rows } = await q<Record<string, unknown>>(`select * from app_teams where workspace_id = $1 order by sport, name`, [ws]);
  return rows.map((r) => ({
    id: String(r.id), centerId: r.center_id ? String(r.center_id) : null, sport: String(r.sport), name: String(r.name), coachId: String(r.coach_id ?? ''),
    weekdays: parse<number[]>(r.weekdays) ?? [], startTime: String(r.start_time ?? ''), endTime: String(r.end_time ?? ''), active: Boolean(r.active),
  }));
}

/** Everything about some teams: members, practice attendance (last 90 days), matches and fitness tests. */
export async function teamDetails(q: Query, ws: string, teamIds: string[]) {
  if (!teamIds.length) return { members: [] as { teamId: string; studentId: string }[], attendance: [] as { teamId: string; day: string; absentIds: string[] }[], matches: [] as Match[], fitness: [] as Fitness[] };
  const from = new Date(Date.parse(`${localToday(ws)}T00:00:00Z`) - 90 * 86400_000).toISOString().slice(0, 10);
  const [m, a, mt, f] = await Promise.all([
    q<{ team_id: string; student_id: string }>(`select team_id, student_id from app_team_members where workspace_id = $1 and team_id = any($2)`, [ws, teamIds]),
    q<{ team_id: string; day: string; absent_ids: unknown }>(`select team_id, day, absent_ids from app_team_attendance where workspace_id = $1 and team_id = any($2) and day >= $3`, [ws, teamIds, from]),
    q<Record<string, unknown>>(`select * from app_team_matches where workspace_id = $1 and team_id = any($2) order by match_date desc`, [ws, teamIds]),
    q<Record<string, unknown>>(`select * from app_fitness where workspace_id = $1 and team_id = any($2) order by on_date desc, created_at desc`, [ws, teamIds]),
  ]);
  return {
    members: m.rows.map((r) => ({ teamId: r.team_id, studentId: r.student_id })),
    attendance: a.rows.map((r) => ({ teamId: r.team_id, day: r.day, absentIds: parse<string[]>(r.absent_ids) ?? [] })),
    matches: mt.rows.map((r) => ({ id: String(r.id), teamId: String(r.team_id), kind: String(r.kind), title: String(r.title), date: String(r.match_date), place: String(r.place ?? ''), studentIds: parse<string[]>(r.student_ids) ?? [], results: parse<Record<string, string>>(r.results) ?? {} })),
    fitness: f.rows.map((r) => ({ id: String(r.id), teamId: String(r.team_id), studentId: String(r.student_id), test: String(r.test), value: Number(r.value), unit: String(r.unit ?? ''), date: String(r.on_date) })),
  };
}

/** Teams a student plays in. */
export async function teamsOf(q: Query, ws: string, studentId: string) {
  const { rows } = await q<{ team_id: string }>(`select team_id from app_team_members where workspace_id = $1 and student_id = $2`, [ws, studentId]);
  return rows.map((r) => r.team_id);
}
