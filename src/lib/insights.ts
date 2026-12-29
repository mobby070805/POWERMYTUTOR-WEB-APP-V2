/**
 * Attendance, teacher and parent-engagement numbers. Like analytics.ts, everything here is
 * computed from records — nothing is stored or hard-coded.
 */
import { averageOf, needsMarks, examRoster, type StudentSummary } from './analytics';
import { addDays, daysBetween, round1 } from './format';
import type { AttendanceSession, Batch, Center, ContactChannel, Exam, ExamStatus, ParentContact, Student, Teacher } from './types';

export interface AttendanceStat {
  held: number;
  present: number;
  /** null when no sessions were held for this student yet. */
  percent: number | null;
}

const EMPTY: AttendanceStat = { held: 0, present: 0, percent: null };

function stat(held: number, present: number): AttendanceStat {
  return { held, present, percent: held ? round1((present / held) * 100) : null };
}

/** Sessions of each student's batch since they joined, and how many they attended. */
export function attendanceByStudent(students: Student[], sessions: AttendanceSession[], from = '') {
  const byBatch = new Map<string, AttendanceSession[]>();
  for (const s of sessions) {
    if (from && s.date < from) continue;
    const list = byBatch.get(s.batchId);
    if (list) list.push(s);
    else byBatch.set(s.batchId, [s]);
  }
  const out = new Map<string, AttendanceStat>();
  for (const st of students) {
    const mine = (byBatch.get(st.batchId) ?? []).filter((x) => !st.joinedOn || x.date >= st.joinedOn);
    const absent = mine.filter((x) => x.absentIds.includes(st.id)).length;
    out.set(st.id, mine.length ? stat(mine.length, mine.length - absent) : EMPTY);
  }
  return out;
}

/** Combined attendance for a set of students (e.g. a batch or a teacher's batches). */
export function pooledAttendance(ids: string[], byStudent: Map<string, AttendanceStat>): AttendanceStat {
  let held = 0;
  let present = 0;
  for (const id of ids) {
    const a = byStudent.get(id);
    if (!a) continue;
    held += a.held;
    present += a.present;
  }
  return stat(held, present);
}

export interface WeakReason {
  kind: 'low-average' | 'dropping' | 'low-attendance' | 'missed-exams';
  label: string;
}

/** Why a student needs help — empty when they're doing fine. */
export function weakReasons(
  sum: StudentSummary | undefined,
  att: AttendanceStat | undefined,
  center: Center,
): WeakReason[] {
  const out: WeakReason[] = [];
  if (sum?.average !== null && sum?.average !== undefined && sum.average < center.attentionPercent)
    out.push({ kind: 'low-average', label: `Average ${sum.average}%` });
  if (sum?.change !== null && sum?.change !== undefined && sum.change <= -8)
    out.push({ kind: 'dropping', label: `Down ${Math.abs(sum.change)} pts` });
  if (att?.percent !== null && att?.percent !== undefined && att.held >= 5 && att.percent < center.attendanceAlertPercent)
    out.push({ kind: 'low-attendance', label: `Attendance ${att.percent}%` });
  if (sum && sum.absent >= 2) out.push({ kind: 'missed-exams', label: `Missed ${sum.absent} exams` });
  return out;
}

export interface TeacherStat {
  teacher: Teacher;
  batches: Batch[];
  students: Student[];
  average: number | null;
  passRate: number | null;
  /** Mean of students' "last 3 vs 3 before" change. */
  improvement: number | null;
  attendance: AttendanceStat;
  weak: number;
  /** Exams sat by their batches that still need marks. */
  marksPending: number;
}

export function teacherStats(
  teachers: Teacher[],
  batches: Batch[],
  students: Student[],
  exams: Exam[],
  statusOf: (id: string) => ExamStatus,
  summaries: Map<string, StudentSummary>,
  attendance: Map<string, AttendanceStat>,
  center: Center,
): TeacherStat[] {
  return teachers
    .map((t) => {
      const tb = batches.filter((b) => b.teacherId === t.id);
      const ids = new Set(tb.map((b) => b.id));
      const ts = students.filter((s) => s.status === 'active' && ids.has(s.batchId));
      const percents = ts.flatMap((s) =>
        (summaries.get(s.id)?.results ?? []).map((r) => r.percent).filter((p): p is number => p !== null),
      );
      const pending = exams.filter(
        (e) => needsMarks(statusOf(e.id)) && examRoster(e, students).some((s) => ids.has(s.batchId)),
      ).length;
      return {
        teacher: t,
        batches: tb,
        students: ts,
        average: averageOf(percents),
        passRate: percents.length ? round1((percents.filter((p) => p >= center.passPercent).length / percents.length) * 100) : null,
        improvement: averageOf(ts.map((s) => summaries.get(s.id)?.change)),
        attendance: pooledAttendance(ts.map((s) => s.id), attendance),
        weak: ts.filter((s) => weakReasons(summaries.get(s.id), attendance.get(s.id), center).length > 0).length,
        marksPending: pending,
      };
    })
    .sort((a, b) => (b.average ?? -1) - (a.average ?? -1));
}

export const CHANNEL_LABEL: Record<ContactChannel, string> = {
  whatsapp: 'WhatsApp',
  call: 'Call',
  email: 'Email',
  meeting: 'Meeting',
  portal: 'Portal visit',
};

export interface EngagementStat {
  /** Most recent touchpoint of any kind, per student. */
  lastContact: Map<string, ParentContact>;
  /** Most recent parent-initiated portal visit, per student. */
  lastPortal: Map<string, ParentContact>;
  reached30: number;
  portal30: number;
  byChannel30: Record<ContactChannel, number>;
}

export function engagement(contacts: ParentContact[], today: string): EngagementStat {
  const lastContact = new Map<string, ParentContact>();
  const lastPortal = new Map<string, ParentContact>();
  const since = addDays(today, -30);
  const reached = new Set<string>();
  const portal = new Set<string>();
  const byChannel30: Record<ContactChannel, number> = { whatsapp: 0, call: 0, email: 0, meeting: 0, portal: 0 };
  for (const c of contacts) {
    const prev = lastContact.get(c.studentId);
    if (!prev || c.at > prev.at) lastContact.set(c.studentId, c);
    if (c.channel === 'portal') {
      const p = lastPortal.get(c.studentId);
      if (!p || c.at > p.at) lastPortal.set(c.studentId, c);
    }
    if (c.at.slice(0, 10) >= since) {
      reached.add(c.studentId);
      byChannel30[c.channel]++;
      if (c.channel === 'portal') portal.add(c.studentId);
    }
  }
  return { lastContact, lastPortal, reached30: reached.size, portal30: portal.size, byChannel30 };
}

export function daysSince(iso: string | undefined, today: string) {
  return iso ? daysBetween(iso.slice(0, 10), today) : null;
}
