'use client';

/**
 * The signed-in teacher's data for the teacher web pages: exactly what the phone app's teacher side gets
 * (/api/app/teacher/data), with the same lookups (roster, today's classes, missed days, words…).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AppFile } from '@/components/app/Attachments';
import { wordsFor, type Level } from '@/lib/activities';
import { loadPortalMe, portalApi, type PortalMe } from '@/lib/portalApi';
import { addDays } from './familyData';

export interface TBatch { id: string; centerId: string; classId: string; name: string; weekdays: number[]; startTime: string; endTime: string; startDate?: string; endDate?: string; subjectIds: string[]; room?: string }
export interface TStudent { id: string; code: string; name: string; batchId: string; classId: string; rollNumber: string; parentName: string; parentPhone: string; joinedOn: string }
export interface TSession { id: string; batchId: string; date: string; absentIds: string[] }
export interface TExam { id: string; name: string; date: string; classId: string; batchIds: string[]; subjectId: string; maxMarks: number }
export interface TMark { examId: string; studentId: string; marks: number | null; absent: boolean }
export interface Homework { id: string; batchId: string; subjectId?: string; mine?: boolean; title: string; body: string; dueOn: string; doneIds: string[]; files: AppFile[]; at: string }
export interface Notice { id: string; title: string; body: string; by: string; files: AppFile[]; at: string }
export interface WorkDay { teacherId: string; day: string; inAt: string | null; outAt: string | null; source: string }
export interface Payslip { id: string; teacherId: string; month: string; amount: number; method: string; reference: string; paidOn: string }

export interface TeacherData {
  branding?: { logoUrl: string | null; website: string; signatory?: string; address?: string; phone?: string; email?: string };
  institute: { id: string; name: string };
  today: string;
  teacher: { id: string; name: string; designation: string; phone: string; email: string; centerId: string; subjectIds: string[] };
  login: string;
  homework: Homework[];
  activityOf: Record<string, string>;
  activities: Record<string, { label: string; marks: boolean }>;
  levels: Record<string, Level[]>;
  progress: { studentId: string; activity: string; level: number; skillsDone: string[] }[];
  events: { id: string; kind: string; title: string; date: string; place: string; studentIds: string[]; results: Record<string, string> }[];
  gallery: { id: string; batchId: string; caption: string; files: AppFile[]; at: string }[];
  centers: { id: string; name: string; phone: string }[];
  classes: { id: string; name: string }[];
  subjects: { id: string; name: string }[];
  batches: TBatch[];
  students: TStudent[];
  attendance: TSession[];
  exams: TExam[];
  marks: TMark[];
  notices: Notice[];
  roles?: Record<string, { classTeacher: boolean; subjectIds: string[] }>;
  editable?: Record<string, string[]>;
  sentNotices?: (Omit<Notice, 'by'> & { batchId: string })[];
  school?: TSchool | null;
  work?: { days: WorkDay[]; monthly: number; payslips: Payslip[] };
  allSubjects?: { id: string; name: string; centerId: string }[];
}

/** A school's term data for the teacher (same as the phone app). */
export interface TSchool {
  terms: string[];
  gradeBands: { A: number; B: number; C: number; D: number };
  order: string[];
  subjects: { id: string; name: string; centerId: string }[];
  examMeta: Record<string, { term: string; kind: 'term' | 'test'; mine: boolean }>;
  peGrades: { studentId: string; term: string; grade: string; remark: string }[];
  remarks: { studentId: string; term: string; remark: string }[];
  published: { batchId: string; term: string; at: string }[];
  peBatchIds: string[];
}
export const PE = 'Physical Education';

/** How many past days a teacher can still mark (the server allows the same). */
export const BACK_DAYS = 6;
const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

interface Ctx { me: PortalMe | null; data: TeacherData | null; error: string; reload: () => Promise<void> }
const TeacherCtx = createContext<Ctx | null>(null);

export function TeacherProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<PortalMe | null>(null);
  const [data, setData] = useState<TeacherData | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setData(await portalApi<TeacherData>('/api/app/teacher/data'));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    loadPortalMe()
      .then((m) => {
        if (m.role === 'family') return window.location.replace('/family');
        if (m.role !== 'teacher') return window.location.replace('/dashboard');
        setMe(m);
        return reload();
      })
      .catch((e) => setError((e as Error).message));
  }, [reload]);
  return <TeacherCtx.Provider value={{ me, data, error, reload }}>{children}</TeacherCtx.Provider>;
}

export function useTeacher() {
  const v = useContext(TeacherCtx);
  if (!v) throw new Error('useTeacher must be inside TeacherProvider');
  const { data } = v;
  const view = useMemo(() => {
    if (!data) return null;
    const today = data.today;
    const byId = {
      batch: new Map(data.batches.map((b) => [b.id, b])),
      class: new Map(data.classes.map((c) => [c.id, c])),
      subject: new Map([...(data.allSubjects ?? []), ...data.subjects].map((s) => [s.id, s])),
      student: new Map(data.students.map((s) => [s.id, s])),
    };
    const batchLabel = (b: TBatch) => {
      const cls = byId.class.get(b.classId)?.name;
      return cls ? `${cls} · ${b.name}` : b.name;
    };
    const runsOn = (b: TBatch, date: string) => b.weekdays.includes(weekdayOf(date)) && (!b.startDate || b.startDate <= date) && (!b.endDate || b.endDate >= date);
    const roster = (batchId: string, date = today) =>
      data.students.filter((s) => s.batchId === batchId && (!s.joinedOn || s.joinedOn <= date)).sort((a, b) => a.name.localeCompare(b.name));
    const sessionOf = (batchId: string, date: string) => data.attendance.find((a) => a.batchId === batchId && a.date === date);
    const batches = [...data.batches].sort((a, b) => a.startTime.localeCompare(b.startTime));
    const isClassTeacher = (batchId: string) => data.roles?.[batchId]?.classTeacher ?? true;
    const subjectsIn = (batchId: string) => data.roles?.[batchId]?.subjectIds ?? [];
    const canEditMarks = (examId: string, batchId: string) => (data.editable && Object.keys(data.editable).length ? (data.editable[examId] ?? []).includes(batchId) : true);
    const classBatches = batches.filter((b) => isClassTeacher(b.id));
    const todays = classBatches.filter((b) => runsOn(b, today));
    const missed: { batch: TBatch; date: string }[] = [];
    for (let i = 1; i <= BACK_DAYS; i++) {
      const date = addDays(today, -i);
      for (const b of classBatches) if (runsOn(b, date) && !sessionOf(b.id, date) && roster(b.id, date).length) missed.push({ batch: b, date });
    }
    const attendancePercent = (s: TStudent, days = 30) => {
      const from = addDays(today, -days);
      const list = data.attendance.filter((a) => a.batchId === s.batchId && a.date >= from && (!s.joinedOn || a.date >= s.joinedOn));
      if (!list.length) return null;
      const present = list.filter((a) => !a.absentIds.includes(s.id)).length;
      return { percent: Math.round((present / list.length) * 100), present, total: list.length };
    };
    const examBatches = (e: TExam) => batches.filter((b) => b.classId === e.classId && (!e.batchIds.length || e.batchIds.includes(b.id)));
    const markOf = (examId: string, studentId: string) => data.marks.find((m) => m.examId === examId && m.studentId === studentId);
    const activity = (batchId: string) => {
      const key = data.activityOf?.[batchId] ?? 'tuition';
      return { key, label: data.activities?.[key]?.label ?? '', ...wordsFor(key) };
    };
    const keys = [...new Set(data.batches.map((b) => data.activityOf?.[b.id] ?? 'tuition'))];
    const words = !keys.length || keys.includes('tuition') || keys.includes('school') ? wordsFor('tuition') : keys.every((k) => wordsFor(k).progress === wordsFor(keys[0]).progress) ? wordsFor(keys[0]) : { ...wordsFor(keys[0]), progress: 'Progress', homework: 'Practice' };
    const levelBatches = batches.filter((b) => !activity(b.id).marks);
    const marksBatches = batches.filter((b) => activity(b.id).marks);
    const progressOf = (s: TStudent) => {
      const a = activity(s.batchId);
      if (a.marks) return null;
      const levels = data.levels?.[a.key] ?? [];
      const p = data.progress?.find((x) => x.studentId === s.id && x.activity === a.key);
      const index = p?.level ?? 0;
      const finished = levels.length > 0 && index >= levels.length;
      const current = levels[Math.min(index, levels.length - 1)];
      const skillsDone = finished ? current?.skills.map((k) => k.id) ?? [] : (p?.skillsDone ?? []).filter((id) => current?.skills.some((k) => k.id === id));
      return { activity: a, levels, index: Math.min(index, Math.max(levels.length - 1, 0)), finished, current, skillsDone, done: skillsDone.length, total: current?.skills.length ?? 0 };
    };
    const school = data.school ?? null;
    /** "Term 1 · Term exam" / "Term 1 · Class test" for school exams. */
    const examTag = (examId: string) => {
      const m = school?.examMeta?.[examId];
      return m ? { term: m.term, kind: m.kind, label: m.kind === 'term' ? `${m.term} · Term exam` : `${m.term} · Class test` } : null;
    };
    const isPublished = (batchId: string, term: string) => !!school?.published?.some((p) => p.batchId === batchId && p.term === term);
    return { ...data, today, byId, school, examTag, isPublished, batches, batchLabel, runsOn, roster, sessionOf, isClassTeacher, subjectsIn, canEditMarks, classBatches, todays, missed, attendancePercent, examBatches, markOf, activity, words, levelBatches, marksBatches, progressOf };
  }, [data]);
  return { ...v, view };
}

export type TeacherView = NonNullable<ReturnType<typeof useTeacher>['view']>;
