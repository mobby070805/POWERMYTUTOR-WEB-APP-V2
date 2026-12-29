'use client';

/**
 * The signed-in child's data for the parent web pages: exactly what the phone app's parent side gets
 * (/api/app/family/data), and the same derived numbers (attendance %, fees due, next class, level…).
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { AppFile } from '@/components/app/Attachments';
import { wordsFor, type Level } from '@/lib/activities';
import { formatDate } from '@/lib/format';
import { loadPortalMe, portalApi, type PortalMe } from '@/lib/portalApi';

export interface FPayment { id: string; invoiceId: string; number: string; amount: number; method: string; reference: string; paidOn: string; at: string }
export interface FInvoice { id: string; number: string; month: string; issuedOn: string; dueOn: string; items: { label: string; amount: number }[]; total: number; status: 'due' | 'paid'; paidOn: string | null; method: string | null; reference: string | null; term?: string | null; paid?: number; balance?: number; payments?: FPayment[] }
export interface FResult { kind?: 'term' | 'test'; term?: string; examId: string; name: string; date: string; subject: string; maxMarks: number; marks: number | null; absent: boolean; remarks: string; rank: number | null; of: number; highest: number | null; average: number | null }
export interface FTermResult { term: string; subjects: { subjectId: string; name: string; marks: number | null; max: number; absent: boolean; percent: number | null; grade: string | null }[]; total: number; max: number; percent: number | null; grade: string | null; gpa?: number | null; pe: { grade: string; remark: string } | null; remark: string; publishedAt?: string }
export interface FTeam { id: string; name: string; sport: string; coach: string; coachPhone: string; weekdays: number[]; startTime: string; practice: { held: number; present: number }; level: { name: string; finished: boolean; done: number; total: number } | null; matches: { id: string; title: string; date: string; place: string; result: string | null }[]; fitness: { test: string; value: number; unit: string; date: string }[] }
export interface FSchool { board: string; terms: string[]; gradeBands: { A: number; B: number; C: number; D: number }; termResults: FTermResult[]; sportsTeams?: FTeam[] }
export interface FHomework { id: string; title: string; body: string; dueOn: string; done: boolean; files: AppFile[]; at: string }
export interface FAward { id: string; kind: string; title: string; detail: string; by: string; at: string }
export interface FEvent { id: string; kind: string; title: string; date: string; place: string; result: string | null }
export interface Payment { bank: { accountName: string; bankName: string; accountNumber: string; bankCode: string; note: string } | null; link: { url: string; label: string } | null; upiButton: boolean }

export interface FamilyData {
  branding?: { logoUrl: string | null; website: string; signatory?: string };
  activity: { key: string; label: string; marks: boolean };
  levels: Level[];
  progress: { level: number; skillsDone: string[] };
  awards: FAward[];
  events: FEvent[];
  gallery: { id: string; caption: string; files: AppFile[]; at: string }[];
  institute: { id: string; name: string };
  today: string;
  login: string;
  student: { id: string; code: string; name: string; rollNumber: string; parentName: string; parentPhone: string; parentEmail: string; joinedOn: string; active: boolean };
  center: { name: string; phone: string; email: string; address: string; upiId?: string; note?: string; gradingScale?: Record<string, number> | null } | null;
  payment?: Payment;
  className: string;
  batch: { name: string; weekdays: number[]; startTime: string; endTime: string; startDate: string; endDate: string; room: string; mode: string; subjects: string[] } | null;
  teacher: { name: string; phone: string; designation: string } | null;
  attendance: { date: string; present: boolean }[];
  results: FResult[];
  school?: FSchool | null;
  upcoming: { id: string; name: string; date: string; subject: string; maxMarks: number }[];
  invoices: FInvoice[];
  homework: FHomework[];
  notices: { id: string; title: string; body: string; by: string; files: AppFile[]; at: string }[];
}

export const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const monthLabel = (m: string) => (m ? `${MONTHS[Number(m.slice(5, 7)) - 1] ?? ''} ${m.slice(0, 4)}` : '');
export const dayLabel = (iso: string, today?: string) => (today && iso === today ? 'Today' : today && iso === addDays(today, 1) ? 'Tomorrow' : formatDate(iso, { weekday: true }));
export function dueLabel(due: string, today: string) {
  if (due === today) return 'Due today';
  if (due === addDays(today, 1)) return 'Due tomorrow';
  return due < today ? `Was due ${formatDate(due)}` : `Due ${formatDate(due, { weekday: true })}`;
}
export const time12 = (v: string) => {
  if (!v) return '';
  const [h, m] = v.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

interface Ctx { me: PortalMe | null; data: FamilyData | null; error: string; reload: () => Promise<void> }
const FamilyCtx = createContext<Ctx | null>(null);

export function FamilyProvider({ children }: { children: React.ReactNode }) {
  const [me, setMe] = useState<PortalMe | null>(null);
  const [data, setData] = useState<FamilyData | null>(null);
  const [error, setError] = useState('');
  const reload = useCallback(async () => {
    try {
      setData(await portalApi<FamilyData>('/api/app/family/data'));
      setError('');
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    loadPortalMe()
      .then((m) => {
        if (m.role === 'teacher') return window.location.replace('/teach');
        if (m.role !== 'family') return window.location.replace('/dashboard');
        setMe(m);
        return reload();
      })
      .catch((e) => setError((e as Error).message));
  }, [reload]);
  return <FamilyCtx.Provider value={{ me, data, error, reload }}>{children}</FamilyCtx.Provider>;
}

export function useFamily() {
  const v = useContext(FamilyCtx);
  if (!v) throw new Error('useFamily must be inside FamilyProvider');
  const { data } = v;
  const view = useMemo(() => {
    if (!data) return null;
    const today = data.today;
    const b = data.batch;
    const runsOn = (date: string) => !!b && b.weekdays.includes(weekdayOf(date)) && (!b.startDate || b.startDate <= date) && (!b.endDate || b.endDate >= date);
    const attendanceSince = (days: number) => {
      const from = addDays(today, -days);
      const list = data.attendance.filter((a) => a.date >= from);
      if (!list.length) return null;
      const present = list.filter((a) => a.present).length;
      return { percent: Math.round((present / list.length) * 100), present, total: list.length };
    };
    let nextClass: string | null = null;
    for (let i = 0; i < 14 && !nextClass; i++) if (runsOn(addDays(today, i))) nextClass = addDays(today, i);
    const due = data.invoices.filter((i) => i.status === 'due');
    const overdue = due.filter((i) => i.dueOn < today);
    const dueTotal = due.reduce((n, i) => n + (i.balance ?? i.total), 0);
    const homeworkDue = data.homework.filter((h) => h.dueOn >= today).sort((a, z) => a.dueOn.localeCompare(z.dueOn));
    const words = wordsFor(data.activity?.key ?? 'tuition');
    const lv = data.levels ?? [];
    const finished = (data.progress?.level ?? 0) >= lv.length && lv.length > 0;
    const index = Math.min(data.progress?.level ?? 0, Math.max(lv.length - 1, 0));
    const current = lv[index];
    const skillsDone = finished ? current?.skills.map((k) => k.id) ?? [] : (data.progress?.skillsDone ?? []).filter((id) => current?.skills.some((k) => k.id === id));
    const journey = words.marks ? null : { levels: lv, index, finished, current, skillsDone, done: skillsDone.length, total: current?.skills.length ?? 0 };
    const upcomingEvents = (data.events ?? []).filter((e) => e.date >= today).sort((a, z) => a.date.localeCompare(z.date));
    return { ...data, today, words, journey, upcomingEvents, runsOn, attendanceSince, nextClass, due, overdue, dueTotal, homeworkDue, first: data.student.name.split(' ')[0] };
  }, [data]);
  return { ...v, view };
}

export type FamilyView = NonNullable<ReturnType<typeof useFamily>['view']>;
