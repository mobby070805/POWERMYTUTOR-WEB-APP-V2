import { compareRoll, gradeBucket, gradeList, daysBetween, gradeFor, mean, round1, todayISO } from './format';
import type { Center, Exam, ExamStatus, MarkRecord, Student } from './types';

export type MarkIndex = Map<string, Map<string, MarkRecord>>; // examId -> studentId -> mark

export function indexMarks(marks: MarkRecord[]): MarkIndex {
  const idx: MarkIndex = new Map();
  for (const m of marks) {
    let inner = idx.get(m.examId);
    if (!inner) idx.set(m.examId, (inner = new Map()));
    inner.set(m.studentId, m);
  }
  return idx;
}

export function examHasMarks(examId: string, idx: MarkIndex) {
  const inner = idx.get(examId);
  return !!inner && inner.size > 0;
}

export interface ExamProgress {
  status: ExamStatus;
  /** Roster students with a mark or absence recorded. */
  entered: number;
  roster: number;
}

export function examProgress(exam: Exam, idx: MarkIndex, students: Student[], today = todayISO()): ExamProgress {
  const roster = examRoster(exam, students);
  const inner = idx.get(exam.id);
  const entered = inner ? roster.filter((s) => inner.has(s.id)).length : 0;
  let status: ExamStatus;
  if (inner && inner.size > 0) status = entered >= roster.length ? 'completed' : 'partial';
  else status = exam.date > today ? 'upcoming' : 'pending';
  return { status, entered, roster: roster.length };
}

/** Exams with at least one mark count towards averages, even if entry isn't finished. */
export function hasResults(status: ExamStatus) {
  return status === 'completed' || status === 'partial';
}

/** Exams that still need someone to enter marks. */
export function needsMarks(status: ExamStatus) {
  return status === 'pending' || status === 'partial';
}

export const STATUS_LABEL: Record<ExamStatus, string> = {
  completed: 'Completed',
  partial: 'Partly entered',
  upcoming: 'Upcoming',
  pending: 'Marks pending',
};

/**
 * Students expected to sit an exam: active students of the class (limited to its batches if set)
 * who had joined by the exam date — late joiners aren't counted as missing.
 */
export function examRoster(exam: Exam, students: Student[]) {
  return students
    .filter(
      (s) =>
        s.classId === exam.classId &&
        (exam.batchIds.length === 0 || exam.batchIds.includes(s.batchId)) &&
        s.status === 'active' &&
        (!s.joinedOn || s.joinedOn <= exam.date),
    )
    .sort((a, b) => a.batchId.localeCompare(b.batchId) || compareRoll(a.rollNumber, b.rollNumber));
}

export function percentOf(m: MarkRecord, exam: Exam) {
  if (m.absent || m.marks === null) return null;
  return (m.marks / exam.maxMarks) * 100;
}

export interface ExamStats {
  roster: number;
  entered: number;
  present: number;
  absent: number;
  average: number | null;
  highest: number | null;
  lowest: number | null;
  passRate: number | null;
  gradeCounts: Record<string, number>;
  results: { studentId: string; percent: number; marks: number }[]; // sorted high → low
}

export function examStats(exam: Exam, idx: MarkIndex, students: Student[], center: Center): ExamStats {
  const inner = idx.get(exam.id);
  const roster = examRoster(exam, students).length;
  const results: ExamStats['results'] = [];
  let absent = 0;
  if (inner) {
    for (const m of inner.values()) {
      if (m.absent) absent++;
      const p = percentOf(m, exam);
      if (p !== null && m.marks !== null) results.push({ studentId: m.studentId, percent: p, marks: m.marks });
    }
  }
  results.sort((a, b) => b.percent - a.percent);
  const percents = results.map((r) => r.percent);
  const gradeCounts: Record<string, number> = Object.fromEntries(gradeList().map((g) => [g, 0]));
  for (const p of percents) gradeCounts[gradeBucket(p, center.gradingScale)]++;
  const avg = mean(percents);
  return {
    roster,
    entered: inner?.size ?? 0,
    present: results.length,
    absent,
    average: avg === null ? null : round1(avg),
    highest: percents.length ? round1(Math.max(...percents)) : null,
    lowest: percents.length ? round1(Math.min(...percents)) : null,
    passRate: percents.length
      ? round1((percents.filter((p) => p >= center.passPercent).length / percents.length) * 100)
      : null,
    gradeCounts,
    results,
  };
}

export interface StudentResult {
  exam: Exam;
  mark: MarkRecord;
  percent: number | null;
}

export interface StudentSummary {
  studentId: string;
  results: StudentResult[]; // chronological
  average: number | null;
  highest: number | null;
  attempted: number;
  absent: number;
  /** Average of the last 3 exams minus the 3 before them. */
  change: number | null;
  recent: number | null;
}

export function studentSummary(studentId: string, exams: Exam[], idx: MarkIndex): StudentSummary {
  const results: StudentResult[] = [];
  for (const exam of exams) {
    const m = idx.get(exam.id)?.get(studentId);
    if (m) results.push({ exam, mark: m, percent: percentOf(m, exam) });
  }
  results.sort((a, b) => a.exam.date.localeCompare(b.exam.date));
  const scored = results.filter((r) => r.percent !== null).map((r) => r.percent as number);
  const avg = mean(scored);
  let change: number | null = null;
  let recent: number | null = null;
  if (scored.length >= 4) {
    const last = scored.slice(-3);
    const prev = scored.slice(-6, -3);
    recent = mean(last);
    const p = mean(prev);
    if (recent !== null && p !== null) change = round1(recent - p);
  }
  return {
    studentId,
    results,
    average: avg === null ? null : round1(avg),
    highest: scored.length ? round1(Math.max(...scored)) : null,
    attempted: scored.length,
    absent: results.filter((r) => r.mark.absent).length,
    change,
    recent: recent === null ? null : round1(recent),
  };
}

export function summariesFor(students: Student[], exams: Exam[], idx: MarkIndex) {
  const map = new Map<string, StudentSummary>();
  for (const s of students) map.set(s.id, studentSummary(s.id, exams, idx));
  return map;
}

/** Ranks students by average (ties share a rank). Students with no scores are left out. */
export function rankStudents(students: Student[], summaries: Map<string, StudentSummary>) {
  const rows = students
    .map((s) => ({ student: s, summary: summaries.get(s.id)! }))
    .filter((r) => r.summary && r.summary.average !== null)
    .sort((a, b) => (b.summary.average as number) - (a.summary.average as number));
  let rank = 0;
  let prev: number | null = null;
  return rows.map((r, i) => {
    if (r.summary.average !== prev) rank = i + 1;
    prev = r.summary.average;
    return { ...r, rank };
  });
}

export function averageOf(values: (number | null | undefined)[]) {
  const v = values.filter((x): x is number => typeof x === 'number');
  const m = mean(v);
  return m === null ? null : round1(m);
}

export interface Notice {
  id: string;
  kind: 'pending' | 'upcoming' | 'attention';
  title: string;
  message: string;
  href: string;
  date: string;
}

export function buildNotices(
  exams: Exam[],
  progress: Map<string, ExamProgress>,
  summaries: Map<string, StudentSummary>,
  students: Student[],
  classNames: Map<string, string>,
  today = todayISO(),
): Notice[] {
  const out: Notice[] = [];
  for (const e of exams) {
    const p = progress.get(e.id);
    if (!p) continue;
    const status = p.status;
    const cls = classNames.get(e.classId) ?? '';
    if (status === 'partial') {
      out.push({
        id: `partial:${e.id}`,
        kind: 'pending',
        title: 'Marks half done',
        message: `${e.name} (${cls}): ${p.entered} of ${p.roster} students entered.`,
        href: `/marks?exam=${e.id}`,
        date: e.date,
      });
    } else if (status === 'pending') {
      out.push({
        id: `pending:${e.id}`,
        kind: 'pending',
        title: 'Marks not entered',
        message: `${e.name} (${cls}) was held ${daysBetween(e.date, today) === 0 ? 'today' : `${daysBetween(e.date, today)} days ago`}.`,
        href: `/marks?exam=${e.id}`,
        date: e.date,
      });
    } else if (status === 'upcoming' && daysBetween(today, e.date) <= 7) {
      const d = daysBetween(today, e.date);
      out.push({
        id: `upcoming:${e.id}`,
        kind: 'upcoming',
        title: d === 0 ? 'Exam today' : d === 1 ? 'Exam tomorrow' : `Exam in ${d} days`,
        message: `${e.name} · ${cls}`,
        href: `/exams/${e.id}`,
        date: e.date,
      });
    }
  }
  for (const s of students) {
    const sum = summaries.get(s.id);
    if (s.status === 'active' && sum?.change !== null && sum?.change !== undefined && sum.change <= -8) {
      out.push({
        id: `attention:${s.id}:${sum.attempted}`,
        kind: 'attention',
        title: 'Scores dropping',
        message: `${s.name}'s last 3 exams are ${Math.abs(sum.change)} points below the 3 before.`,
        href: `/students/${s.id}`,
        date: sum.results[sum.results.length - 1]?.exam.date ?? today,
      });
    }
  }
  return out.sort((a, b) => b.date.localeCompare(a.date));
}
