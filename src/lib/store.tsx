'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import {
  buildNotices,
  examProgress,
  indexMarks,
  summariesFor,
  type ExamProgress,
  type MarkIndex,
  type Notice,
  type StudentSummary,
} from './analytics';
import { billingDate, defaultBilling, draftInvoices } from './billing';
import { academicYearFor, daysLabel, nowISO, todayISO, uid } from './format';
import { attendanceByStudent, type AttendanceStat } from './insights';
import { messagingOf } from './messaging';
import { diffData, type ServerData } from './sync';
import type { BillingSummary } from './plans';
import { PlanLimitDialog, type LimitHit } from '@/components/billing/PlanLimitDialog';
import { AppLogo } from '@/components/ui/AppLogo';
import { DATA_VERSION, completeBatch, createEmptyCenter, createSampleData } from './seed';
import type {
  AppData,
  AssessmentGroup,
  AttendanceSession,
  Batch,
  Center,
  ClassLevel,
  ContactChannel,
  Exam,
  ExamStatus,
  Invoice,
  MarkRecord,
  MessageLog,
  MessagingSettings,
  ParentContact,
  PaymentMethod,
  SendChannel,
  Student,
  Subject,
  Teacher,
  TeacherAccess,
} from './types';


type Result = { ok: true } | { ok: false; message: string };

export type NewStudent = Pick<Student, 'name' | 'classId' | 'batchId' | 'parentName' | 'parentPhone' | 'parentEmail' | 'joinedOn'> & {
  rollNumber?: string;
};

interface StoreValue {
  data: AppData;
  center: Center;
  centers: Center[];
  groups: AssessmentGroup[]; // all groups (incl. archived), ordered
  activeGroups: AssessmentGroup[];
  classes: ClassLevel[];
  batches: Batch[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  /** Exams in the active academic year. */
  exams: Exam[];
  /** Every exam of this center, all years. */
  allExams: Exam[];
  markIndex: MarkIndex;
  /** Attendance sessions of this center, all years, oldest first. */
  attendance: AttendanceSession[];
  /** Attendance per student in the active academic year. */
  attendanceStats: Map<string, AttendanceStat>;
  /** Parent touchpoints of this center, newest first. */
  contacts: ParentContact[];
  /** Fee invoices of this center, newest first. */
  invoices: Invoice[];
  /** WhatsApp API messages of this center, newest first. */
  messages: MessageLog[];
  /** Status and entry progress for every exam of this center. */
  progress: Map<string, ExamProgress>;
  statusOf: (examId: string) => ExamStatus;
  summaries: Map<string, StudentSummary>;
  notices: Notice[];
  unreadNotices: number;
  classById: Map<string, ClassLevel>;
  batchById: Map<string, Batch>;
  groupById: Map<string, AssessmentGroup>;
  subjectById: Map<string, Subject>;
  teacherById: Map<string, Teacher>;
  studentById: Map<string, Student>;
  examById: Map<string, Exam>;
  classNames: Map<string, string>;

  switchCenter: (id: string) => void;
  addCenter: (name: string) => void;
  updateCenter: (patch: Partial<Center>) => void;
  setActiveYear: (year: string) => void;
  addYear: (year: string) => Result;

  saveGroup: (g: Partial<AssessmentGroup> & { name: string }) => AssessmentGroup;
  deleteGroup: (id: string) => Result;
  moveGroup: (id: string, dir: -1 | 1) => void;

  saveClass: (c: Partial<ClassLevel> & { name: string }) => void;
  deleteClass: (id: string) => Result;
  saveBatch: (b: Partial<Batch> & { name: string; classId: string }) => Batch;
  /** Moves students into a batch (and its class level), numbering them after the batch's last roll number. */
  moveStudents: (studentIds: string[], batchId: string) => void;
  deleteBatch: (id: string) => Result;
  saveSubject: (s: Partial<Subject> & { name: string }) => void;
  deleteSubject: (id: string) => Result;
  saveTeacher: (t: Partial<Teacher> & { name: string }) => Teacher;
  deleteTeacher: (id: string) => Result;

  saveStudent: (s: Partial<Student> & { name: string; classId: string; batchId: string }) => Student;
  /** Adds many students in one go, numbering IDs and roll numbers in sequence. */
  addStudents: (list: NewStudent[]) => Student[];
  deleteStudent: (id: string) => void;
  saveExam: (e: Partial<Exam> & { name: string }) => Exam;
  /** Sets parents' result codes on many exams at once (examId → batchId → code). */
  setExamCodes: (codes: Record<string, Record<string, string>>) => void;
  deleteExam: (id: string) => void;
  saveMarks: (examId: string, records: MarkRecord[]) => void;
  saveAttendance: (batchId: string, date: string, absentIds: string[]) => void;
  deleteAttendance: (batchId: string, date: string) => void;
  /** Records a parent touchpoint. Pass centerId when acting outside the active center (the parent portal). */
  logContact: (studentId: string, channel: ContactChannel, note?: string, centerId?: string) => void;

  /** Creates the month's missing invoices; returns how many were made. */
  createInvoices: (month: string) => number;
  markInvoicePaid: (id: string, payment: { paidOn: string; method: PaymentMethod; reference: string }) => void;
  markInvoiceUnpaid: (id: string) => void;
  voidInvoice: (id: string) => void;
  markInvoiceSent: (id: string, via: SendChannel) => void;

  saveMessaging: (patch: Partial<MessagingSettings>) => void;
  /** Adds credit to the WhatsApp balance (test credit in development; top-ups once payments exist). */
  addMessageBalance: (paise: number) => void;
  /** Records API sends: logs each one, charges the balance for the ones that went, marks invoices sent. */
  recordMessages: (logs: Omit<MessageLog, 'id' | 'centerId' | 'at'>[]) => void;
  setWhatsappOptIn: (studentIds: string[], value: boolean) => void;
  /** Turns the teacher app on (with a fresh code) or off. */
  setTeacherAccess: (teacherId: string, access: TeacherAccess | null) => void;
  touchTeacher: (teacherId: string) => void;

  markNoticesRead: (ids: string[]) => void;
  replaceData: (d: AppData) => void;
  resetSample: () => void;
  /** Wipe everything and start with one empty center. */
  startFresh: (centerName: string) => void;
}

const StoreContext = createContext<StoreValue | null>(null);

/** Brings older saved data up to the current shape. Never throws away a user's records. */
function migrate(d: AppData): AppData {
  // Untouched sample data is simply regenerated, so it gains attendance and parent history too.
  if (d.sample && d.version < 5) return createSampleData();
  return {
    ...d,
    version: DATA_VERSION,
    readNotificationIds: d.readNotificationIds ?? [],
    centers: d.centers.map((c) => ({
      ...c,
      portalDomain: c.portalDomain ?? '',
      attendanceAlertPercent: c.attendanceAlertPercent ?? 75,
      levelLabel: c.levelLabel ?? 'Class',
      levelLabelPlural: c.levelLabelPlural ?? 'Classes',
      billing: { ...defaultBilling(c.code), ...c.billing },
    })),
    batches: d.batches.map(completeBatch),
    students: d.students.map((s) => ({
      ...s,
      notes: s.notes ?? '',
      // Sample data saved before consent existed gets the same consent pattern as fresh sample data.
      whatsappOptIn: s.whatsappOptIn ?? (d.sample ? Number(s.code.replace(/\D/g, '')) % 7 !== 3 : undefined),
    })),
    // Exams made in the phone app (teachers) may come without a session: it follows the exam's date.
    exams: d.exams.map((e) => ({ ...e, batchIds: e.batchIds ?? [], syllabus: e.syllabus ?? '', academicYear: e.academicYear || academicYearFor(e.date || todayISO()) })),
    attendance: d.attendance ?? [],
    contacts: d.contacts ?? [],
    invoices: d.invoices ?? [],
  };
}

/* ----------------------------- server persistence ----------------------------- */

export type SyncState = 'saved' | 'saving' | 'error' | 'offline';

export interface Account {
  user: ServerData['user'];
  workspace: ServerData['workspace'];
  billing: BillingSummary;
  sync: SyncState;
  signOut: () => Promise<void>;
  /** After a plan change in Settings, so limits apply without a reload. */
  setBilling: (b: BillingSummary) => void;
}

const AccountContext = createContext<Account | null>(null);

/** The signed-in user, their workspace and whether changes have reached the server. */
export function useAccount() {
  return useContext(AccountContext);
}

interface Prefs {
  center?: string;
  read?: string[];
}

// Per-user, per-device view preferences (which center is open, which notices were read) — not shared data.
const prefsKey = (userId: string) => `pmt:prefs:${userId}`;

function readPrefs(userId: string): Prefs {
  try {
    return JSON.parse(localStorage.getItem(prefsKey(userId)) ?? '{}') as Prefs;
  } catch {
    return {};
  }
}

function assemble(s: ServerData, prefs: Prefs): AppData {
  const c = s.collections as Record<string, unknown[] | undefined>;
  const list = <T,>(k: string) => (c[k] ?? []) as T[];
  const d = migrate({
    version: DATA_VERSION,
    activeCenterId: '',
    centers: list('centers'),
    groups: list('groups'),
    classes: list('classes'),
    batches: list('batches'),
    subjects: list('subjects'),
    teachers: list('teachers'),
    students: list('students'),
    exams: list('exams'),
    marks: list('marks'),
    attendance: list('attendance'),
    contacts: list('contacts'),
    invoices: list('invoices'),
    messages: list('messages'),
    readNotificationIds: prefs.read ?? [],
    sample: false,
  } as AppData);
  d.activeCenterId = d.centers.find((x) => x.id === prefs.center)?.id ?? d.centers[0]?.id ?? '';
  return d;
}

function toLogin() {
  const next = window.location.pathname + window.location.search;
  window.location.replace(`/login?next=${encodeURIComponent(next)}`);
}

/** The server refuses data until the email is confirmed and a plan is paid — go to that step. */
async function toGate(res: Response) {
  const { gate } = (await res.json().catch(() => ({}))) as { gate?: string };
  if (gate !== 'verify' && gate !== 'billing') return false;
  window.location.replace(gate === 'verify' ? '/verify-email' : '/billing');
  return true;
}

/**
 * A save was refused for going over the plan: undo just the growth (new students / reactivated
 * ones, or new branches) and keep every other unsaved edit.
 */
function withoutGrowth(synced: AppData, target: AppData, kind: LimitHit['kind']): AppData {
  if (kind === 'branches') {
    const ids = new Set(synced.centers.map((c) => c.id));
    const centers = target.centers.filter((c) => ids.has(c.id));
    return { ...target, centers, activeCenterId: ids.has(target.activeCenterId) ? target.activeCenterId : synced.activeCenterId };
  }
  const before = new Map(synced.students.map((x) => [x.id, x]));
  const students = target.students
    .filter((x) => before.has(x.id))
    .map((x) => (x.status === 'active' && before.get(x.id)!.status !== 'active' ? before.get(x.id)! : x));
  return { ...target, students };
}

/**
 * Loads the signed-in workspace from the server and saves every change back: only rows that
 * changed are sent, a few hundred milliseconds after the edit, retried until they land.
 */
export function StoreProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<AppData | null>(null);
  const [account, setAccount] = useState<Omit<Account, 'sync' | 'signOut' | 'setBilling'> | null>(null);
  const [sync, setSync] = useState<SyncState>('saved');
  const [limitHit, setLimitHit] = useState<LimitHit | null>(null);
  const dataRef = useRef<AppData | null>(null);
  const synced = useRef<AppData | null>(null);
  const inflight = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const retryDelay = useRef(2000);
  const serverUpdatedAt = useRef('');
  dataRef.current = data;

  const fetchAll = useCallback(async () => {
    const res = await fetch('/api/data', { cache: 'no-store' });
    if (res.status === 401) {
      toLogin();
      return null;
    }
    if (res.status === 403 && (await toGate(res))) return null;
    if (!res.ok) throw new Error(`Load failed (${res.status})`);
    return (await res.json()) as ServerData;
  }, []);

  useEffect(() => {
    let alive = true;
    fetchAll()
      .then((s) => {
        if (!s || !alive) return;
        if (!(s.collections.centers ?? []).length) {
          window.location.replace('/onboarding');
          return;
        }
        const d = assemble(s, readPrefs(s.user.id));
        synced.current = d;
        serverUpdatedAt.current = s.updatedAt;
        setAccount({ user: s.user, workspace: s.workspace, billing: s.billing });
        setData(d);
      })
      .catch(() => alive && setSync('offline'));
    return () => {
      alive = false;
    };
  }, [fetchAll]);

  const timerFlush = useRef<() => void>(() => undefined);

  const schedule = useCallback((ms: number) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => timerFlush.current(), ms);
  }, []);

  const flush = useCallback(async () => {
    if (inflight.current) return;
    const target = dataRef.current;
    if (!target || !synced.current) return;
    const ops = diffData(synced.current, target);
    if (!ops.length) {
      synced.current = target;
      setSync('saved');
      return;
    }
    inflight.current = true;
    setSync('saving');
    try {
      let updatedAt = '';
      for (let i = 0; i < ops.length; i += 2500) {
        const res = await fetch('/api/data/sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ ops: ops.slice(i, i + 2500), workspaceName: target.centers[0]?.name }),
        });
        if (res.status === 401) {
          inflight.current = false;
          return toLogin();
        }
        if (res.status === 403 && (await toGate(res.clone()))) {
          inflight.current = false;
          return;
        }
        if (res.status === 402) {
          const hit = (await res.json().catch(() => ({}))) as { code?: string; kind?: LimitHit['kind']; limit?: number };
          if (hit.code === 'limit' && hit.kind) {
            inflight.current = false;
            setLimitHit({ kind: hit.kind, limit: hit.limit ?? 0 });
            setData((cur) => (cur && synced.current ? withoutGrowth(synced.current, cur, hit.kind!) : cur));
            setSync('saved');
            return;
          }
        }
        if (!res.ok) throw new Error(`Save failed (${res.status})`);
        updatedAt = ((await res.json()) as { updatedAt: string }).updatedAt;
      }
      synced.current = target;
      serverUpdatedAt.current = updatedAt;
      retryDelay.current = 2000;
      inflight.current = false;
      if (dataRef.current !== target) schedule(300);
      else setSync('saved');
    } catch {
      inflight.current = false;
      setSync(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'error');
      schedule(retryDelay.current);
      retryDelay.current = Math.min(retryDelay.current * 2, 30000);
    }
  }, [schedule]);

  timerFlush.current = () => void flush();

  // Every change: remember view preferences locally, and queue a save of the shared data.
  useEffect(() => {
    if (!data || !account) return;
    try {
      localStorage.setItem(prefsKey(account.user.id), JSON.stringify({ center: data.activeCenterId, read: data.readNotificationIds } satisfies Prefs));
    } catch {
      /* private mode — preferences just aren't remembered */
    }
    if (synced.current && synced.current !== data) schedule(500);
  }, [data, account, schedule]);

  // Warn before closing with unsaved changes; pick up other staff's edits when the tab comes back.
  useEffect(() => {
    const pending = () => inflight.current || (dataRef.current !== null && synced.current !== dataRef.current);
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (pending()) e.preventDefault();
    };
    const onFocus = async () => {
      if (document.visibilityState !== 'visible' || pending() || !account) return;
      try {
        const res = await fetch('/api/data/version', { cache: 'no-store' });
        if (res.status === 401) return toLogin();
        const { updatedAt } = (await res.json()) as { updatedAt: string };
        if (updatedAt <= serverUpdatedAt.current || pending()) return;
        const s = await fetchAll();
        if (!s || pending()) return;
        const d = assemble(s, readPrefs(s.user.id));
        synced.current = d;
        serverUpdatedAt.current = s.updatedAt;
        setData(d);
      } catch {
        /* offline — try again next time */
      }
    };
    const onOnline = () => schedule(0);
    window.addEventListener('beforeunload', onBeforeUnload);
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('focus', onFocus);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('beforeunload', onBeforeUnload);
      document.removeEventListener('visibilitychange', onFocus);
      window.removeEventListener('focus', onFocus);
      window.removeEventListener('online', onOnline);
    };
  }, [account, fetchAll, schedule]);

  const accountValue = useMemo<Account | null>(
    () =>
      account && {
        ...account,
        sync,
        signOut: async () => {
          await fetch('/api/auth/logout', { method: 'POST' }).catch(() => undefined);
          window.location.replace('/login');
        },
        setBilling: (billing) => setAccount((a) => (a ? { ...a, billing } : a)),
      },
    [account, sync],
  );

  if (!data || !accountValue) return <BootScreen />;
  return (
    <AccountContext.Provider value={accountValue}>
      <StoreInner data={data} setData={setData}>
        {children}
      </StoreInner>
      <SyncBadge state={sync} />
      <PlanLimitDialog hit={limitHit} billing={accountValue.billing} onClose={() => setLimitHit(null)} />
    </AccountContext.Provider>
  );
}

function SyncBadge({ state }: { state: SyncState }) {
  if (state === 'saved') return null;
  const text = state === 'saving' ? 'Saving…' : state === 'offline' ? 'Offline — changes will save when you’re back' : 'Couldn’t save — retrying…';
  return (
    <div
      className={`no-print pointer-events-none fixed bottom-20 left-4 z-[85] rounded-full px-3 py-1.5 text-[12px] font-medium shadow-soft lg:bottom-4 ${
        state === 'saving' ? 'bg-white text-ink-muted ring-1 ring-ink/10' : 'bg-ink text-white'
      }`}
      role="status"
      aria-live="polite"
    >
      {text}
    </div>
  );
}

function BootScreen() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center gap-4 bg-cream-soft" role="status">
      <AppLogo size={48} className="animate-pulse" />
      <span className="text-sm text-ink-muted">Loading your center…</span>
    </div>
  );
}

/** "Weekly test" → "WT", "Half-yearly" → "HY", "Seed" → "SEED". */
function codeFor(name: string) {
  const words = name.trim().split(/[\s-]+/).filter(Boolean);
  return words.length > 1 ? words.map((w) => w[0]).join('').slice(0, 5) : name.trim().slice(0, 5);
}

function byOrder<T extends { order: number }>(a: T, b: T) {
  return a.order - b.order;
}

function StoreInner({
  data,
  setData,
  children,
}: {
  data: AppData;
  setData: React.Dispatch<React.SetStateAction<AppData | null>>;
  children: React.ReactNode;
}) {
  const update = useCallback(
    (fn: (d: AppData) => AppData) => setData((d) => (d ? fn(d) : d)),
    [setData],
  );

  const center = data.centers.find((c) => c.id === data.activeCenterId) ?? data.centers[0];
  const cid = center.id;

  const derived = useMemo(() => {
    const groups = data.groups.filter((g) => g.centerId === cid).sort(byOrder);
    const classes = data.classes.filter((c) => c.centerId === cid).sort(byOrder);
    const batches = data.batches.filter((b) => b.centerId === cid).sort((a, b) => a.startTime.localeCompare(b.startTime));
    const subjects = data.subjects.filter((s) => s.centerId === cid);
    const teachers = data.teachers.filter((t) => t.centerId === cid);
    const students = data.students.filter((s) => s.centerId === cid);
    const allExams = data.exams.filter((e) => e.centerId === cid).sort((a, b) => a.date.localeCompare(b.date));
    const exams = allExams.filter((e) => e.academicYear === center.activeYear);
    const markIndex = indexMarks(data.marks);
    const attendance = data.attendance.filter((a) => a.centerId === cid).sort((a, b) => a.date.localeCompare(b.date));
    const yearAttendance = attendance.filter((a) => academicYearFor(a.date) === center.activeYear);
    const contacts = data.contacts.filter((c) => c.centerId === cid).sort((a, b) => b.at.localeCompare(a.at));
    const invoices = data.invoices
      .filter((i) => i.centerId === cid)
      .sort((a, b) => b.issuedOn.localeCompare(a.issuedOn) || a.number.localeCompare(b.number));
    const messages = (data.messages ?? []).filter((m) => m.centerId === cid).sort((a, b) => b.at.localeCompare(a.at));
    const today = todayISO();
    const progress = new Map(allExams.map((e) => [e.id, examProgress(e, markIndex, students, today)]));
    const summaries = summariesFor(students, exams, markIndex);
    const classNames = new Map(classes.map((c) => [c.id, c.name]));
    const notices = buildNotices(exams, progress, summaries, students, classNames, today);
    const read = new Set(data.readNotificationIds);
    return {
      groups,
      activeGroups: groups.filter((g) => g.status === 'active'),
      classes,
      batches,
      subjects,
      teachers,
      students,
      allExams,
      exams,
      markIndex,
      attendance,
      attendanceStats: attendanceByStudent(students, yearAttendance),
      contacts,
      invoices,
      messages,
      progress,
      statusOf: (examId: string) => progress.get(examId)?.status ?? 'upcoming',
      summaries,
      classNames,
      notices,
      unreadNotices: notices.filter((n) => !read.has(n.id)).length,
      classById: new Map(classes.map((c) => [c.id, c])),
      batchById: new Map(batches.map((b) => [b.id, b])),
      groupById: new Map(groups.map((g) => [g.id, g])),
      subjectById: new Map(subjects.map((s) => [s.id, s])),
      teacherById: new Map(teachers.map((t) => [t.id, t])),
      studentById: new Map(students.map((s) => [s.id, s])),
      examById: new Map(allExams.map((e) => [e.id, e])),
    };
  }, [data, cid, center.activeYear]);

  const value = useMemo<StoreValue>(() => {
    const patchCenter = (patch: Partial<Center>) =>
      update((d) => ({ ...d, centers: d.centers.map((c) => (c.id === cid ? { ...c, ...patch } : c)) }));

    function upsert<T extends { id: string }>(list: T[], item: T) {
      return list.some((x) => x.id === item.id) ? list.map((x) => (x.id === item.id ? item : x)) : [...list, item];
    }

    return {
      data,
      center,
      centers: data.centers,
      ...derived,

      switchCenter: (id) => update((d) => ({ ...d, activeCenterId: id })),
      addCenter: (name) => {
        const id = uid('ctr');
        const { center: c, groups } = createEmptyCenter(name, id);
        update((d) => ({ ...d, centers: [...d.centers, c], groups: [...d.groups, ...groups], activeCenterId: id }));
      },
      updateCenter: patchCenter,
      setActiveYear: (year) => patchCenter({ activeYear: year }),
      addYear: (year) => {
        const y = year.trim();
        if (!/^\d{4}[–-]\d{2}$/.test(y)) return { ok: false, message: 'Use the format 2027–28.' };
        const norm = y.replace('-', '–');
        if (center.academicYears.includes(norm)) return { ok: false, message: 'That year already exists.' };
        const years = [...center.academicYears, norm].sort().reverse();
        patchCenter({ academicYears: years });
        return { ok: true };
      },

      saveGroup: (g) => {
        const existing = g.id ? data.groups.find((x) => x.id === g.id) : undefined;
        const count = data.groups.filter((x) => x.centerId === cid).length;
        const item: AssessmentGroup = {
          id: existing?.id ?? uid('grp'),
          centerId: cid,
          name: g.name.trim(),
          code: (g.code || codeFor(g.name)).trim().toUpperCase(),
          description: g.description?.trim() ?? existing?.description ?? '',
          order: existing?.order ?? count + 1,
          status: g.status ?? existing?.status ?? 'active',
          targetCount: g.targetCount ?? existing?.targetCount ?? 10,
        };
        update((d) => ({ ...d, groups: upsert(d.groups, item) }));
        return item;
      },
      deleteGroup: (id) => {
        const used = data.exams.filter((e) => e.groupId === id).length;
        if (used) return { ok: false, message: `${used} exams use this group. Archive it instead.` };
        update((d) => ({ ...d, groups: d.groups.filter((g) => g.id !== id) }));
        return { ok: true };
      },
      moveGroup: (id, dir) =>
        update((d) => {
          const list = d.groups.filter((g) => g.centerId === cid).sort(byOrder);
          const i = list.findIndex((g) => g.id === id);
          const j = i + dir;
          if (i < 0 || j < 0 || j >= list.length) return d;
          [list[i], list[j]] = [list[j], list[i]];
          const order = new Map(list.map((g, k) => [g.id, k + 1]));
          return { ...d, groups: d.groups.map((g) => (order.has(g.id) ? { ...g, order: order.get(g.id)! } : g)) };
        }),

      saveClass: (c) =>
        update((d) => {
          const existing = c.id ? d.classes.find((x) => x.id === c.id) : undefined;
          const item: ClassLevel = {
            id: existing?.id ?? uid('cls'),
            centerId: cid,
            name: c.name.trim(),
            description: c.description?.trim() ?? existing?.description ?? '',
            order: existing?.order ?? d.classes.filter((x) => x.centerId === cid).length + 1,
          };
          return { ...d, classes: upsert(d.classes, item) };
        }),
      deleteClass: (id) => {
        if (data.batches.some((b) => b.classId === id)) return { ok: false, message: 'Remove its batches first.' };
        if (data.exams.some((e) => e.classId === id)) return { ok: false, message: 'This class has exams. Delete them first.' };
        update((d) => ({ ...d, classes: d.classes.filter((c) => c.id !== id) }));
        return { ok: true };
      },
      saveBatch: (b) => {
        const existing = b.id ? data.batches.find((x) => x.id === b.id) : undefined;
        const weekdays = b.weekdays ?? existing?.weekdays ?? [1, 2, 3, 4, 5];
        const item: Batch = {
          id: existing?.id ?? b.id ?? uid('bat'),
          centerId: cid,
          classId: b.classId,
          name: b.name.trim(),
          weekdays,
          days: daysLabel(weekdays),
          startTime: b.startTime ?? existing?.startTime ?? '17:00',
          endTime: b.endTime ?? existing?.endTime ?? '19:00',
          teacherId: b.teacherId ?? existing?.teacherId ?? '',
          subjectIds: b.subjectIds ?? existing?.subjectIds ?? [],
          mode: b.mode ?? existing?.mode ?? 'offline',
          room: b.room?.trim() ?? existing?.room ?? '',
          capacity: b.capacity ?? existing?.capacity ?? 30,
          fee: b.fee ?? existing?.fee ?? 0,
          startDate: b.startDate ?? existing?.startDate ?? '',
          notes: b.notes?.trim() ?? existing?.notes ?? '',
          endDate: b.endDate ?? existing?.endDate ?? '',
          meetLink: b.meetLink?.trim() ?? existing?.meetLink ?? '',
          calendarEventId: b.calendarEventId ?? existing?.calendarEventId,
          calendarLink: b.calendarLink ?? existing?.calendarLink,
        };
        update((d) => {
          // Moving a batch to another class moves its students too.
          const students =
            existing && existing.classId !== item.classId
              ? d.students.map((s) => (s.batchId === item.id ? { ...s, classId: item.classId } : s))
              : d.students;
          return { ...d, batches: upsert(d.batches, item), students };
        });
        return item;
      },
      moveStudents: (studentIds, batchId) =>
        update((d) => {
          const batch = d.batches.find((b) => b.id === batchId);
          if (!batch) return d;
          const ids = new Set(studentIds);
          let last = d.students.filter((s) => s.batchId === batchId && !ids.has(s.id)).reduce((m, s) => Math.max(m, Number(s.rollNumber) || 0), 0);
          return {
            ...d,
            students: d.students.map((s) =>
              ids.has(s.id) && s.batchId !== batchId
                ? { ...s, batchId, classId: batch.classId, rollNumber: String(++last).padStart(2, '0') }
                : s,
            ),
          };
        }),
      deleteBatch: (id) => {
        const n = data.students.filter((s) => s.batchId === id).length;
        if (n) return { ok: false, message: `Move its ${n} students to another batch first.` };
        update((d) => ({
          ...d,
          batches: d.batches.filter((b) => b.id !== id),
          exams: d.exams.map((e) => ({ ...e, batchIds: e.batchIds.filter((x) => x !== id) })),
          attendance: d.attendance.filter((a) => a.batchId !== id),
        }));
        return { ok: true };
      },
      saveSubject: (s) =>
        update((d) => {
          const existing = s.id ? d.subjects.find((x) => x.id === s.id) : undefined;
          const item: Subject = {
            id: existing?.id ?? uid('sub'),
            centerId: cid,
            name: s.name.trim(),
            code: (s.code || s.name.slice(0, 4)).trim().toUpperCase(),
            description: s.description?.trim() ?? existing?.description ?? '',
          };
          return { ...d, subjects: upsert(d.subjects, item) };
        }),
      deleteSubject: (id) => {
        const n = data.exams.filter((e) => e.subjectId === id).length;
        if (n) return { ok: false, message: `${n} exams use this subject.` };
        update((d) => ({
          ...d,
          subjects: d.subjects.filter((s) => s.id !== id),
          teachers: d.teachers.map((t) => ({ ...t, subjectIds: t.subjectIds.filter((x) => x !== id) })),
        }));
        return { ok: true };
      },
      saveTeacher: (t) => {
        const existing = t.id ? data.teachers.find((x) => x.id === t.id) : undefined;
        const item: Teacher = {
          id: existing?.id ?? uid('tch'),
          centerId: cid,
          name: t.name.trim(),
          designation: t.designation?.trim() ?? existing?.designation ?? '',
          email: t.email?.trim() ?? existing?.email ?? '',
          phone: t.phone?.trim() ?? existing?.phone ?? '',
          subjectIds: t.subjectIds ?? existing?.subjectIds ?? [],
          access: 'access' in t ? t.access : existing?.access,
        };
        update((d) => ({ ...d, teachers: upsert(d.teachers, item) }));
        return item;
      },
      deleteTeacher: (id) => {
        update((d) => ({
          ...d,
          teachers: d.teachers.filter((t) => t.id !== id),
          batches: d.batches.map((b) => (b.teacherId === id ? { ...b, teacherId: '' } : b)),
        }));
        return { ok: true };
      },

      saveStudent: (s) => {
        const existing = s.id ? data.students.find((x) => x.id === s.id) : undefined;
        const centerStudents = data.students.filter((x) => x.centerId === cid);
        const maxCode = centerStudents.reduce((m, x) => Math.max(m, Number(x.code.replace(/\D/g, '')) || 0), 1000);
        const inBatch = centerStudents.filter((x) => x.batchId === s.batchId);
        const maxRoll = inBatch.reduce((m, x) => Math.max(m, Number(x.rollNumber) || 0), 0);
        const item: Student = {
          id: existing?.id ?? uid('stu'),
          centerId: cid,
          code: existing?.code ?? `STU-${maxCode + 1}`,
          name: s.name.trim(),
          classId: s.classId,
          batchId: s.batchId,
          rollNumber:
            s.rollNumber?.trim() ||
            (existing && existing.batchId === s.batchId ? existing.rollNumber : String(maxRoll + 1).padStart(2, '0')),
          parentName: s.parentName?.trim() ?? existing?.parentName ?? '',
          parentPhone: s.parentPhone?.trim() ?? existing?.parentPhone ?? '',
          parentEmail: s.parentEmail?.trim() ?? existing?.parentEmail ?? '',
          status: s.status ?? existing?.status ?? 'active',
          joinedOn: s.joinedOn ?? existing?.joinedOn ?? todayISO(),
          notes: s.notes ?? existing?.notes ?? '',
          whatsappOptIn: s.whatsappOptIn ?? existing?.whatsappOptIn,
          photo: s.photo === '' ? undefined : (s.photo ?? existing?.photo),
        };
        update((d) => ({ ...d, students: upsert(d.students, item) }));
        return item;
      },
      addStudents: (list) => {
        const centerStudents = data.students.filter((x) => x.centerId === cid);
        let code = centerStudents.reduce((m, x) => Math.max(m, Number(x.code.replace(/\D/g, '')) || 0), 1000);
        const lastRoll = new Map<string, number>();
        for (const s of centerStudents) lastRoll.set(s.batchId, Math.max(lastRoll.get(s.batchId) ?? 0, Number(s.rollNumber) || 0));
        const items: Student[] = list.map((s) => {
          const next = (lastRoll.get(s.batchId) ?? 0) + 1;
          const roll = s.rollNumber?.trim() || String(next).padStart(2, '0');
          lastRoll.set(s.batchId, Math.max(next, Number(roll) || 0));
          code += 1;
          return {
            id: uid('stu'),
            centerId: cid,
            code: `STU-${code}`,
            name: s.name.trim(),
            classId: s.classId,
            batchId: s.batchId,
            rollNumber: roll,
            parentName: s.parentName.trim(),
            parentPhone: s.parentPhone.trim(),
            parentEmail: s.parentEmail.trim(),
            status: 'active',
            joinedOn: s.joinedOn || todayISO(),
            notes: '',
          };
        });
        update((d) => ({ ...d, students: [...d.students, ...items] }));
        return items;
      },
      deleteStudent: (id) =>
        update((d) => ({
          ...d,
          students: d.students.filter((s) => s.id !== id),
          marks: d.marks.filter((m) => m.studentId !== id),
          contacts: d.contacts.filter((c) => c.studentId !== id),
          invoices: d.invoices.filter((i) => i.studentId !== id),
          attendance: d.attendance.map((a) =>
            a.absentIds.includes(id) ? { ...a, absentIds: a.absentIds.filter((x) => x !== id) } : a,
          ),
        })),
      saveExam: (e) => {
        const existing = e.id ? data.exams.find((x) => x.id === e.id) : undefined;
        const date = e.date ?? existing?.date ?? todayISO();
        // The exam belongs to the session its date falls in; add that session if it's new.
        const year = academicYearFor(date);
        const item: Exam = {
          id: existing?.id ?? uid('exm'),
          centerId: cid,
          academicYear: year,
          groupId: e.groupId ?? existing?.groupId ?? '',
          name: e.name.trim(),
          date,
          classId: e.classId ?? existing?.classId ?? '',
          batchIds: e.batchIds ?? existing?.batchIds ?? [],
          subjectId: e.subjectId ?? existing?.subjectId ?? '',
          syllabus: e.syllabus?.trim() ?? existing?.syllabus ?? '',
          maxMarks: e.maxMarks ?? existing?.maxMarks ?? 100,
          instructions: e.instructions?.trim() ?? existing?.instructions ?? '',
          parentCodes: e.parentCodes ?? existing?.parentCodes,
        };
        update((d) => ({
          ...d,
          exams: upsert(d.exams, item),
          centers: d.centers.map((c) =>
            c.id === cid && !c.academicYears.includes(year)
              ? { ...c, academicYears: [...c.academicYears, year].sort().reverse() }
              : c,
          ),
        }));
        return item;
      },
      setExamCodes: (codes) =>
        update((d) => ({
          ...d,
          exams: d.exams.map((x) => (codes[x.id] ? { ...x, parentCodes: { ...x.parentCodes, ...codes[x.id] } } : x)),
        })),
      deleteExam: (id) =>
        update((d) => ({ ...d, exams: d.exams.filter((e) => e.id !== id), marks: d.marks.filter((m) => m.examId !== id) })),
      saveMarks: (examId, records) =>
        update((d) => ({ ...d, marks: [...d.marks.filter((m) => m.examId !== examId), ...records] })),
      saveAttendance: (batchId, date, absentIds) =>
        update((d) => {
          const existing = d.attendance.find((a) => a.batchId === batchId && a.date === date);
          // The batch's own center, so the teacher app saves correctly whichever center staff have open.
          const centerId = d.batches.find((b) => b.id === batchId)?.centerId ?? cid;
          const item: AttendanceSession = { id: existing?.id ?? uid('att'), centerId, batchId, date, absentIds };
          return { ...d, attendance: upsert(d.attendance, item) };
        }),
      deleteAttendance: (batchId, date) =>
        update((d) => ({ ...d, attendance: d.attendance.filter((a) => !(a.batchId === batchId && a.date === date)) })),
      createInvoices: (month) => {
        const fresh = draftInvoices(center, derived.students, derived.batches, data.invoices.filter((i) => i.centerId === cid), month);
        if (fresh.length) update((d) => ({ ...d, invoices: [...d.invoices, ...fresh] }));
        return fresh.length;
      },
      markInvoicePaid: (id, payment) =>
        update((d) => ({ ...d, invoices: d.invoices.map((i) => (i.id === id ? { ...i, status: 'paid', ...payment } : i)) })),
      markInvoiceUnpaid: (id) =>
        update((d) => ({
          ...d,
          invoices: d.invoices.map((i) => (i.id === id ? { ...i, status: 'due', paidOn: undefined, method: undefined, reference: undefined } : i)),
        })),
      voidInvoice: (id) => update((d) => ({ ...d, invoices: d.invoices.map((i) => (i.id === id ? { ...i, status: 'void' } : i)) })),
      markInvoiceSent: (id, via) =>
        update((d) => ({
          ...d,
          invoices: d.invoices.map((i) =>
            i.id === id ? { ...i, sentAt: nowISO(), sentVia: Array.from(new Set([...(i.sentVia ?? []), via])) } : i,
          ),
        })),
      saveMessaging: (patch) =>
        update((d) => ({
          ...d,
          centers: d.centers.map((c) => (c.id === cid ? { ...c, messaging: { ...messagingOf(c), ...patch } } : c)),
        })),
      addMessageBalance: (paise) =>
        update((d) => ({
          ...d,
          centers: d.centers.map((c) =>
            c.id === cid ? { ...c, messaging: { ...messagingOf(c), balancePaise: messagingOf(c).balancePaise + paise } } : c,
          ),
        })),
      recordMessages: (logs) =>
        update((d) => {
          const at = nowISO();
          const entries: MessageLog[] = logs.map((l) => ({ ...l, id: uid('msg'), centerId: cid, at }));
          const charged = entries.reduce((a, m) => a + m.costPaise, 0);
          const sentInvoices = new Set(entries.filter((m) => m.status !== 'failed' && m.invoiceId).map((m) => m.invoiceId!));
          return {
            ...d,
            messages: [...(d.messages ?? []), ...entries],
            centers: d.centers.map((c) =>
              c.id === cid ? { ...c, messaging: { ...messagingOf(c), balancePaise: messagingOf(c).balancePaise - charged } } : c,
            ),
            invoices: d.invoices.map((i) =>
              sentInvoices.has(i.id) ? { ...i, sentAt: at, sentVia: Array.from(new Set([...(i.sentVia ?? []), 'whatsapp' as const])) } : i,
            ),
          };
        }),
      setWhatsappOptIn: (studentIds, value) => {
        const ids = new Set(studentIds);
        update((d) => ({ ...d, students: d.students.map((s) => (ids.has(s.id) ? { ...s, whatsappOptIn: value } : s)) }));
      },
      setTeacherAccess: (teacherId, access) =>
        update((d) => ({
          ...d,
          teachers: d.teachers.map((t) => (t.id === teacherId ? { ...t, access: access ?? (t.access ? { ...t.access, enabled: false } : undefined) } : t)),
        })),
      touchTeacher: (teacherId) =>
        update((d) => ({
          ...d,
          teachers: d.teachers.map((t) =>
            t.id === teacherId && t.access ? { ...t, access: { ...t.access, lastSeenAt: nowISO() } } : t,
          ),
        })),
      logContact: (studentId, channel, note = '', centerId = cid) =>
        update((d) => ({
          ...d,
          contacts: [
            ...d.contacts,
            { id: uid('con'), centerId, studentId, channel, at: nowISO(), note: note.trim() },
          ],
        })),

      markNoticesRead: (ids) =>
        update((d) => ({ ...d, readNotificationIds: Array.from(new Set([...d.readNotificationIds, ...ids])) })),
      replaceData: (next) => update(() => migrate({ ...next, sample: false })),
      resetSample: () => update(() => createSampleData()),
      startFresh: (name) => {
        const id = uid('ctr');
        const { center: c, groups } = createEmptyCenter(name, id);
        update(() => ({
          version: DATA_VERSION,
          activeCenterId: id,
          centers: [c],
          groups,
          classes: [],
          batches: [],
          subjects: [],
          teachers: [],
          students: [],
          exams: [],
          marks: [],
          attendance: [],
          contacts: [],
          invoices: [],
          readNotificationIds: [],
          sample: false,
        }));
      },
    };
  }, [data, center, cid, derived, update]);

  // On or after the billing day, the month's invoices appear by themselves (if the center wants that).
  // Worked out from the latest data inside the update, so running twice never doubles them.
  const month = todayISO().slice(0, 7);
  useEffect(() => {
    if (!center.billing.autoCreate || billingDate(month, center.billing) > todayISO()) return;
    update((d) => {
      const c = d.centers.find((x) => x.id === cid);
      if (!c) return d;
      const fresh = draftInvoices(
        c,
        d.students.filter((s) => s.centerId === cid),
        d.batches.filter((b) => b.centerId === cid),
        d.invoices.filter((i) => i.centerId === cid),
        month,
      );
      return fresh.length ? { ...d, invoices: [...d.invoices, ...fresh] } : d;
    });
  }, [cid, month, center.billing, update]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error('useStore must be used inside StoreProvider');
  return ctx;
}

export function isValidBackup(x: unknown): x is AppData {
  const d = x as AppData;
  return (
    !!d &&
    typeof d.version === 'number' &&
    Array.isArray(d.centers) &&
    d.centers.length > 0 &&
    ['groups', 'classes', 'batches', 'subjects', 'teachers', 'students', 'exams', 'marks'].every((k) =>
      Array.isArray((d as unknown as Record<string, unknown>)[k]),
    )
  );
}
