import type { NextRequest } from 'next/server';
import { hashPassword, json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { todayIso } from '@/lib/server/appOwner';
import { ACTIVITIES, type ActivityKey } from '@/lib/server/appActivities';

export const dynamic = 'force-dynamic';

/**
 * LOCAL DEMO DATA: three non-tuition academies built from scratch (football, karate, dance), each with
 * its own age groups / batches, coaches, students, 3 weeks of attendance, fees, levels, badges, events
 * and app logins. Same guards as the other dev seed: never in production, never with a real database,
 * only from this PC. Safe to run again (an academy that already exists is left as it is).
 */

type Cfg = {
  key: ActivityKey; name: string; owner: string; code: string; prefix: string; city: string; phone: string;
  levelLabel: string; levelPlural: string; subject: string; fee: number;
  staff: { name: string; designation: string; phone: string }[];
  classes: string[];
  batches: { cls: number; name: string; weekdays: number[]; start: string; end: string; coach: number; room: string }[];
  upcoming: { kind: string; title: string; inDays: number; place: string; batch: number };
  past: { kind: string; title: string; daysAgo: number; place: string; batch: number };
  /** false = leave it NOT set up, so its Admin sees "What does your academy teach?" on first sign-in. */
  setUp?: boolean;
};

const ACADEMIES: Cfg[] = [
  {
    key: 'football', name: 'Goal Football Academy', owner: 'football@demo.test', code: 'FOOT1', prefix: 'fb', city: 'Coimbatore', phone: '+91 90030 11001',
    levelLabel: 'Age group', levelPlural: 'Age groups', subject: 'Football', fee: 1500,
    staff: [{ name: 'Coach Ravi Shankar', designation: 'Head coach', phone: '+91 90030 22001' }, { name: 'Coach Imran Khan', designation: 'Assistant coach', phone: '+91 90030 22002' }],
    classes: ['Under-10', 'Under-14', 'Under-17'],
    batches: [
      { cls: 0, name: 'Evening squad', weekdays: [1, 3, 5], start: '16:30', end: '18:00', coach: 0, room: 'Ground A' },
      { cls: 1, name: 'Evening squad', weekdays: [2, 4, 6], start: '17:00', end: '18:30', coach: 0, room: 'Ground A' },
      { cls: 2, name: 'Morning squad', weekdays: [1, 2, 3, 4, 5, 6], start: '06:00', end: '07:30', coach: 1, room: 'Ground B' },
    ],
    upcoming: { kind: 'tournament', title: 'Inter-academy Under-14 Cup', inDays: 6, place: 'Nehru Stadium', batch: 1 },
    past: { kind: 'competition', title: 'Penalty shoot-out challenge', daysAgo: 10, place: 'Our ground', batch: 0 },
  },
  {
    key: 'karate', name: 'Dragon Karate Academy', owner: 'karate@demo.test', code: 'KARATE1', prefix: 'kr', city: 'Chennai', phone: '+91 90030 11002',
    levelLabel: 'Group', levelPlural: 'Groups', subject: 'Karate', fee: 1200,
    staff: [{ name: 'Sensei Prakash Iyer', designation: 'Chief instructor (3rd Dan)', phone: '+91 90030 22003' }, { name: 'Sensei Divya Menon', designation: 'Instructor (1st Dan)', phone: '+91 90030 22004' }],
    classes: ['Kids (5–8)', 'Juniors (9–14)', 'Adults'],
    batches: [
      { cls: 0, name: 'Weekday', weekdays: [1, 3, 5], start: '17:00', end: '18:00', coach: 0, room: 'Dojo 1' },
      { cls: 1, name: 'Weekday', weekdays: [2, 4, 5], start: '18:00', end: '19:15', coach: 0, room: 'Dojo 1' },
      { cls: 2, name: 'Weekend', weekdays: [0, 6], start: '07:00', end: '08:30', coach: 1, room: 'Dojo 2' },
    ],
    upcoming: { kind: 'grading', title: 'Yellow & Orange belt grading', inDays: 8, place: 'Dojo 1', batch: 0 },
    past: { kind: 'tournament', title: 'District kata tournament', daysAgo: 12, place: 'Indoor stadium', batch: 1 },
  },
  {
    key: 'dance', name: 'Natyalaya Dance School', owner: 'dance@demo.test', code: 'DANCE1', prefix: 'dn', city: 'Madurai', phone: '+91 90030 11003',
    levelLabel: 'Style', levelPlural: 'Styles', subject: 'Dance', fee: 1800,
    staff: [{ name: 'Guru Lakshmi Narayanan', designation: 'Bharatanatyam teacher', phone: '+91 90030 22005' }, { name: 'Aditya Rao', designation: 'Western dance teacher', phone: '+91 90030 22006' }],
    classes: ['Bharatanatyam', 'Western / hip-hop'],
    batches: [
      { cls: 0, name: 'Beginners', weekdays: [2, 5], start: '17:30', end: '18:30', coach: 0, room: 'Hall 1' },
      { cls: 0, name: 'Intermediate', weekdays: [1, 4, 6], start: '18:30', end: '20:00', coach: 0, room: 'Hall 1' },
      { cls: 1, name: 'Hip-hop crew', weekdays: [1, 3, 5], start: '18:00', end: '19:00', coach: 1, room: 'Hall 2' },
    ],
    upcoming: { kind: 'recital', title: 'Annual Margazhi recital', inDays: 12, place: 'Town hall', batch: 0 },
    past: { kind: 'competition', title: 'Inter-school dance competition', daysAgo: 9, place: 'City auditorium', batch: 2 },
  },
  {
    key: 'other', name: 'New Sports Club', owner: 'newclub@demo.test', code: 'NEW1', prefix: 'nw', city: 'Trichy', phone: '+91 90030 11004',
    levelLabel: 'Group', levelPlural: 'Groups', subject: 'Sports', fee: 1000, setUp: false,
    staff: [{ name: 'Coach Senthil Kumar', designation: 'Coach', phone: '+91 90030 22007' }, { name: 'Coach Asha Devi', designation: 'Coach', phone: '+91 90030 22008' }],
    classes: ['Juniors', 'Seniors'],
    batches: [
      { cls: 0, name: 'Morning batch', weekdays: [1, 3, 5], start: '06:30', end: '07:30', coach: 0, room: 'Ground' },
      { cls: 0, name: 'Evening batch', weekdays: [2, 4, 6], start: '17:00', end: '18:00', coach: 1, room: 'Pool' },
      { cls: 1, name: 'Weekend batch', weekdays: [0, 6], start: '07:00', end: '08:30', coach: 0, room: 'Ground' },
    ],
    upcoming: { kind: 'other', title: '', inDays: 0, place: '', batch: -1 },
    past: { kind: 'other', title: '', daysAgo: 0, place: '', batch: -1 },
  },
];

const FIRST = ['Aarav', 'Diya', 'Vihaan', 'Ananya', 'Arjun', 'Ishita', 'Kabir', 'Meera', 'Rohan', 'Sara', 'Aditya', 'Kavya', 'Nikhil', 'Pooja', 'Rahul', 'Sneha', 'Tanvi', 'Varun', 'Yash', 'Zara', 'Harini', 'Siddharth', 'Lavanya', 'Manav'];
const LAST = ['Kumar', 'Sharma', 'Iyer', 'Nair', 'Reddy', 'Pillai', 'Menon', 'Rao', 'Das', 'Patel', 'Krishnan', 'Joseph'];
const PARENT = ['Ramesh', 'Suresh', 'Lakshmi', 'Priya', 'Venkat', 'Anitha', 'Mohan', 'Geetha', 'Karthik', 'Revathi', 'Senthil', 'Uma'];
const DAY = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const addDays = (iso: string, n: number) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const wd = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === 'production' || process.env.DATABASE_URL || process.env.APP_DEV_SEED !== 'true') return json({ error: 'Not found.' }, 404);
  const host = (req.headers.get('host') ?? '').split(':')[0];
  if (!['localhost', '127.0.0.1'].includes(host)) return json({ error: 'Run this from the PC itself.' }, 403);

  const { query, tx } = await db();
  // A real website center as the template, so every field the website expects is there.
  const { rows: tpl } = await query<{ data: unknown }>(`select data from records where kind = 'centers' limit 1`);
  const centerTemplate = tpl[0] ? ((typeof tpl[0].data === 'string' ? JSON.parse(tpl[0].data) : tpl[0].data) as Record<string, unknown>) : {};
  const today = todayIso();
  const month = today.slice(0, 7);
  const prevMonth = addDays(`${month}-01`, -1).slice(0, 7);
  const out: Record<string, unknown>[] = [];
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

  for (const a of ACADEMIES) {
    const { rows: exists } = await query<{ workspace_id: string }>(`select workspace_id from users where email = $1`, [a.owner]);
    let ws = exists[0]?.workspace_id;
    if (!ws) {
      ws = newId('ws');
      const wsId = ws;
      await tx(async (q) => {
        const rec = (kind: string, id: string, centerId: string | null, data: unknown) =>
          q(`insert into records (workspace_id, kind, id, center_id, data, updated_at) values ($1, $2, $3, $4, $5::jsonb, now()) on conflict do nothing`, [wsId, kind, id, centerId, JSON.stringify(data)]);
        await q(
          `insert into workspaces (id, name, created_at, last_active_at, plan, billing_interval, sub_status, current_period_end) values ($1, $2, now() - interval '90 days', now(), 'growth', 'month', 'active', now() + interval '30 days')`,
          [wsId, a.name],
        );
        await q(`insert into users (id, workspace_id, email, name, password_hash, role, email_verified_at) values ($1, $2, $3, $4, $5, 'owner', now())`, [newId('usr'), wsId, a.owner, `${a.name} Owner`, await hashPassword('Demo@12345')]);
        const cid = `${a.prefix}-main`;
        await rec('centers', cid, cid, { ...centerTemplate, id: cid, name: a.name, code: a.code, directorName: `${a.name} Owner`, email: a.owner, phone: a.phone, address: `12, Main Road`, city: a.city, levelLabel: a.levelLabel, levelLabelPlural: a.levelPlural, createdAt: addDays(today, -90), portalDomain: '' });
        const subj = `${a.prefix}-subj`;
        await rec('subjects', subj, cid, { id: subj, centerId: cid, name: a.subject, code: a.subject.slice(0, 3).toUpperCase(), description: '' });
        for (const [i, c] of a.classes.entries()) await rec('classes', `${a.prefix}-cls${i}`, cid, { id: `${a.prefix}-cls${i}`, centerId: cid, name: c, description: '', order: i + 1 });
        for (const [i, t] of a.staff.entries()) await rec('teachers', `${a.prefix}-t${i}`, cid, { id: `${a.prefix}-t${i}`, centerId: cid, name: t.name, designation: t.designation, email: '', phone: t.phone, subjectIds: [subj] });
        let n = 1001;
        for (const [bi, b] of a.batches.entries()) {
          const bid = `${a.prefix}-b${bi}`;
          await rec('batches', bid, cid, {
            id: bid, centerId: cid, classId: `${a.prefix}-cls${b.cls}`, name: b.name, weekdays: b.weekdays, days: b.weekdays.map((d) => DAY[d]).join(', '),
            startTime: b.start, endTime: b.end, teacherId: `${a.prefix}-t${b.coach}`, subjectIds: [subj], mode: 'offline', room: b.room, capacity: 20, fee: a.fee, startDate: addDays(today, -90), notes: '',
          });
          const kids: string[] = [];
          for (let k = 0; k < 8; k++, n++) {
            const sid = `${a.prefix}-s${n}`;
            const first = FIRST[(n * 7 + bi) % FIRST.length];
            const last = LAST[(n * 5 + k) % LAST.length];
            const p = PARENT[(n * 3) % PARENT.length];
            kids.push(sid);
            await rec('students', sid, cid, {
              id: sid, centerId: cid, code: `${a.prefix.toUpperCase()}-${n}`, name: `${first} ${last}`, classId: `${a.prefix}-cls${b.cls}`, batchId: bid, rollNumber: String(k + 1).padStart(2, '0'),
              parentName: `${p} ${last}`, parentPhone: `+91 9${String(8000000000 + n * 7919).slice(-9)}`, parentEmail: '', status: 'active', joinedOn: addDays(today, -60), notes: '', whatsappOptIn: true,
            });
            // Fees: last month paid; this month paid by some, due for the rest.
            const paidNow = rnd() < 0.5;
            await rec('invoices', `${a.prefix}-inv-${prevMonth}-${n}`, cid, {
              id: `${a.prefix}-inv-${prevMonth}-${n}`, centerId: cid, studentId: sid, number: `${a.prefix.toUpperCase()}-${prevMonth.slice(2).replace('-', '')}-${n}`, month: prevMonth,
              issuedOn: `${prevMonth}-01`, dueOn: `${prevMonth}-10`, items: [{ label: `Monthly fee · ${a.classes[b.cls]} ${b.name}`, amount: a.fee }], total: a.fee, status: 'paid', paidOn: `${prevMonth}-0${2 + (n % 7)}`, method: n % 2 ? 'upi' : 'cash',
            });
            await rec('invoices', `${a.prefix}-inv-${month}-${n}`, cid, {
              id: `${a.prefix}-inv-${month}-${n}`, centerId: cid, studentId: sid, number: `${a.prefix.toUpperCase()}-${month.slice(2).replace('-', '')}-${n}`, month,
              issuedOn: `${month}-01`, dueOn: `${month}-10`, items: [{ label: `Monthly fee · ${a.classes[b.cls]} ${b.name}`, amount: a.fee }], total: a.fee,
              ...(paidNow ? { status: 'paid', paidOn: `${month}-0${2 + (n % 7)}`, method: 'upi' } : { status: 'due' }),
            });
            // Level progress (some kids further along; finished levels earn badges).
            if (a.setUp === false) continue;
            const levels = ACTIVITIES[a.key].levels();
            const lvl = Math.min(Math.floor(rnd() * 3), levels.length - 1);
            const done = levels[lvl].skills.filter(() => rnd() < 0.55).map((x) => x.id);
            await q(`insert into app_progress (workspace_id, student_id, activity, level_index, skills_done) values ($1, $2, $3, $4, $5::jsonb) on conflict do nothing`, [wsId, sid, a.key, lvl, JSON.stringify(done)]);
            for (let L = 0; L < lvl; L++) {
              await q(`insert into app_awards (id, workspace_id, student_id, kind, title, detail, activity, given_by, created_at) values ($1, $2, $3, 'level', $4, $5, $6, $7, now() - make_interval(days => $8))`, [
                newId('awd'), wsId, sid, levels[L].name, `${ACTIVITIES[a.key].label} · completed`, a.key, a.staff[b.coach].name, 40 - L * 15,
              ]);
            }
          }
          // 3 weeks of attendance (today is left for the teacher to mark).
          for (let d = 21; d >= 1; d--) {
            const date = addDays(today, -d);
            if (!b.weekdays.includes(wd(date))) continue;
            const absent = kids.filter(() => rnd() < 0.12);
            await rec('attendance', `${a.prefix}-att-${bi}-${date}`, cid, { id: `${a.prefix}-att-${bi}-${date}`, centerId: cid, batchId: bid, date, absentIds: absent });
          }
          // Events: one coming up, one already held (with results and certificates).
          if (bi === a.upcoming.batch) {
            await q(`insert into app_events (id, workspace_id, kind, title, event_date, place, student_ids) values ($1, $2, $3, $4, $5, $6, $7::jsonb)`, [
              newId('evt'), wsId, a.upcoming.kind, a.upcoming.title, addDays(today, a.upcoming.inDays), a.upcoming.place, JSON.stringify(kids),
            ]);
          }
          if (bi === a.past.batch) {
            const eid = newId('evt');
            const res = ['Winner', 'Runner-up', 'Third place', 'Participated', 'Participated', 'Participated', 'Participated', 'Absent'];
            const results = Object.fromEntries(kids.map((k, i) => [k, res[i]]));
            const date = addDays(today, -a.past.daysAgo);
            await q(`insert into app_events (id, workspace_id, kind, title, event_date, place, student_ids, results, results_at) values ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, now())`, [
              eid, wsId, a.past.kind, a.past.title, date, a.past.place, JSON.stringify(kids), JSON.stringify(results),
            ]);
            for (const [k, r] of Object.entries(results)) {
              if (r === 'Absent') continue;
              await q(`insert into app_awards (id, workspace_id, student_id, kind, title, detail, event_id, given_by) values ($1, $2, $3, 'event', $4, $5, $6, $7)`, [
                newId('awd'), wsId, k, `${r} · ${a.past.title}`, `Event on ${date}`, eid, `${a.name}`,
              ]);
            }
          }
        }
        if (a.setUp !== false) await q(`insert into app_academy (workspace_id, activities) values ($1, $2::jsonb) on conflict do nothing`, [wsId, JSON.stringify([a.key])]);
        await q(`insert into app_institute_codes (workspace_id, code) values ($1, $2) on conflict do nothing`, [wsId, a.code]);
        // Logins: the first coach (whose class is today) and the first child in that class.
        await q(`insert into app_accounts (id, workspace_id, role, login, display_name, password_hash, links) values ($1, $2, 'teacher', '9000000001', $3, $4, $5) on conflict do nothing`, [
          newId('acc'), wsId, a.staff[0].name, await hashPassword('Teach@123'), JSON.stringify({ teacherId: `${a.prefix}-t0` }),
        ]);
        await q(`insert into app_accounts (id, workspace_id, role, login, display_name, password_hash, links) values ($1, $2, 'family', $3, $4, $5, $6) on conflict do nothing`, [
          newId('acc'), wsId, `${a.prefix.toUpperCase()}-1001`, `${FIRST[(1001 * 7) % FIRST.length]} ${LAST[(1001 * 5) % LAST.length]}`, await hashPassword('Family@123'), JSON.stringify({ studentIds: [`${a.prefix}-s1001`] }),
        ]);
      });
    }
    out.push({ academy: a.name, activity: a.key, admin: { email: a.owner, password: 'Demo@12345' }, code: a.code, teacher: { mobile: '9000000001', password: 'Teach@123', name: a.staff[0].name }, parent: { studentId: `${a.prefix.toUpperCase()}-1001`, password: 'Family@123' } });
  }
  return json({ academies: out });
}
