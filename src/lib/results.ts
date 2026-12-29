/**
 * A center's results page for parents: one link; each exam has a password per batch, and a parent who
 * enters it sees that exam (and their batch's Overall) — marks, total, percentage and rank within
 * their batch. Other batches and classes stay locked.
 *
 * Computed from the center's marks whenever the page is opened, so it is always current. Only
 * what's listed here ever leaves the server: names, roll numbers, batches and marks.
 */
import { examProgress, examRoster, type MarkIndex } from './analytics';
import type { AssessmentGroup, Batch, Center, ClassLevel, Exam, Student, Subject } from './types';

export type Cell = number | 'AB' | null; // marks, absent, or not entered

export interface ResultSnapshot {
  v: 1;
  center: { name: string; city: string; phone: string; logo: string };
  title: string;
  className: string;
  examType: string;
  dateFrom: string;
  dateTo: string;
  columns: { label: string; max: number }[];
  rows: {
    rank: number | null; // null: absent for everything
    name: string;
    roll: string;
    batch: string;
    marks: Cell[];
    total: number;
    max: number;
    percent: number | null;
    /** `${studentId}~${version}` when the student has a photo (the page turns it into a URL). */
    photo?: string;
  }[];
  stats: { ranked: number; average: number | null; highest: number | null };
  publishedAt: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** "Seed 05 · Lines and angles" → "Seed 05": the test's name without the topic. */
export const shortName = (name: string) => name.split(' · ')[0].trim() || name;

export function centerCard(center: Center): ResultSnapshot['center'] {
  const logo = center.branding?.logo ?? '';
  return { name: center.name, city: center.city ?? '', phone: center.phone ?? '', logo: logo.length < 300_000 ? logo : '' };
}

/**
 * Totals and ranks for the given exams. Absent counts as 0 out of that exam's maximum; a mark not
 * entered yet is left out of the total and counted in `missing`.
 */
export function buildResult(input: {
  title: string;
  center: Center;
  exams: Exam[];
  students: Student[];
  markIndex: MarkIndex;
  subjects: Subject[];
  classes: ClassLevel[];
  groups: AssessmentGroup[];
  batches: Batch[];
}): { snapshot: ResultSnapshot; missing: number } {
  const exams = [...input.exams].sort((a, b) => a.date.localeCompare(b.date) || a.name.localeCompare(b.name));
  const subjectName = new Map(input.subjects.map((s) => [s.id, s.name]));
  const batchName = new Map(input.batches.map((b) => [b.id, b.name]));
  const repeated = new Set(exams.map((e) => e.subjectId).filter((id, i, all) => all.indexOf(id) !== i));
  // Different subjects of one test → "Maths", "Science"; several tests of one subject → the test names.
  const columns = exams.map((e) => ({
    label: repeated.has(e.subjectId) || !subjectName.get(e.subjectId) ? shortName(e.name) : subjectName.get(e.subjectId)!,
    max: e.maxMarks,
  }));

  const rosters = exams.map((e) => new Set(examRoster(e, input.students).map((s) => s.id)));
  const people = input.students.filter((s) => rosters.some((r) => r.has(s.id)));
  let missing = 0;

  const rows = people.map((s) => {
    let total = 0;
    let max = 0;
    let scored = false;
    const marks: Cell[] = exams.map((e, i) => {
      if (!rosters[i].has(s.id)) return null;
      const m = input.markIndex.get(e.id)?.get(s.id);
      if (!m) {
        missing++;
        return null;
      }
      max += e.maxMarks;
      if (m.absent || m.marks === null) return 'AB';
      total += m.marks;
      scored = true;
      return m.marks;
    });
    return {
      rank: null as number | null,
      name: s.name,
      roll: s.rollNumber,
      batch: batchName.get(s.batchId) ?? '',
      marks,
      total,
      max,
      percent: scored && max > 0 ? round1((total / max) * 100) : null,
      photo: s.photo ? `${s.id}~${s.photo}` : undefined,
    };
  });

  // Highest percentage first; equal percentages share a rank (1, 2, 2, 4). Fully absent go last.
  rows.sort((a, b) => (b.percent ?? -1) - (a.percent ?? -1) || a.name.localeCompare(b.name));
  let prev: number | null = null;
  let rank = 0;
  rows.forEach((r, i) => {
    if (r.percent === null) return;
    if (r.percent !== prev) rank = i + 1;
    prev = r.percent;
    r.rank = rank;
  });

  const ranked = rows.filter((r) => r.percent !== null);
  const average = ranked.length ? round1(ranked.reduce((a, r) => a + (r.percent as number), 0) / ranked.length) : null;

  return {
    missing,
    snapshot: {
      v: 1,
      center: centerCard(input.center),
      title: input.title.trim() || (exams[0] ? shortName(exams[0].name) : 'Exam results'),
      className: input.classes.find((c) => c.id === exams[0]?.classId)?.name ?? '',
      examType: input.groups.find((g) => g.id === exams[0]?.groupId)?.name ?? '',
      dateFrom: exams[0]?.date ?? '',
      dateTo: exams[exams.length - 1]?.date ?? '',
      columns,
      rows,
      stats: { ranked: ranked.length, average, highest: ranked.length ? (ranked[0].percent as number) : null },
      publishedAt: new Date().toISOString(),
    },
  };
}

/* ------------------------------ the parents' page ------------------------------ */

/** What the center chooses to show. Empty lists mean "all". */
export interface PageSettings {
  classIds: string[];
  groupIds: string[];
  /** Show a test only once every mark of it is entered (default), so ranks never shift under parents. */
  completeOnly: boolean;
  /** Show students' photos to parents who have the exam password (default on). */
  showPhotos: boolean;
}

export const DEFAULT_SETTINGS: PageSettings = { classIds: [], groupIds: [], completeOnly: true, showPhotos: true };

export const OVERALL = 'overall';

export interface Selection {
  batchId?: string;
  groupId?: string;
  test?: string; // a test's name, or OVERALL
}

/**
 * Which results a visitor may see: 'all' (the center's own preview) or the exam/batch pairs their
 * codes opened, as `${examId}|${batchId}`.
 */
export type Access = 'all' | Set<string>;

export interface ExplorerView {
  center: ResultSnapshot['center'];
  year: string;
  /** Nothing opened yet: the page asks for an exam code. */
  locked: boolean;
  batches: { id: string; label: string }[];
  types: { id: string; name: string }[];
  tests: { key: string; label: string; date: string }[]; // newest first
  /** Overall is offered once the batch has 2+ tests. */
  overall: boolean;
  /** Exams the visitor's passwords open whose marks aren't all in yet ("Flower 2 · Evening"). */
  pending: string[];
  selected: { batchId: string; groupId: string; test: string };
  board: ResultSnapshot | null;
}

export interface CenterData {
  center: Center;
  classes: ClassLevel[];
  groups: AssessmentGroup[];
  exams: Exam[];
  students: Student[];
  subjects: Subject[];
  batches: Batch[];
  markIndex: MarkIndex;
}

/** The batches an exam is written by: its own list, or every batch of its class. */
export function examBatches(e: Exam, batches: Batch[]) {
  return e.batchIds.length ? e.batchIds : batches.filter((b) => b.classId === e.classId).map((b) => b.id);
}

/** Exam passwords: 4–20 letters or numbers, set by the center or made automatically. */
export const PASSWORD = /^[A-Za-z0-9]{4,20}$/;
/** Passwords are compared without case or spaces, so "Test5" and "test5" are the same. */
export const normPassword = (s: string) => s.replace(/\s+/g, '').toLowerCase();

/** The exam/batch pairs a set of parent codes opens. */
export function accessFor(exams: Exam[], codes: string[]): Set<string> {
  const want = new Set(codes.map(normPassword));
  const out = new Set<string>();
  for (const e of exams) for (const [batchId, code] of Object.entries(e.parentCodes ?? {})) if (want.has(normPassword(code))) out.add(`${e.id}|${batchId}`);
  return out;
}

/**
 * Everything the parents' page shows for one selection. Results are per batch: a parent sees only
 * the batch their code is for, ranked within that batch, and only the tests their codes opened —
 * plus "Overall" for that batch (all of its finished tests of that type).
 */
export function explore(d: CenterData, settings: PageSettings, sel: Selection, today: string, access: Access): ExplorerView {
  const year = d.center.activeYear;
  const visibleClass = (id: string) => !settings.classIds.length || settings.classIds.includes(id);
  const visibleGroup = (id: string) => !settings.groupIds.length || settings.groupIds.includes(id);
  const key = (e: Exam) => `${e.classId}|${e.groupId}|${e.name}`;
  const open = (e: Exam, batchId: string) => access === 'all' || access.has(`${e.id}|${batchId}`);

  // A test = the exams of one class and type sharing a name (one per subject).
  const all = new Map<string, Exam[]>();
  for (const e of d.exams) {
    if (e.academicYear !== year || !visibleClass(e.classId) || !visibleGroup(e.groupId)) continue;
    all.set(key(e), [...(all.get(key(e)) ?? []), e]);
  }
  const ready = [...all.entries()].filter(([, list]) => {
    const p = list.map((e) => examProgress(e, d.markIndex, d.students, today));
    return settings.completeOnly ? p.every((x) => x.status === 'completed') : p.some((x) => x.entered > 0);
  });

  // Tests per batch, and which of them this visitor has opened.
  type Test = { key: string; name: string; groupId: string; exams: Exam[]; date: string; opened: boolean };
  const perBatch = new Map<string, Test[]>();
  for (const [k, list] of ready) {
    const batchIds = new Set(list.flatMap((e) => examBatches(e, d.batches)));
    for (const b of batchIds) {
      const exams = list.filter((e) => examBatches(e, d.batches).includes(b));
      const t: Test = {
        key: k,
        name: k.split('|').slice(2).join('|'),
        groupId: list[0].groupId,
        exams,
        date: exams.map((e) => e.date).sort().at(-1) ?? '',
        opened: exams.some((e) => open(e, b)),
      };
      perBatch.set(b, [...(perBatch.get(b) ?? []), t]);
    }
  }

  const className = new Map(d.classes.map((c) => [c.id, c.name]));
  // Opened by a password but not finished yet — the page says so instead of silently showing nothing.
  const readyIds = new Set(ready.flatMap(([, list]) => list.map((e) => e.id)));
  const pending =
    access === 'all'
      ? []
      : [
          ...new Set(
            d.exams
              .filter((e) => e.academicYear === year && !readyIds.has(e.id))
              .flatMap((e) =>
                examBatches(e, d.batches)
                  .filter((b) => access.has(`${e.id}|${b}`))
                  .map((b) => `${shortName(e.name)} · ${d.batches.find((x) => x.id === b)?.name ?? ''}`),
              ),
          ),
        ];
  const batches = d.batches
    .filter((b) => perBatch.get(b.id)?.some((t) => t.opened))
    .map((b) => ({ id: b.id, label: `${className.get(b.classId) ?? ''} · ${b.name}`.replace(/^ · /, '') }));
  const empty: ExplorerView = {
    center: centerCard(d.center),
    year,
    locked: access !== 'all',
    batches: [],
    types: [],
    tests: [],
    overall: false,
    pending,
    selected: { batchId: '', groupId: '', test: '' },
    board: null,
  };
  if (!batches.length) return access === 'all' ? { ...empty, locked: false } : empty;

  const batchId = batches.find((b) => b.id === sel.batchId)?.id ?? batches[0].id;
  const inBatch = perBatch.get(batchId) ?? [];
  const types = d.groups.filter((g) => inBatch.some((t) => t.groupId === g.id && t.opened)).map((g) => ({ id: g.id, name: g.name }));
  const groupId = types.find((t) => t.id === sel.groupId)?.id ?? types[0]?.id ?? '';
  const inType = inBatch.filter((t) => t.groupId === groupId).sort((a, b) => b.date.localeCompare(a.date) || b.name.localeCompare(a.name));
  const opened = inType.filter((t) => t.opened);
  const overall = inType.length > 1;
  const test = sel.test === OVERALL && overall ? OVERALL : (opened.find((t) => t.name === sel.test)?.name ?? opened[0]?.name ?? '');

  const exams = test === OVERALL ? inType.flatMap((t) => t.exams) : (opened.find((t) => t.name === test)?.exams ?? []);
  const typeName = types.find((t) => t.id === groupId)?.name ?? '';
  const students = d.students.filter((s) => s.status === 'active' && s.batchId === batchId);
  const batch = d.batches.find((b) => b.id === batchId);
  const board = exams.length
    ? buildResult({
        title: test === OVERALL ? `Overall · ${typeName}` : shortName(test),
        center: d.center,
        exams,
        students,
        markIndex: d.markIndex,
        subjects: d.subjects,
        classes: d.classes,
        groups: d.groups,
        batches: d.batches,
      }).snapshot
    : null;
  if (board && batch) board.className = `${board.className} · ${batch.name}`;
  if (board && !settings.showPhotos) for (const r of board.rows) delete r.photo;

  return {
    center: centerCard(d.center),
    year,
    locked: false,
    batches,
    types,
    tests: opened.map((t) => ({ key: t.name, label: shortName(t.name), date: t.date })),
    overall,
    pending,
    selected: { batchId, groupId, test },
    board,
  };
}
