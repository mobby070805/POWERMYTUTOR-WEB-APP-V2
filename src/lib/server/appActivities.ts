/**
 * What an academy teaches (server only): the 16 activities, the words each one uses, and the
 * ready-made levels + skills for the ones that track progress by level instead of marks.
 *
 * Stored in the app's own tables (never the website's records):
 *   app_academy         — which activities an institute teaches (chosen by the Admin once)
 *   app_batch_activity  — which activity each batch is (when the institute teaches more than one)
 *   app_level_sets      — the Admin's edited level lists (else the ready-made one below)
 */
import { db, type Query } from './db';

export type ActivityKey =
  | 'tuition' | 'abacus' | 'chess' | 'music' | 'dance' | 'karate' | 'silambam' | 'taekwondo'
  | 'swimming' | 'cricket' | 'football' | 'badminton' | 'skating' | 'art' | 'yoga' | 'other'
  | 'school' | 'volleyball' | 'basketball' | 'handball' | 'tennis' | 'judo';

export interface Level { id: string; name: string; skills: { id: string; name: string }[] }

const L = (names: string[], skills: (i: number) => string[]): Level[] =>
  names.map((name, i) => ({ id: `l${i + 1}`, name, skills: skills(i).map((s, k) => ({ id: `l${i + 1}s${k + 1}`, name: s })) }));
const BIA = ['Beginner', 'Intermediate', 'Advanced'];

export const ACTIVITIES: Record<ActivityKey, { label: string; marks: boolean; levels: () => Level[] }> = {
  school: { label: 'School', marks: true, levels: () => [] },
  tuition: { label: 'Tuition', marks: true, levels: () => [] },
  abacus: { label: 'Abacus', marks: false, levels: () => L(['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5', 'Level 6', 'Level 7', 'Level 8'], () => ['Bead work', 'Speed', 'Mental maths']) },
  chess: { label: 'Chess', marks: false, levels: () => L(BIA, (i) => [['Moves & rules', 'Check & checkmate', 'Simple tactics'], ['Openings', 'Tactics (forks, pins)', 'Endgames'], ['Strategy', 'Tournament play', 'Game analysis']][i]) },
  music: { label: 'Music', marks: false, levels: () => L(['Grade 1', 'Grade 2', 'Grade 3', 'Grade 4', 'Grade 5', 'Grade 6', 'Grade 7', 'Grade 8'], () => ['Scales', 'Pieces / songs', 'Theory & ear training']) },
  dance: { label: 'Dance', marks: false, levels: () => L(BIA, (i) => [['Basic steps', 'Rhythm & timing', 'First routine'], ['Expressions', 'Footwork', 'Full routine'], ['Choreography', 'Stage performance', 'Solo item']][i]) },
  karate: {
    label: 'Karate', marks: false,
    levels: () => L(['White belt', 'Yellow belt', 'Orange belt', 'Green belt', 'Blue belt', 'Brown belt', 'Black belt'], () => ['Stances & blocks', 'Punches & kicks', 'Kata', 'Sparring']),
  },
  silambam: { label: 'Silambam', marks: false, levels: () => L(['Level 1', 'Level 2', 'Level 3', 'Level 4', 'Level 5'], () => ['Stance & grip', 'Rotations', 'Footwork', 'Sparring']) },
  taekwondo: {
    label: 'Taekwondo', marks: false,
    levels: () => L(['White belt', 'Yellow belt', 'Green belt', 'Blue belt', 'Red belt', 'Black belt'], () => ['Stances & blocks', 'Kicks', 'Poomsae (forms)', 'Sparring']),
  },
  swimming: {
    label: 'Swimming', marks: false,
    levels: () => L(['Level 1 · Water confidence', 'Level 2 · Beginner strokes', 'Level 3 · Improver', 'Level 4 · Intermediate', 'Level 5 · Advanced'], (i) => [
      ['Blow bubbles', 'Float 10 seconds', 'Kick with board'],
      ['Freestyle 10 m', 'Backstroke 10 m', 'Side breathing'],
      ['Freestyle 25 m', 'Backstroke 25 m', 'Tread water 30 seconds'],
      ['Breaststroke 25 m', 'Freestyle 50 m', 'Dive in'],
      ['Butterfly 25 m', '100 m any stroke', 'Turns'],
    ][i]),
  },
  cricket: { label: 'Cricket', marks: false, levels: () => L(BIA, (i) => [['Grip & stance', 'Basic batting', 'Basic bowling'], ['Shot selection', 'Line & length', 'Fielding & catching'], ['Match play', 'Game awareness', 'Fitness']][i]) },
  football: { label: 'Football', marks: false, levels: () => L(BIA, (i) => [['Dribbling', 'Passing', 'Shooting'], ['Ball control', 'Positioning', 'Teamwork'], ['Match play', 'Tactics', 'Fitness']][i]) },
  badminton: { label: 'Badminton', marks: false, levels: () => L(BIA, (i) => [['Grip & stance', 'Serve', 'Footwork'], ['Clear & drop', 'Smash', 'Net play'], ['Match play', 'Doubles tactics', 'Fitness']][i]) },
  skating: { label: 'Skating', marks: false, levels: () => L(BIA, (i) => [['Balance', 'Forward skating', 'Stopping'], ['Turns', 'Backward skating', 'Crossovers'], ['Speed', 'Jumps / tricks', 'Race practice']][i]) },
  volleyball: { label: 'Volleyball', marks: false, levels: () => L(BIA, (i) => [['Underarm serve', 'Forearm pass (dig)', 'Overhead set'], ['Overarm serve', 'Spike approach', 'Blocking'], ['Match play', 'Rotations & positions', 'Fitness']][i]) },
  basketball: { label: 'Basketball', marks: false, levels: () => L(BIA, (i) => [['Dribbling', 'Chest & bounce pass', 'Lay-up'], ['Jump shot', 'Defence stance', 'Rebounding'], ['Match play', 'Team plays', 'Fitness']][i]) },
  handball: { label: 'Handball', marks: false, levels: () => L(BIA, (i) => [['Catching & passing', 'Dribbling', 'Basic shot'], ['Jump shot', 'Defence', 'Fast break'], ['Match play', 'Team tactics', 'Fitness']][i]) },
  tennis: { label: 'Tennis', marks: false, levels: () => L(BIA, (i) => [['Grip & ready position', 'Forehand', 'Backhand'], ['Serve', 'Volley', 'Rally 10 shots'], ['Match play', 'Spin & placement', 'Fitness']][i]) },
  judo: {
    label: 'Judo', marks: false,
    levels: () => L(['White belt', 'Yellow belt', 'Orange belt', 'Green belt', 'Blue belt', 'Brown belt', 'Black belt'], () => ['Breakfalls (ukemi)', 'Throws (nage-waza)', 'Holds (katame-waza)', 'Randori (sparring)']),
  },
  art: { label: 'Art & craft', marks: false, levels: () => L(BIA, (i) => [['Lines & shapes', 'Colouring', 'Simple craft'], ['Shading', 'Painting', 'Craft projects'], ['Composition', 'Portfolio', 'Exhibition piece']][i]) },
  yoga: { label: 'Yoga / fitness', marks: false, levels: () => L(BIA, (i) => [['Basic asanas', 'Breathing', 'Flexibility'], ['Standing & balance poses', 'Pranayama', 'Strength'], ['Advanced asanas', 'Meditation', 'Endurance']][i]) },
  other: { label: 'Other', marks: false, levels: () => L(['Level 1', 'Level 2', 'Level 3'], () => ['Basics', 'Practice', 'Performance']) },
};

export const ACTIVITY_KEYS = Object.keys(ACTIVITIES) as ActivityKey[];
export const isActivity = (k: unknown): k is ActivityKey => typeof k === 'string' && k in ACTIVITIES;

const parse = <T>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

export interface Academy { activities: ActivityKey[]; other: string; set: boolean }

/** The institute's activities. Not set yet → tuition (so existing institutes work exactly as before). */
export async function getAcademy(ws: string, q?: Query): Promise<Academy> {
  const query = q ?? (await db()).query;
  const { rows } = await query<{ activities: unknown; other_label: string }>(`select activities, other_label from app_academy where workspace_id = $1`, [ws]);
  if (!rows[0]) return { activities: ['tuition'], other: '', set: false };
  const list = parse<string[]>(rows[0].activities).filter(isActivity);
  return { activities: list.length ? list : ['tuition'], other: rows[0].other_label ?? '', set: true };
}

/** batchId → activity. One activity → every batch is that; several → the Admin's tags (untagged = the first one). */
export async function batchActivities(ws: string, batchIds: string[], academy?: Academy): Promise<Record<string, ActivityKey>> {
  const a = academy ?? (await getAcademy(ws));
  const out: Record<string, ActivityKey> = {};
  for (const id of batchIds) out[id] = a.activities[0];
  if (a.activities.length > 1 && batchIds.length) {
    const { rows } = await (await db()).query<{ batch_id: string; activity: string }>(`select batch_id, activity from app_batch_activity where workspace_id = $1 and batch_id = any($2)`, [ws, batchIds]);
    for (const r of rows) if (isActivity(r.activity) && a.activities.includes(r.activity)) out[r.batch_id] = r.activity;
  }
  return out;
}

/** The level list for an activity: the Admin's edited one, else the ready-made one. */
export async function levelSets(ws: string, activities: ActivityKey[]): Promise<Record<string, Level[]>> {
  const out: Record<string, Level[]> = {};
  const want = activities.filter((a) => !ACTIVITIES[a].marks);
  if (!want.length) return out;
  const { rows } = await (await db()).query<{ activity: string; levels: unknown }>(`select activity, levels from app_level_sets where workspace_id = $1 and activity = any($2)`, [ws, want]);
  const saved = new Map(rows.map((r) => [r.activity, parse<Level[]>(r.levels)]));
  for (const a of want) out[a] = saved.get(a) ?? ACTIVITIES[a].levels();
  return out;
}

export interface Progress { studentId: string; activity: string; level: number; skillsDone: string[] }

export async function progressOf(ws: string, studentIds: string[]): Promise<Progress[]> {
  if (!studentIds.length) return [];
  const { rows } = await (await db()).query<{ student_id: string; activity: string; level_index: number; skills_done: unknown }>(
    `select student_id, activity, level_index, skills_done from app_progress where workspace_id = $1 and student_id = any($2)`,
    [ws, studentIds],
  );
  return rows.map((r) => ({ studentId: r.student_id, activity: r.activity, level: Number(r.level_index), skillsDone: parse<string[]>(r.skills_done) ?? [] }));
}
