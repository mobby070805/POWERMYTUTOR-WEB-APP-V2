/**
 * Schools (server only): the school setup, term exams vs class tests, grades from marks, PE grades,
 * class-teacher remarks and the class teacher's "publish term result".
 * Exams and marks are the website's records; everything else lives in app_* tables.
 */
import { type Query, db } from './db';
import { usGpa, usLetter } from '@/lib/region';
import { regionOf } from './appRegion';

export const PE = 'Physical Education';
export const DEFAULT_BANDS = { A: 90, B: 75, C: 60, D: 40 };
export type Bands = typeof DEFAULT_BANDS;
export type Grade = string;
export const GRADES: Grade[] = ['A', 'B', 'C', 'D', 'E'];
/** PE and other teacher-given grades: A–E, or A, B, C, D, F in the US. */
export const gradesFor = (ws: string): Grade[] => (isUSWorkspace(ws) ? ['A', 'B', 'C', 'D', 'F'] : GRADES);
export const isUSWorkspace = (ws: string) => regionOf(ws).country.code === 'US';

export interface School {
  country: string;
  board: string;
  terms: string[];
  classes: string[];
  sections: Record<string, number>;
  subjects: string[];
  sports: string[];
  gradeBands: Bands;
}

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

export async function readSchool(ws: string, q?: Query): Promise<School | null> {
  const query = q ?? (await db()).query;
  const { rows } = await query<Record<string, unknown>>(`select * from app_school where workspace_id = $1`, [ws]);
  const r = rows[0];
  if (!r) return null;
  return {
    country: String(r.country ?? ''),
    board: String(r.board ?? ''),
    terms: parse<string[]>(r.terms),
    classes: parse<string[]>(r.classes),
    sections: parse<Record<string, number>>(r.sections),
    subjects: parse<string[]>(r.subjects),
    sports: parse<string[]>(r.sports),
    gradeBands: { ...DEFAULT_BANDS, ...parse<Bands>(r.grade_bands) },
  };
}

/** 86% with bands 90/75/60/40 → "B". */
export function gradeOf(percent: number, bands: Bands, us = false): Grade {
  // United States: A–F with + and − (A 90–100 … F below 60), whatever the bands say.
  if (us) return usLetter(percent);
  if (percent >= bands.A) return 'A';
  if (percent >= bands.B) return 'B';
  if (percent >= bands.C) return 'C';
  if (percent >= bands.D) return 'D';
  return 'E';
}

export interface ExamMeta { term: string; kind: 'term' | 'test'; createdBy: string }

/** examId → { term, kind } for exams made in the app's school mode. */
export async function examMeta(q: Query, ws: string, examIds?: string[]) {
  const { rows } = examIds
    ? await q<{ exam_id: string; term: string; kind: string; created_by: string }>(`select exam_id, term, kind, created_by from app_exam_meta where workspace_id = $1 and exam_id = any($2)`, [ws, examIds])
    : await q<{ exam_id: string; term: string; kind: string; created_by: string }>(`select exam_id, term, kind, created_by from app_exam_meta where workspace_id = $1`, [ws]);
  return new Map<string, ExamMeta>(rows.map((r) => [r.exam_id, { term: r.term, kind: r.kind === 'term' ? 'term' : 'test', createdBy: r.created_by }]));
}

/** Terms whose result the class teacher has published for a section. */
export async function publishedTerms(q: Query, ws: string, batchId: string) {
  const { rows } = await q<{ term: string; published_at: string }>(`select term, published_at from app_term_publish where workspace_id = $1 and batch_id = $2`, [ws, batchId]);
  return new Map(rows.map((r) => [r.term, new Date(r.published_at).toISOString()]));
}

interface E { id: string; classId: string; batchIds?: string[]; subjectId: string; maxMarks: number; name: string; date: string }
interface M { examId: string; studentId: string; marks: number | null; absent: boolean }

export interface TermSubject { subjectId: string; name: string; marks: number | null; max: number; absent: boolean; percent: number | null; grade: Grade | null }
export interface TermResult {
  term: string;
  subjects: TermSubject[];
  total: number;
  max: number;
  percent: number | null;
  /** US academies: GPA on the 4.0 scale (null elsewhere). */
  gpa?: number | null;
  grade: Grade | null;
  pe: { grade: string; remark: string } | null;
  remark: string;
}

/**
 * One student's result for a term: every subject's TERM exams added up (class tests don't count),
 * total, %, overall grade, the PE grade (PE has no marks) and the class teacher's remark.
 */
export async function termResult(
  q: Query,
  ws: string,
  student: { id: string; classId: string; batchId: string; centerId: string },
  term: string,
  bands: Bands,
  order: string[] = [],
): Promise<TermResult> {
  const meta = await examMeta(q, ws);
  const termExamIds = [...meta.entries()].filter(([, m]) => m.kind === 'term' && m.term === term).map(([id]) => id);
  const { rows: er } = termExamIds.length
    ? await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'exams' and id = any($2)`, [ws, termExamIds])
    : { rows: [] as { data: unknown }[] };
  const exams = er.map((r) => parse<E>(r.data)).filter((e) => e.classId === student.classId && (!e.batchIds?.length || e.batchIds.includes(student.batchId)));
  const { rows: mr } = exams.length
    ? await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'marks' and data->>'studentId' = $2`, [ws, student.id])
    : { rows: [] as { data: unknown }[] };
  const marks = new Map(mr.map((r) => parse<M>(r.data)).map((m) => [m.examId, m]));
  const { rows: sr } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'subjects' and center_id = $2`, [ws, student.centerId]);
  const subjects = sr.map((r) => parse<{ id: string; name: string }>(r.data)).filter((s) => s.name !== PE);
  const us = isUSWorkspace(ws);
  const pos = (n: string) => (order.indexOf(n) + 1 || 999);
  subjects.sort((a, b) => pos(a.name) - pos(b.name) || a.name.localeCompare(b.name));

  const list: TermSubject[] = [];
  for (const sub of subjects) {
    const mine = exams.filter((e) => e.subjectId === sub.id);
    if (!mine.length) continue;
    let got = 0;
    let max = 0;
    let any = false;
    let allAbsent = true;
    for (const e of mine) {
      const m = marks.get(e.id);
      if (m && !m.absent && m.marks != null) {
        got += Number(m.marks);
        max += Number(e.maxMarks) || 0;
        any = true;
        allAbsent = false;
      } else if (!m?.absent) allAbsent = false;
    }
    const percent = any && max ? Math.round((got / max) * 1000) / 10 : null;
    list.push({ subjectId: sub.id, name: sub.name, marks: any ? Math.round(got * 100) / 100 : null, max: any ? max : mine.reduce((n, e) => n + (Number(e.maxMarks) || 0), 0), absent: !any && allAbsent && mine.some((e) => marks.get(e.id)?.absent), percent, grade: percent == null ? null : gradeOf(percent, bands, us) });
  }
  const counted = list.filter((x) => x.marks != null);
  const total = Math.round(counted.reduce((n, x) => n + (x.marks ?? 0), 0) * 100) / 100;
  const max = counted.reduce((n, x) => n + x.max, 0);
  const percent = max ? Math.round((total / max) * 1000) / 10 : null;
  const { rows: pe } = await q<{ grade: string; remark: string }>(`select grade, remark from app_pe_grades where workspace_id = $1 and student_id = $2 and term = $3`, [ws, student.id, term]);
  const { rows: rm } = await q<{ remark: string }>(`select remark from app_term_remarks where workspace_id = $1 and student_id = $2 and term = $3`, [ws, student.id, term]);
  // US report cards also show the GPA (4.0 scale, one grade per subject).
  const gpa = us ? usGpa(list.filter((x) => x.percent != null).map((x) => x.percent as number)) : null;
  return { term, subjects: list, total, max, percent, grade: percent == null ? null : gradeOf(percent, bands, us), gpa, pe: pe[0] ? { grade: pe[0].grade, remark: pe[0].remark } : null, remark: rm[0]?.remark ?? '' };
}
