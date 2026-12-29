/**
 * Sample data so a new visitor sees a working center. Everything the app shows
 * (averages, ranks, pass rates) is computed from these records — nothing is hard-coded.
 * Exam dates are generated relative to today so the sample never goes stale.
 */
import { billingDate, defaultBilling, draftInvoices, shiftMonth } from './billing';
import { academicYearFor, addDays, daysBetween, daysLabel, parseDaysLabel, todayISO, weekdayOf } from './format';
import type {
  AppData,
  AssessmentGroup,
  AttendanceSession,
  Batch,
  Center,
  ClassLevel,
  Exam,
  Invoice,
  MarkRecord,
  ParentContact,
  PaymentMethod,
  Student,
  Subject,
  Teacher,
} from './types';

export const DATA_VERSION = 5;

/** Exam type names centers commonly use — offered as one-tap additions. */
export const EXAM_TYPE_PRESETS: { name: string; description: string; targetCount: number }[] = [
  { name: 'Weekly test', description: 'Short weekly topic check', targetCount: 30 },
  { name: 'Unit test', description: 'Chapter-wise test', targetCount: 12 },
  { name: 'Slip test', description: 'Quick in-class test', targetCount: 40 },
  { name: 'Monthly test', description: 'Monthly cumulative review', targetCount: 10 },
  { name: 'Revision test', description: 'Revision of completed portions', targetCount: 6 },
  { name: 'Quarterly', description: 'Quarterly exam', targetCount: 1 },
  { name: 'Half-yearly', description: 'Half-yearly exam', targetCount: 1 },
  { name: 'Annual', description: 'Annual exam', targetCount: 1 },
  { name: 'Mock test', description: 'Full-length practice paper', targetCount: 6 },
  { name: 'Model exam', description: 'Board pattern model paper', targetCount: 4 },
  { name: 'Pre-board', description: 'Board rehearsal', targetCount: 2 },
];

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST = [
  'Aarav', 'Diya', 'Ishaan', 'Nila', 'Kabir', 'Saanvi', 'Arjun', 'Keerthana', 'Varun', 'Pooja',
  'Nikhil', 'Lavanya', 'Surya', 'Ahana', 'Pranav', 'Janani', 'Rithvik', 'Shruti', 'Dev', 'Bhavya',
  'Madhav', 'Nandini', 'Yash', 'Harini', 'Akash', 'Riya', 'Gautham', 'Swathi', 'Naveen', 'Anika',
  'Vishal', 'Mithra', 'Rohit', 'Sanjana', 'Tarun', 'Aditi', 'Karan', 'Vaishnavi', 'Hari', 'Isha',
  'Sameer', 'Tanvi', 'Ashwin', 'Nisha', 'Rahul', 'Gayathri', 'Vivek', 'Sowmya', 'Manav', 'Kavin',
];
const LAST = [
  'Iyer', 'Menon', 'Reddy', 'Pillai', 'Krishnan', 'Rao', 'Nair', 'Sharma', 'Srinivasan', 'Balaji',
  'Chandran', 'Gupta', 'Mehta', 'Subramanian', 'Joseph', 'Varghese', 'Rajan', 'Das', 'Kulkarni', 'Hegde',
];
const PARENT_FIRST = [
  'Suresh', 'Lakshmi', 'Ramesh', 'Meena', 'Prakash', 'Revathi', 'Mohan', 'Anitha', 'Venkat', 'Radha',
  'Senthil', 'Kavitha', 'Ganesh', 'Uma', 'Rajesh', 'Deepa', 'Kumar', 'Sudha', 'Anand', 'Geetha',
];

const REMARKS_HIGH = ['Excellent accuracy', 'Clear, well-set-out working', 'Strong on proofs', 'Top of the batch'];
const REMARKS_MID = ['Good effort', 'Minor calculation slips', 'Revise formulas once more', 'Improving steadily'];
const REMARKS_LOW = ['Needs a remedial session', 'Revise the chapter basics', 'Practise more word problems', 'Speak to parent'];

interface StudentPlan {
  batchId: string;
  classId: string;
  count: number;
}

interface ExamPlan {
  groupId: string;
  name: string;
  offset: number;
  classId: string;
  subjectId: string;
  syllabus: string;
  maxMarks?: number;
  withMarks?: boolean;
}

function buildStudents(
  centerId: string,
  plans: StudentPlan[],
  startCode: number,
  rand: () => number,
  fixed: { name: string; parentName: string }[] = [],
  joinedOn: string,
): Student[] {
  const used = new Set<string>();
  const out: Student[] = [];
  let code = startCode;
  let fixedIdx = 0;
  for (const plan of plans) {
    for (let i = 0; i < plan.count; i++) {
      let name: string;
      let parentName: string;
      if (fixedIdx < fixed.length && plan === plans[0]) {
        ({ name, parentName } = fixed[fixedIdx++]);
      } else {
        do {
          name = `${FIRST[Math.floor(rand() * FIRST.length)]} ${LAST[Math.floor(rand() * LAST.length)]}`;
        } while (used.has(name));
        parentName = `${PARENT_FIRST[Math.floor(rand() * PARENT_FIRST.length)]} ${name.split(' ')[1]}`;
      }
      used.add(name);
      const phoneTail = String(10000 + Math.floor(rand() * 89999));
      const emailUser = parentName.toLowerCase().replace(/[^a-z]+/g, '.').replace(/\.$/, '');
      out.push({
        id: `${centerId}-stu-${code}`,
        centerId,
        code: `STU-${code}`,
        name,
        classId: plan.classId,
        batchId: plan.batchId,
        rollNumber: String(i + 1).padStart(2, '0'),
        parentName,
        parentPhone: `+91 98${Math.floor(rand() * 9)}${Math.floor(rand() * 9)}0 ${phoneTail}`,
        parentEmail: `${emailUser}@gmail.com`,
        status: rand() < 0.04 ? 'inactive' : 'active',
        joinedOn: addDays(joinedOn, Math.floor(rand() * 20)),
        // Most sample parents have agreed to WhatsApp updates; a few haven't, so the consent screens have something to show.
        whatsappOptIn: code % 7 !== 3,
      });
      code++;
    }
  }
  return out;
}

function buildExams(centerId: string, year: string, today: string, plans: ExamPlan[]): Exam[] {
  return plans.map((p, i) => ({
    id: `${centerId}-exam-${i + 1}`,
    centerId,
    academicYear: year,
    groupId: p.groupId,
    name: p.name,
    date: addDays(today, p.offset),
    classId: p.classId,
    batchIds: [],
    subjectId: p.subjectId,
    syllabus: p.syllabus,
    maxMarks: p.maxMarks ?? 100,
  }));
}

function buildMarks(
  exams: Exam[],
  plans: ExamPlan[],
  students: Student[],
  today: string,
  rand: () => number,
): MarkRecord[] {
  // Each student has a stable ability and a gentle trend, so charts show real movement.
  const ability = new Map<string, number>();
  const trend = new Map<string, number>();
  students.forEach((s, i) => {
    const base = 48 + rand() * 44;
    ability.set(s.id, base);
    // A few students clearly improving or slipping, so the attention lists have content.
    const t = i % 11 === 3 ? 1.6 : i % 13 === 5 ? -1.8 : (rand() - 0.45) * 0.8;
    trend.set(s.id, t);
  });

  const out: MarkRecord[] = [];
  const indexByClass = new Map<string, number>();
  const sorted = exams
    .map((e, i) => ({ e, plan: plans[i] }))
    .sort((a, b) => a.e.date.localeCompare(b.e.date));

  for (const { e, plan } of sorted) {
    if (e.date >= today || plan.withMarks === false) continue;
    const idx = (indexByClass.get(e.classId) ?? 0) + 1;
    indexByClass.set(e.classId, idx);
    const difficulty = (rand() - 0.6) * 14;
    for (const s of students) {
      if (s.classId !== e.classId || s.status !== 'active') continue;
      const absent = rand() < 0.03;
      if (absent) {
        out.push({ examId: e.id, studentId: s.id, marks: null, absent: true, remarks: '' });
        continue;
      }
      const raw = ability.get(s.id)! + difficulty + trend.get(s.id)! * idx + (rand() - 0.5) * 18;
      const percent = Math.max(14, Math.min(100, raw));
      const marks = Math.round((percent / 100) * e.maxMarks);
      const r = rand();
      let remarks = '';
      if (r < 0.35) {
        const list = percent >= 85 ? REMARKS_HIGH : percent >= 60 ? REMARKS_MID : REMARKS_LOW;
        remarks = list[Math.floor(rand() * list.length)];
      }
      out.push({ examId: e.id, studentId: s.id, marks, absent: false, remarks });
    }
  }
  return out;
}

type BatchInput = Omit<Batch, 'weekdays' | 'subjectIds' | 'mode' | 'fee' | 'startDate' | 'notes'> &
  Partial<Pick<Batch, 'weekdays' | 'subjectIds' | 'mode' | 'fee' | 'startDate' | 'notes'>>;

/** Fills the newer batch fields; weekdays are read from the days label when missing. */
export function completeBatch(b: BatchInput): Batch {
  const weekdays = b.weekdays?.length ? b.weekdays : parseDaysLabel(b.days);
  return {
    ...b,
    weekdays,
    days: daysLabel(weekdays),
    subjectIds: b.subjectIds ?? [],
    mode: b.mode ?? 'offline',
    fee: b.fee ?? 0,
    startDate: b.startDate ?? '',
    notes: b.notes ?? '',
  };
}

/** Class sessions on each batch's days up to yesterday, with realistic, student-specific absences. */
function buildAttendance(batches: Batch[], students: Student[], today: string, days: number, rand: () => number) {
  const rate = new Map<string, number>();
  students.forEach((s, i) => rate.set(s.id, i % 17 === 6 ? 0.62 + rand() * 0.08 : 0.86 + rand() * 0.13));
  const out: AttendanceSession[] = [];
  for (const b of batches) {
    const roster = students.filter((s) => s.batchId === b.id && s.status === 'active');
    for (let d = days; d >= 1; d--) {
      const date = addDays(today, -d);
      if (!b.weekdays.includes(weekdayOf(date))) continue;
      // An occasional holiday with no class.
      if (rand() < 0.04) continue;
      const absentIds = roster.filter((s) => s.joinedOn <= date && rand() > rate.get(s.id)!).map((s) => s.id);
      out.push({ id: `${b.id}-att-${date}`, centerId: b.centerId, batchId: b.id, date, absentIds });
    }
  }
  return out;
}

/** The last few months' invoices: older months mostly paid, the latest one partly. */
function buildInvoices(center: Center, students: Student[], batches: Batch[], today: string, rand: () => number) {
  let out: Invoice[] = [];
  const methods: PaymentMethod[] = ['upi', 'upi', 'upi', 'cash', 'bank'];
  for (const by of [-2, -1, 0]) {
    const month = shiftMonth(today.slice(0, 7), by);
    if (billingDate(month, center.billing) > today) continue;
    const fresh = draftInvoices(center, students, batches, out, month);
    const age = daysBetween(billingDate(month, center.billing), today);
    for (const inv of fresh) {
      inv.sentAt = `${inv.issuedOn}T09:00:00`;
      inv.sentVia = center.billing.channels;
      // The longer an invoice has been out, the likelier it's paid.
      const paid = rand() < (age > 40 ? 0.97 : age > 12 ? 0.85 : 0.4);
      if (!paid) continue;
      inv.status = 'paid';
      inv.paidOn = addDays(inv.issuedOn, Math.min(age, Math.floor(rand() * (center.billing.dueDays + 3))));
      inv.method = methods[Math.floor(rand() * methods.length)];
      inv.reference = inv.method === 'upi' ? `UPI${Math.floor(100000000 + rand() * 899999999)}` : '';
    }
    out = out.concat(fresh);
  }
  return out;
}

function buildContacts(students: Student[], today: string, rand: () => number) {
  const out: ParentContact[] = [];
  const notes = ['Shared latest test result', 'Discussed homework routine', 'Asked about extra class', 'Fee reminder', ''];
  students.forEach((s, i) => {
    if (s.status !== 'active') return;
    // About a quarter of parents haven't been reached recently, so the follow-up lists have content.
    const n = i % 4 === 1 ? 0 : 1 + Math.floor(rand() * 4);
    for (let k = 0; k < n; k++) {
      const r = rand();
      const channel = r < 0.45 ? 'portal' : r < 0.8 ? 'whatsapp' : r < 0.93 ? 'call' : 'meeting';
      const day = addDays(today, -Math.floor(rand() * 55) - 1);
      const hh = String(8 + Math.floor(rand() * 12)).padStart(2, '0');
      out.push({
        id: `${s.id}-c${k}`,
        centerId: s.centerId,
        studentId: s.id,
        channel,
        at: `${day}T${hh}:${String(Math.floor(rand() * 60)).padStart(2, '0')}:00`,
        note: channel === 'portal' ? '' : notes[Math.floor(rand() * notes.length)],
      });
    }
  });
  return out;
}

function sunriseMaths(today: string, year: string, prevYear: string, rand: () => number) {
  const c = 'mma';
  const center: Center = {
    id: c,
    name: 'Sunrise Maths Academy',
    code: 'SMA',
    type: 'tuition_center',
    directorName: 'Mrs. Lakshmi Raghavan',
    email: 'office@sunrisemaths.example',
    phone: '+91 98410 23412',
    address: '14, 2nd Main Road, Adyar',
    city: 'Chennai',
    passPercent: 40,
    attentionPercent: 65,
    gradingScale: { aPlus: 90, a: 80, bPlus: 70, b: 60, c: 50 },
    academicYears: [year, prevYear],
    activeYear: year,
    createdAt: addDays(today, -140),
    portalDomain: 'parents.sunrisemaths.example',
    attendanceAlertPercent: 75,
    levelLabel: 'Class',
    levelLabelPlural: 'Classes',
    billing: { ...defaultBilling('SMA'), day: 5, upiId: 'sunrisemaths@okicici', note: 'Fees once paid are not refundable. Bank transfer: HDFC Bank, A/c 50200012345678, IFSC HDFC0001234.' },
  };

  const groups: AssessmentGroup[] = [
    { id: `${c}-g-seed`, centerId: c, name: 'Seed', code: 'SEED', description: 'Chapter-wise unit tests', order: 1, status: 'active', targetCount: 14 },
    { id: `${c}-g-plant`, centerId: c, name: 'Plant', code: 'PLANT', description: 'Combined multi-chapter tests', order: 2, status: 'active', targetCount: 7 },
    { id: `${c}-g-flower`, centerId: c, name: 'Flower', code: 'FLOWER', description: 'Full-portion board models', order: 3, status: 'active', targetCount: 7 },
  ];

  const classes: ClassLevel[] = [
    { id: `${c}-VII`, centerId: c, name: 'Class VII', description: 'Foundation maths', order: 1 },
    { id: `${c}-VIII`, centerId: c, name: 'Class VIII', description: 'Algebra and geometry', order: 2 },
    { id: `${c}-IX`, centerId: c, name: 'Class IX', description: 'Pre-board and Olympiad track', order: 3 },
    { id: `${c}-X`, centerId: c, name: 'Class X', description: 'Board exam preparation', order: 4 },
  ];

  const teachers: Teacher[] = [
    { id: `${c}-t1`, centerId: c, name: 'Mr. R. Shankaran', designation: 'Head of Mathematics', email: 'shankaran@sunrisemaths.example', phone: '+91 98410 23412', subjectIds: [`${c}-math`], access: { enabled: true, login: 'shankaran@sunrisemaths.example', code: '482913', invitedAt: addDays(today, -20), lastSeenAt: `${addDays(today, -1)}T07:05:00` } },
    { id: `${c}-t2`, centerId: c, name: 'Mrs. Ananya Sen', designation: 'Senior Faculty, Foundation', email: 'ananya@sunrisemaths.example', phone: '+91 98410 77891', subjectIds: [`${c}-math`, `${c}-sci`] },
    { id: `${c}-t3`, centerId: c, name: 'Dr. Vikram Joshi', designation: 'Lead Faculty, Class IX', email: 'vikram@sunrisemaths.example', phone: '+91 98410 56123', subjectIds: [`${c}-math`] },
    { id: `${c}-t4`, centerId: c, name: 'Ms. Keerthi Sundaram', designation: 'Faculty, Board Prep', email: 'keerthi@sunrisemaths.example', phone: '+91 98410 99402', subjectIds: [`${c}-math`, `${c}-sci`] },
  ];

  const subjects: Subject[] = [
    { id: `${c}-math`, centerId: c, name: 'Mathematics', code: 'MATH', description: 'Arithmetic, algebra, geometry and trigonometry' },
    { id: `${c}-sci`, centerId: c, name: 'Science', code: 'SCI', description: 'Physics, chemistry and biology basics' },
  ];

  const b = (id: string, classId: string, name: string, days: string, s: string, e: string, t: string, room: string, fee: number, mode: Batch['mode'] = 'offline') =>
    completeBatch({
      id: `${c}-${id}`, centerId: c, classId: `${c}-${classId}`, name, days, startTime: s, endTime: e, teacherId: `${c}-${t}`, room, capacity: 40,
      subjectIds: [`${c}-math`], fee, mode, startDate: addDays(today, -135),
    });
  const batches: Batch[] = [
    b('viii-m', 'VIII', 'Morning', 'Mon – Fri', '06:30', '08:30', 't1', 'Hall A', 2500),
    b('viii-e', 'VIII', 'Evening', 'Mon – Fri', '17:00', '19:00', 't1', 'Hall B', 2500),
    b('viii-w', 'VIII', 'Weekend Intensive', 'Sat, Sun', '09:00', '13:00', 't2', 'Room 3', 3000, 'hybrid'),
    b('ix-m', 'IX', 'Morning', 'Mon – Fri', '06:30', '08:30', 't3', 'Hall C', 2800),
    b('ix-e', 'IX', 'Evening', 'Mon – Fri', '17:00', '19:00', 't3', 'Hall C', 2800),
    b('x-m', 'X', 'Board Focus Morning', 'Mon – Sat', '06:00', '08:30', 't1', 'Hall A', 3500),
    b('x-e', 'X', 'Board Focus Evening', 'Mon – Sat', '17:00', '19:30', 't4', 'Hall B', 3500),
    b('vii-m', 'VII', 'Morning Foundation', 'Mon, Wed, Fri', '07:00', '08:30', 't2', 'Room 102', 1800),
    b('vii-e', 'VII', 'Evening Foundation', 'Tue, Thu, Sat', '16:30', '18:00', 't2', 'Google Meet', 1500, 'online'),
  ];

  const students = buildStudents(
    c,
    [
      { batchId: `${c}-viii-m`, classId: `${c}-VIII`, count: 15 },
      { batchId: `${c}-viii-e`, classId: `${c}-VIII`, count: 12 },
      { batchId: `${c}-viii-w`, classId: `${c}-VIII`, count: 9 },
      { batchId: `${c}-ix-m`, classId: `${c}-IX`, count: 12 },
      { batchId: `${c}-ix-e`, classId: `${c}-IX`, count: 10 },
      { batchId: `${c}-x-m`, classId: `${c}-X`, count: 12 },
      { batchId: `${c}-x-e`, classId: `${c}-X`, count: 9 },
      { batchId: `${c}-vii-m`, classId: `${c}-VII`, count: 9 },
      { batchId: `${c}-vii-e`, classId: `${c}-VII`, count: 8 },
    ],
    1024,
    rand,
    [
      { name: 'Arun Kumar', parentName: 'Sundar Kumar' },
      { name: 'Priya Sharma', parentName: 'Rajesh Sharma' },
      { name: 'Ananya Verma', parentName: 'Deepak Verma' },
      { name: 'Vikram Rao', parentName: 'Kameshwar Rao' },
      { name: 'Divya Nair', parentName: 'Sreedhar Nair' },
      { name: 'Karthik Subbaraj', parentName: 'Subbaraj M.' },
      { name: 'Meera Nambiar', parentName: 'Raghavan Nambiar' },
      { name: 'Siddharth Iyer', parentName: 'Ganesh Iyer' },
      { name: 'Tara Balakrishnan', parentName: 'Balakrishnan S.' },
      { name: 'Aditya Swaminathan', parentName: 'Swaminathan T.' },
      { name: 'Kavya Raman', parentName: 'Ramanathan K.' },
      { name: 'Harish Venkatesh', parentName: 'Venkatesh Prasad' },
      { name: 'Sneha Chawla', parentName: 'Ashok Chawla' },
      { name: 'Rohan Deshmukh', parentName: 'Prakash Deshmukh' },
      { name: 'Rahul Menon', parentName: 'Manoj Menon' },
    ],
    addDays(today, -130),
  );

  const seed = `${c}-g-seed`;
  const plant = `${c}-g-plant`;
  const flower = `${c}-g-flower`;
  const math = `${c}-math`;
  const sci = `${c}-sci`;
  const VIII = `${c}-VIII`;
  const seedTopics = [
    'Rational numbers', 'Linear equations in one variable', 'Understanding quadrilaterals', 'Data handling',
    'Squares and square roots', 'Cubes and cube roots', 'Comparing quantities', 'Compound interest',
    'Algebraic expressions and identities', 'Mensuration', 'Exponents and powers', 'Direct and inverse proportions',
    'Factorisation', 'Introduction to graphs',
  ];
  const seedOffsets = [-108, -100, -92, -84, -76, -68, -60, -52, -44, -4, 4, 12, 20, 28];
  const plantTopics = [
    'Units 1–3', 'Units 4–6', 'Units 1–6 (Term 1)', 'Units 7–8', 'Units 9–10', 'Units 1–10 cumulative', 'Units 11–14',
  ];
  const plantOffsets = [-75, -59, -41, -29, -19, -9, 38];
  const flowerOffsets = [-16, -12, -6, 53, 68, 83, 104];

  const plans: ExamPlan[] = [
    ...seedTopics.map((t, i) => ({ groupId: seed, name: `Seed ${String(i + 1).padStart(2, '0')} · ${t}`, offset: seedOffsets[i], classId: VIII, subjectId: math, syllabus: t })),
    ...plantTopics.map((t, i) => ({ groupId: plant, name: `Plant ${i + 1} · ${t}`, offset: plantOffsets[i], classId: VIII, subjectId: math, syllabus: `Combined portion: ${t}` })),
    ...flowerOffsets.map((o, i) => ({ groupId: flower, name: `Flower ${i + 1} · Full portion model`, offset: o, classId: VIII, subjectId: math, syllabus: 'Full syllabus, board pattern' })),
    // Class IX
    ...['Number systems', 'Polynomials', 'Coordinate geometry', 'Linear equations in two variables', 'Lines and angles', 'Triangles', 'Quadrilaterals', 'Circles', 'Heron’s formula'].map((t, i) => ({
      groupId: seed, name: `Seed ${String(i + 1).padStart(2, '0')} · ${t}`, offset: -100 + i * 12, classId: `${c}-IX`, subjectId: math, syllabus: t, withMarks: i !== 8,
    })),
    { groupId: plant, name: 'Plant 1 · Units 1–4', offset: -52, classId: `${c}-IX`, subjectId: math, syllabus: 'Combined portion: Units 1–4' },
    { groupId: plant, name: 'Plant 2 · Units 5–8', offset: 18, classId: `${c}-IX`, subjectId: math, syllabus: 'Combined portion: Units 5–8' },
    // Class X
    ...['Real numbers', 'Polynomials', 'Pair of linear equations', 'Quadratic equations', 'Arithmetic progressions', 'Triangles'].map((t, i) => ({
      groupId: seed, name: `Seed ${String(i + 1).padStart(2, '0')} · ${t}`, offset: -90 + i * 14, classId: `${c}-X`, subjectId: math, syllabus: t,
    })),
    { groupId: flower, name: 'Flower 1 · Board model (Maths)', offset: -10, classId: `${c}-X`, subjectId: math, syllabus: 'Full syllabus, board pattern' },
    { groupId: flower, name: 'Flower 1 · Board model (Science)', offset: -1, classId: `${c}-X`, subjectId: sci, syllabus: 'Full syllabus, board pattern', maxMarks: 80, withMarks: false },
    { groupId: flower, name: 'Flower 2 · Board model (Maths)', offset: 25, classId: `${c}-X`, subjectId: math, syllabus: 'Full syllabus, board pattern' },
    // Class VII
    ...['Integers', 'Fractions and decimals', 'Data handling', 'Simple equations', 'Lines and angles', 'Triangles'].map((t, i) => ({
      groupId: seed, name: `Seed ${String(i + 1).padStart(2, '0')} · ${t}`, offset: -80 + i * 13, classId: `${c}-VII`, subjectId: math, syllabus: t, maxMarks: 50,
    })),
    { groupId: seed, name: 'Seed 07 · The triangle and its properties', offset: 6, classId: `${c}-VII`, subjectId: math, syllabus: 'The triangle and its properties', maxMarks: 50 },
  ];

  const exams = buildExams(c, year, today, plans);
  const marks = buildMarks(exams, plans, students, today, rand);
  const attendance = buildAttendance(batches, students, today, 75, rand);
  const contacts = buildContacts(students, today, rand);
  const invoices = buildInvoices(center, students, batches, today, rand);
  return { center, groups, classes, teachers, subjects, batches, students, exams, marks, attendance, contacts, invoices };
}

function apexScience(today: string, year: string, prevYear: string, rand: () => number) {
  const c = 'apex';
  const center: Center = {
    id: c,
    name: 'Apex Science Institute',
    code: 'ASI',
    type: 'coaching_institute',
    directorName: 'Dr. Prakash Menon',
    email: 'hello@apexscience.in',
    phone: '+91 94430 11820',
    address: '221, Avinashi Road, Peelamedu',
    city: 'Coimbatore',
    passPercent: 35,
    attentionPercent: 60,
    gradingScale: { aPlus: 90, a: 80, bPlus: 70, b: 60, c: 50 },
    academicYears: [year, prevYear],
    activeYear: year,
    createdAt: addDays(today, -120),
    portalDomain: '',
    attendanceAlertPercent: 75,
    levelLabel: 'Class',
    levelLabelPlural: 'Classes',
    billing: { ...defaultBilling('ASI'), day: 1, dueDays: 7, upiId: 'apexscience@oksbi' },
  };
  const groups: AssessmentGroup[] = [
    { id: `${c}-g-weekly`, centerId: c, name: 'Weekly tests', code: 'WT', description: 'Weekly topic checks', order: 1, status: 'active', targetCount: 20 },
    { id: `${c}-g-monthly`, centerId: c, name: 'Monthly tests', code: 'MT', description: 'Monthly cumulative reviews', order: 2, status: 'active', targetCount: 8 },
    { id: `${c}-g-mid`, centerId: c, name: 'Mid-term', code: 'MID', description: 'Half-yearly comprehensive exam', order: 3, status: 'active', targetCount: 2 },
    { id: `${c}-g-final`, centerId: c, name: 'Final', code: 'FINAL', description: 'Annual board simulation', order: 4, status: 'active', targetCount: 2 },
  ];
  const classes: ClassLevel[] = [
    { id: `${c}-XI`, centerId: c, name: 'Class XI', description: 'NEET / JEE foundation', order: 1 },
    { id: `${c}-XII`, centerId: c, name: 'Class XII', description: 'Board + entrance preparation', order: 2 },
  ];
  const subjects: Subject[] = [
    { id: `${c}-phy`, centerId: c, name: 'Physics', code: 'PHY', description: 'Mechanics, electricity and optics' },
    { id: `${c}-chem`, centerId: c, name: 'Chemistry', code: 'CHEM', description: 'Physical, organic and inorganic' },
    { id: `${c}-bio`, centerId: c, name: 'Biology', code: 'BIO', description: 'Botany and zoology' },
  ];
  const teachers: Teacher[] = [
    { id: `${c}-t1`, centerId: c, name: 'Mr. Arvind Kumar', designation: 'Physics Faculty', email: 'arvind@apexscience.in', phone: '+91 94430 22110', subjectIds: [`${c}-phy`] },
    { id: `${c}-t2`, centerId: c, name: 'Mrs. Shalini Rao', designation: 'Chemistry Faculty', email: 'shalini@apexscience.in', phone: '+91 94430 33221', subjectIds: [`${c}-chem`] },
    { id: `${c}-t3`, centerId: c, name: 'Dr. Fathima Begum', designation: 'Biology Faculty', email: 'fathima@apexscience.in', phone: '+91 94430 44332', subjectIds: [`${c}-bio`] },
  ];
  const pcb = [`${c}-phy`, `${c}-chem`, `${c}-bio`];
  const batches: Batch[] = [
    { id: `${c}-xi-m`, centerId: c, classId: `${c}-XI`, name: 'Morning', days: 'Mon – Sat', startTime: '06:00', endTime: '08:00', teacherId: `${c}-t1`, room: 'Lab Hall', capacity: 35, subjectIds: pcb, fee: 4500 },
    { id: `${c}-xi-e`, centerId: c, classId: `${c}-XI`, name: 'Evening', days: 'Mon – Sat', startTime: '17:30', endTime: '19:30', teacherId: `${c}-t2`, room: 'Room 2', capacity: 35, subjectIds: pcb, fee: 4500 },
    { id: `${c}-xii-m`, centerId: c, classId: `${c}-XII`, name: 'Morning', days: 'Mon – Sat', startTime: '06:00', endTime: '08:30', teacherId: `${c}-t3`, room: 'Room 1', capacity: 35, subjectIds: pcb, fee: 5000 },
  ].map(completeBatch);
  const students = buildStudents(
    c,
    [
      { batchId: `${c}-xi-m`, classId: `${c}-XI`, count: 11 },
      { batchId: `${c}-xi-e`, classId: `${c}-XI`, count: 9 },
      { batchId: `${c}-xii-m`, classId: `${c}-XII`, count: 12 },
    ],
    2001,
    rand,
    [],
    addDays(today, -115),
  );
  const subs = [`${c}-phy`, `${c}-chem`, `${c}-bio`];
  const subNames = ['Physics', 'Chemistry', 'Biology'];
  const plans: ExamPlan[] = [];
  for (const cls of [`${c}-XI`, `${c}-XII`]) {
    for (let i = 0; i < 8; i++) {
      plans.push({
        groupId: `${c}-g-weekly`,
        name: `Weekly ${String(i + 1).padStart(2, '0')} · ${subNames[i % 3]}`,
        offset: -86 + i * 12 + (cls.endsWith('XII') ? 1 : 0),
        classId: cls,
        subjectId: subs[i % 3],
        syllabus: `${subNames[i % 3]} topic test`,
        maxMarks: 50,
      });
    }
    plans.push(
      { groupId: `${c}-g-monthly`, name: 'Monthly 1 · PCB', offset: -60, classId: cls, subjectId: subs[0], syllabus: 'June–July portions' },
      { groupId: `${c}-g-monthly`, name: 'Monthly 2 · PCB', offset: -30, classId: cls, subjectId: subs[1], syllabus: 'August portions' },
      { groupId: `${c}-g-mid`, name: 'Mid-term · PCB', offset: -14, classId: cls, subjectId: subs[2], syllabus: 'Term 1 full portion', maxMarks: 200 },
      { groupId: `${c}-g-final`, name: 'Final · Model 1', offset: 150, classId: cls, subjectId: subs[0], syllabus: 'Full syllabus', maxMarks: 200 },
    );
  }
  const exams = buildExams(c, year, today, plans);
  const marks = buildMarks(exams, plans, students, today, rand);
  const attendance = buildAttendance(batches, students, today, 75, rand);
  const contacts = buildContacts(students, today, rand);
  const invoices = buildInvoices(center, students, batches, today, rand);
  return { center, groups, classes, teachers, subjects, batches, students, exams, marks, attendance, contacts, invoices };
}

export function createSampleData(): AppData {
  const today = todayISO();
  const year = academicYearFor(today);
  const start = Number(year.slice(0, 4));
  const prevYear = `${start - 1}–${String(start % 100).padStart(2, '0')}`;
  const rand = rng(20260928);
  const a = sunriseMaths(today, year, prevYear, rand);
  const b = apexScience(today, year, prevYear, rand);
  return {
    version: DATA_VERSION,
    activeCenterId: a.center.id,
    centers: [a.center, b.center],
    groups: [...a.groups, ...b.groups],
    classes: [...a.classes, ...b.classes],
    batches: [...a.batches, ...b.batches],
    subjects: [...a.subjects, ...b.subjects],
    teachers: [...a.teachers, ...b.teachers],
    students: [...a.students, ...b.students],
    exams: [...a.exams, ...b.exams],
    marks: [...a.marks, ...b.marks],
    attendance: [...a.attendance, ...b.attendance],
    contacts: [...a.contacts, ...b.contacts],
    invoices: [...a.invoices, ...b.invoices],
    readNotificationIds: [],
    sample: true,
  };
}

export function createEmptyCenter(name: string, id: string): { center: Center; groups: AssessmentGroup[] } {
  const today = todayISO();
  const year = academicYearFor(today);
  const code = name
    .split(/\s+/)
    .map((w) => w[0])
    .join('')
    .slice(0, 4)
    .toUpperCase();
  return {
    center: {
      id,
      name,
      code: code || 'NEW',
      type: 'tuition_center',
      directorName: '',
      email: '',
      phone: '',
      address: '',
      city: '',
      passPercent: 40,
      attentionPercent: 60,
      gradingScale: { aPlus: 90, a: 80, bPlus: 70, b: 60, c: 50 },
      academicYears: [year],
      activeYear: year,
      createdAt: today,
      portalDomain: '',
      attendanceAlertPercent: 75,
      levelLabel: 'Class',
      levelLabelPlural: 'Classes',
      billing: defaultBilling(code || 'NEW'),
    },
    groups: [
      { id: `${id}-g-unit`, centerId: id, name: 'Unit tests', code: 'UT', description: 'Chapter-wise tests', order: 1, status: 'active', targetCount: 12 },
      { id: `${id}-g-mid`, centerId: id, name: 'Mid-term', code: 'MID', description: 'Half-yearly exam', order: 2, status: 'active', targetCount: 2 },
      { id: `${id}-g-final`, centerId: id, name: 'Final', code: 'FINAL', description: 'Annual exam', order: 3, status: 'active', targetCount: 2 },
    ],
  };
}
