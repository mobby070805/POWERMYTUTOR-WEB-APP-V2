import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { daysLabel } from '@/lib/format';
import { pickCenter, requireOwner, upsertRecord } from '@/lib/server/appOwner';
import { isActivity } from '@/lib/server/appActivities';
import { DEFAULT_BANDS, PE, readSchool } from '@/lib/server/appSchool';

export const dynamic = 'force-dynamic';

/** Usual school terms per country (a suggestion: the principal can change the number and names). */
const COUNTRIES: { name: string; terms: string[] }[] = [
  { name: 'India', terms: ['Term 1', 'Term 2', 'Term 3'] },
  { name: 'United Arab Emirates', terms: ['Term 1', 'Term 2', 'Term 3'] },
  { name: 'Saudi Arabia', terms: ['Term 1', 'Term 2', 'Term 3'] },
  { name: 'Qatar', terms: ['Term 1', 'Term 2', 'Term 3'] },
  { name: 'Sri Lanka', terms: ['Term 1', 'Term 2', 'Term 3'] },
  { name: 'Singapore', terms: ['Term 1', 'Term 2', 'Term 3', 'Term 4'] },
  { name: 'Malaysia', terms: ['Term 1', 'Term 2', 'Term 3'] },
  { name: 'United Kingdom', terms: ['Autumn term', 'Spring term', 'Summer term'] },
  { name: 'United States', terms: ['Fall semester', 'Spring semester'] },
  { name: 'Canada', terms: ['Semester 1', 'Semester 2'] },
  { name: 'Australia', terms: ['Term 1', 'Term 2', 'Term 3', 'Term 4'] },
  { name: 'Other', terms: ['Term 1', 'Term 2', 'Term 3'] },
];
const BOARDS = ['CBSE', 'State board', 'ICSE', 'IB', 'Cambridge (IGCSE)', 'Other'];
const CLASSES = ['Pre-KG', 'LKG', 'UKG', ...Array.from({ length: 12 }, (_, i) => `Class ${i + 1}`)];
const SUBJECTS = [
  'English', 'Tamil', 'Hindi', 'Mathematics', 'Science', 'Social Science', 'Environmental Studies', 'Computer Science',
  'Physics', 'Chemistry', 'Biology', 'Accountancy', 'Economics', 'Business Studies', 'General Knowledge', 'Art', 'Music',
];
// United States: grade levels, curriculum and the usual K-12 subjects (India's lists above stay as they are).
const US = {
  boardLabel: 'Curriculum',
  boards: ['Common Core State Standards', 'State standards', 'Advanced Placement (AP)', 'International Baccalaureate (IB)', 'Private / independent', 'Other'],
  classes: ['Pre-K', 'Kindergarten', ...Array.from({ length: 12 }, (_, i) => `Grade ${i + 1}`)],
  subjects: [
    'English Language Arts', 'Math', 'Algebra I', 'Geometry', 'Algebra II', 'Pre-Calculus', 'Science', 'Biology', 'Chemistry', 'Physics',
    'Social Studies', 'U.S. History', 'World History', 'Civics / Government', 'Spanish', 'French', 'Computer Science', 'Art', 'Music', 'Health',
  ],
  gradeBands: { A: 90, B: 80, C: 70, D: 60 },
  // 2 terms = semesters, 3 = trimesters, 4 = quarters.
  termSets: { 2: ['Fall semester', 'Spring semester'], 3: ['Trimester 1', 'Trimester 2', 'Trimester 3'], 4: ['Quarter 1', 'Quarter 2', 'Quarter 3', 'Quarter 4'] },
};
const ALL_CLASSES = [...CLASSES, ...US.classes];

const SPORTS = ['swimming', 'cricket', 'football', 'badminton', 'skating', 'volleyball', 'basketball', 'handball', 'tennis', 'judo'];
const LETTERS = 'ABCDEFGHIJ';

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/** The school's setup (null until saved) and the ready-made lists the setup screen offers. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  return json({ school: await readSchool(auth.user.workspaceId), options: { countries: COUNTRIES, boards: BOARDS, classes: CLASSES, subjects: SUBJECTS, pe: PE, sports: SPORTS, gradeBands: DEFAULT_BANDS, byCountry: { 'United States': US } } });
}

/**
 * Saves the school setup and makes what is missing, as normal website records: each class, each
 * section (a batch named "A", "B"… in that class) and each subject. Never deletes anything: a class or
 * section taken off the list stays (with its students); only new ones are added.
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (v: unknown, n = 60) => String(v ?? '').trim().slice(0, n);
  const list = (v: unknown, n: number) => (Array.isArray(v) ? [...new Set(v.map((x) => str(x)).filter(Boolean))].slice(0, n) : []);

  const country = str(b?.country);
  const board = str(b?.board);
  const terms = list(b?.terms, 4);
  const classes = list(b?.classes, 30);
  const rawSections = (b?.sections && typeof b.sections === 'object' ? b.sections : {}) as Record<string, unknown>;
  const sections: Record<string, number> = {};
  for (const c of classes) sections[c] = Math.max(1, Math.min(10, Math.round(Number(rawSections[c]) || 1)));
  const subjects = [...list(b?.subjects, 40).filter((s) => s.toLowerCase() !== PE.toLowerCase()), PE];
  const sports = list(b?.sports, 20).filter((s) => SPORTS.includes(s) && isActivity(s));
  const gb = (b?.gradeBands && typeof b.gradeBands === 'object' ? b.gradeBands : {}) as Record<string, unknown>;
  const gradeBands = { A: Number(gb.A), B: Number(gb.B), C: Number(gb.C), D: Number(gb.D) };

  if (!country) return json({ error: 'Choose your country.' }, 400);
  if (!board) return json({ error: country === 'United States' ? 'Choose your curriculum.' : 'Choose your board.' }, 400);
  if (terms.length < 2) return json({ error: 'A school year needs 2 to 4 terms.' }, 400);
  if (!classes.length) return json({ error: 'Tick the classes your school has.' }, 400);
  if (subjects.length < 2) return json({ error: 'Tick at least one subject.' }, 400);
  const v = [gradeBands.A, gradeBands.B, gradeBands.C, gradeBands.D];
  if (!v.every((x) => Number.isInteger(x) && x > 0 && x <= 100) || !(v[0] > v[1] && v[1] > v[2] && v[2] > v[3])) {
    return json({ error: 'Grade bands must go down: A above B, B above C, C above D (e.g. 90, 75, 60, 40).' }, 400);
  }

  const { tx } = await db();
  const out = await tx(async (q) => {
    const centerId = await pickCenter(q, ws, b?.centerId);
    if (!centerId) return { error: 'Set up your school first.', status: 400 };
    const read = async <T,>(kind: string) =>
      (await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = $2 and center_id = $3`, [ws, kind, centerId])).rows.map((r) => parse<T>(r.data));
    const haveClasses = await read<{ id: string; name: string; order: number }>('classes');
    const haveBatches = await read<{ id: string; classId: string; name: string }>('batches');
    const haveSubjects = await read<{ id: string; name: string }>('subjects');
    const same = (a: string, c: string) => a.trim().toLowerCase() === c.trim().toLowerCase();
    let made = { classes: 0, sections: 0, subjects: 0 };

    // Classes in the school's order (Pre-KG → Class 12), then each class's sections.
    const ordered = [...classes].sort((x, y) => (ALL_CLASSES.indexOf(x) + 1 || 99) - (ALL_CLASSES.indexOf(y) + 1 || 99));
    const sectionIds: string[] = [];
    for (const [i, name] of ordered.entries()) {
      let cls = haveClasses.find((c) => same(c.name, name));
      if (!cls) {
        cls = { id: newId('cls'), name, order: i + 1 };
        await upsertRecord(q, ws, 'classes', cls.id, centerId, { ...cls, centerId, description: '' });
        made = { ...made, classes: made.classes + 1 };
      }
      // Sections are never removed: keep the count at least as many as already exist (A, B, C…).
      const clsId = cls.id;
      const existing = haveBatches.filter((x) => x.classId === clsId && /^[A-J]$/i.test(x.name.trim())).length;
      sections[name] = Math.max(sections[name], existing);
      for (let k = 0; k < sections[name]; k++) {
        const letter = LETTERS[k];
        const found = haveBatches.find((x) => x.classId === cls.id && same(x.name, letter));
        if (found) {
          sectionIds.push(found.id);
          continue;
        }
        const weekdays = [1, 2, 3, 4, 5];
        const batch = {
          id: newId('bat'), centerId, classId: cls.id, name: letter, weekdays, days: daysLabel(weekdays), startTime: '09:00', endTime: '15:30',
          teacherId: '', subjectIds: [], mode: 'offline', room: '', capacity: 40, fee: 0, startDate: '', notes: '', endDate: '', meetLink: '',
        };
        await upsertRecord(q, ws, 'batches', batch.id, centerId, batch);
        sectionIds.push(batch.id);
        made = { ...made, sections: made.sections + 1 };
      }
    }
    for (const name of subjects) {
      if (haveSubjects.some((x) => same(x.name, name))) continue;
      const id = newId('sub');
      const code = name === PE ? 'PE' : name.replace(/[^A-Za-z]/g, '').slice(0, 4).toUpperCase() || 'SUB';
      await upsertRecord(q, ws, 'subjects', id, centerId, { id, centerId, name, code, description: '' });
      made = { ...made, subjects: made.subjects + 1 };
    }

    await q(
      `insert into app_school (workspace_id, country, board, terms, classes, sections, subjects, sports, grade_bands, updated_at)
       values ($1, $2, $3, $4::jsonb, $5::jsonb, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, now())
       on conflict (workspace_id) do update set country = excluded.country, board = excluded.board, terms = excluded.terms, classes = excluded.classes,
         sections = excluded.sections, subjects = excluded.subjects, sports = excluded.sports, grade_bands = excluded.grade_bands, updated_at = now()`,
      [ws, country, board, JSON.stringify(terms), JSON.stringify(ordered), JSON.stringify(sections), JSON.stringify(subjects), JSON.stringify(sports), JSON.stringify(gradeBands)],
    );
    // What the school teaches: School first (so untagged sections count as school), then its sports.
    await q(
      `insert into app_academy (workspace_id, activities, other_label, updated_at) values ($1, $2::jsonb, '', now())
       on conflict (workspace_id) do update set activities = excluded.activities, other_label = '', updated_at = now()`,
      [ws, JSON.stringify(['school', ...sports])],
    );
    for (const id of sectionIds) {
      await q(
        `insert into app_batch_activity (workspace_id, batch_id, activity) values ($1, $2, 'school') on conflict (workspace_id, batch_id) do update set activity = 'school'`,
        [ws, id],
      );
    }
    return { made };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json({ ok: true, made: out.made });
}
