export type CenterType = 'tuition_center' | 'coaching_institute' | 'academy' | 'test_prep';

export interface GradingScale {
  aPlus: number;
  a: number;
  bPlus: number;
  b: number;
  c: number;
}

export interface Center {
  id: string;
  name: string;
  code: string;
  type: CenterType;
  directorName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  /** Minimum percentage to pass an exam. */
  passPercent: number;
  /** Students whose average falls below this are flagged for attention. */
  attentionPercent: number;
  gradingScale: GradingScale;
  academicYears: string[];
  activeYear: string;
  createdAt: string;
  /** Where parents sign in, e.g. parents.ramtuitioncenter.com. Empty = not set up yet. */
  portalDomain: string;
  /** Students below this attendance % are flagged. */
  attendanceAlertPercent: number;
  /** What this center calls a class level: "Class" in India, "Grade" in the US, "Year" in the UK… */
  levelLabel: string;
  levelLabelPlural: string;
  billing: BillingSettings;
  /** WhatsApp Business messaging: auto-send settings and the prepaid message balance. */
  messaging?: MessagingSettings;
  /** Logo and identity printed on invoices, receipts, report cards and result sheets. */
  branding?: Branding;
}

export interface Branding {
  /** Logo as a data URL (resized on upload). Moves to file storage (R2) with the backend. '' = none. */
  logo: string;
  /** GSTIN printed on invoices, if the center is GST-registered. */
  gstin: string;
  /** Title printed on report cards; '' = "Progress report". */
  reportTitle?: string;
  /** Title printed on exam result sheets; '' = "Result sheet". */
  sheetTitle?: string;
}

export type SendChannel = 'whatsapp' | 'email';

export interface BillingSettings {
  /** Day of the month invoices are raised (1–28). */
  day: number;
  /** Invoices are due this many days after they're raised. */
  dueDays: number;
  /** Create the month's invoices by themselves on the billing day. */
  autoCreate: boolean;
  channels: SendChannel[];
  /** Shown on invoices and in messages so parents can pay by UPI. */
  upiId: string;
  /** Invoice numbers look like SMA-2610-001. */
  prefix: string;
  /** Printed at the bottom of every invoice, e.g. bank details or GST number. */
  note: string;
}

export type PaymentMethod = 'upi' | 'cash' | 'bank' | 'card' | 'other';

export interface Invoice {
  id: string;
  centerId: string;
  studentId: string;
  number: string;
  month: string; // YYYY-MM the fee is for
  issuedOn: string;
  dueOn: string;
  items: { label: string; amount: number }[];
  total: number;
  status: 'due' | 'paid' | 'void';
  paidOn?: string;
  method?: PaymentMethod;
  reference?: string;
  /** Last time it was sent to the parent, and how. */
  sentAt?: string;
  sentVia?: SendChannel[];
}

/** A teacher's access to the teacher app. They set their own password at first sign-in; the owner never sees it. */
export interface TeacherAccess {
  enabled: boolean;
  /** Email or mobile number the teacher signs in with. */
  login: string;
  /** One-time code to activate the app. */
  code: string;
  invitedAt: string;
  lastSeenAt?: string;
}

export interface AssessmentGroup {
  id: string;
  centerId: string;
  name: string;
  code: string;
  description: string;
  order: number;
  status: 'active' | 'archived';
  /** Planned number of exams in this group per academic year. */
  targetCount: number;
}

export interface ClassLevel {
  id: string;
  centerId: string;
  name: string;
  description: string;
  order: number;
}

export interface Batch {
  id: string;
  centerId: string;
  classId: string;
  name: string;
  /** Days the batch meets, 0 = Sunday … 6 = Saturday. */
  weekdays: number[];
  /** Display label derived from weekdays, e.g. "Mon – Fri". */
  days: string;
  startTime: string; // HH:MM 24h
  endTime: string;
  teacherId: string;
  subjectIds: string[];
  mode: BatchMode;
  room: string;
  capacity: number;
  /** Monthly fee in rupees; 0 = not set. */
  fee: number;
  startDate: string; // YYYY-MM-DD, '' = not set
  notes: string;
  /** Last day of classes, YYYY-MM-DD; '' or missing = open-ended. */
  endDate?: string;
  /** Joining link for online / hybrid classes (Google Meet, Zoom…). */
  meetLink?: string;
  /** The recurring Google Calendar event made for this batch, if any. */
  calendarEventId?: string;
  calendarLink?: string;
}

export type BatchMode = 'offline' | 'online' | 'hybrid';

export interface Subject {
  id: string;
  centerId: string;
  name: string;
  code: string;
  description: string;
}

export interface Teacher {
  id: string;
  centerId: string;
  name: string;
  designation: string;
  email: string;
  phone: string;
  subjectIds: string[];
  access?: TeacherAccess;
}

export interface Student {
  id: string;
  centerId: string;
  code: string; // e.g. STU-1024
  name: string;
  classId: string;
  batchId: string;
  rollNumber: string;
  parentName: string;
  parentPhone: string;
  parentEmail: string;
  status: 'active' | 'inactive';
  joinedOn: string;
  notes?: string;
  /** The parent agreed to receive updates on WhatsApp (required before the app messages them automatically). */
  whatsappOptIn?: boolean;
  /** Set when the student has a photo: its version, used to fetch /api/photos/<id>?v=<version>. */
  photo?: string;
}

export interface Exam {
  id: string;
  centerId: string;
  academicYear: string;
  groupId: string;
  name: string;
  date: string; // YYYY-MM-DD
  classId: string;
  /** Batches that sit this exam. Empty = every batch of the class. */
  batchIds: string[];
  subjectId: string;
  syllabus: string;
  maxMarks: number;
  instructions?: string;
  /** Codes parents enter to see this exam's results, one per batch (batchId → 6-digit code). */
  parentCodes?: Record<string, string>;
}

export interface MarkRecord {
  examId: string;
  studentId: string;
  marks: number | null;
  absent: boolean;
  remarks: string;
}

/** One class session of a batch. Everyone on the roster not listed as absent was present. */
export interface AttendanceSession {
  id: string;
  centerId: string;
  batchId: string;
  date: string; // YYYY-MM-DD
  absentIds: string[];
}

export type ContactChannel = 'whatsapp' | 'call' | 'email' | 'meeting' | 'portal';

/** A touchpoint with a student's parent: staff reaching out, or the parent opening the portal. */
export interface ParentContact {
  id: string;
  centerId: string;
  studentId: string;
  channel: ContactChannel;
  at: string; // ISO date-time
  note: string;
}

export interface AppData {
  version: number;
  activeCenterId: string;
  centers: Center[];
  groups: AssessmentGroup[];
  classes: ClassLevel[];
  batches: Batch[];
  subjects: Subject[];
  teachers: Teacher[];
  students: Student[];
  exams: Exam[];
  marks: MarkRecord[];
  attendance: AttendanceSession[];
  contacts: ParentContact[];
  invoices: Invoice[];
  /** Messages sent through the WhatsApp Business API (each one is charged to the center's balance). */
  messages?: MessageLog[];
  readNotificationIds: string[];
  /** True while the browser holds the demo dataset, so the UI can say so. */
  sample?: boolean;
}

/** upcoming: in the future, nothing entered · pending: held, nothing entered · partial: some marks in · completed: every student entered */
export type ExamStatus = 'upcoming' | 'pending' | 'partial' | 'completed';

export interface MessagingSettings {
  /** On the billing day, send each new invoice to opted-in parents by themselves. */
  autoSendInvoices: boolean;
  /** Send one reminder this many days after the due date; 0 = never. */
  reminderAfterDays: number;
  /** Prepaid balance for WhatsApp messages, in paise. */
  balancePaise: number;
}

export type MessageKind = 'invoice' | 'reminder';

export interface MessageLog {
  id: string;
  centerId: string;
  studentId: string;
  invoiceId?: string;
  kind: MessageKind;
  /** Recipient in international format without "+", e.g. 919840012345. */
  to: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  /** WhatsApp message id, for matching delivery receipts. */
  providerId?: string;
  error?: string;
  /** What the center was charged for this message (0 when it failed). */
  costPaise: number;
  at: string; // ISO date-time
}
