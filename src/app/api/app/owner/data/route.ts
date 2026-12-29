import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { instituteName } from '@/lib/server/appAuth';
import { ensureInstituteCode, requireOwner, todayIso } from '@/lib/server/appOwner';
import { KINDS } from '@/lib/sync';
import { feePayments, feeReminders, feeTerms } from '@/lib/server/appFees';
import { examMeta, readSchool } from '@/lib/server/appSchool';
import { getBranding } from '@/lib/server/appBranding';
import { ACTIVITIES, batchActivities, getAcademy, levelSets, progressOf } from '@/lib/server/appActivities';
import { applyTax } from '@/lib/server/appTax';
import { paymentForFamily, paymentSettings } from '@/lib/server/appPayment';

export const dynamic = 'force-dynamic';

/** Everything the owner's institute holds (same collections as the website), plus app logins and the institute code. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  await applyTax(ws, todayIso(ws)).catch(() => 0);
  const { query } = await db();
  const [{ rows: records }, { rows: accounts }] = await Promise.all([
    query<{ kind: string; data: unknown }>(`select kind, data from records where workspace_id = $1`, [ws]),
    query<{ id: string; role: string; login: string; display_name: string; links: unknown; active: boolean; last_login_at: string | null }>(
      `select id, role, login, display_name, links, active, last_login_at from app_accounts where workspace_id = $1 order by created_at`,
      [ws],
    ),
  ]);
  query(`update workspaces set last_active_at = now() where id = $1`, [ws]).catch(() => undefined);
  const collections: Record<string, unknown[]> = {};
  for (const k of KINDS) collections[k] = [];
  for (const r of records) if (collections[r.kind]) collections[r.kind].push(typeof r.data === 'string' ? JSON.parse(r.data) : r.data);
  const name = await instituteName(ws);
  // What each batch teaches (tuition / football / karate…), the level lists, and every student's level + badges.
  const academy = await getAcademy(ws);
  const activityOf = await batchActivities(ws, (collections.batches as { id: string }[]).map((b) => b.id), academy);
  const levels = await levelSets(ws, academy.activities);
  const progress = await progressOf(ws, (collections.students as { id: string }[]).map((s) => s.id));
  const { rows: awards } = await query<{ id: string; student_id: string; kind: string; title: string; created_at: string }>(
    `select id, student_id, kind, title, created_at from app_awards where workspace_id = $1 order by created_at desc limit 2000`,
    [ws],
  );
  // Schools: which teacher teaches which subject in which section.
  const { rows: st } = await query<{ batch_id: string; subject_id: string; teacher_id: string }>(
    `select batch_id, subject_id, teacher_id from app_subject_teachers where workspace_id = $1`,
    [ws],
  );
  // Schools: term of each fee bill, part payments (receipts) and last reminders; school terms for the Fees tab.
  const school = await readSchool(ws);
  const fees = {
    terms: school?.terms ?? [],
    termOf: Object.fromEntries((await feeTerms(query, ws)).entries()),
    payments: await feePayments(query, ws),
    reminded: await feeReminders(query, ws),
  };
  return json({
    branding: await getBranding(query, ws),
    payment: paymentForFamily(await paymentSettings(query, ws)),
    fees,
    school: school ? { terms: school.terms, board: school.board, gradeBands: school.gradeBands } : null,
    // Schools: which term an exam belongs to and whether it's a term exam or a class test.
    examMeta: school ? Object.fromEntries([...(await examMeta(query, ws)).entries()].map(([id, m]) => [id, { term: m.term, kind: m.kind }])) : {},
    subjectTeachers: st.map((r) => ({ batchId: r.batch_id, subjectId: r.subject_id, teacherId: r.teacher_id })),
    institute: { id: ws, name, code: await ensureInstituteCode(ws, name) },
    owner: { name: auth.user.name, email: auth.user.login },
    today: todayIso(ws),
    collections,
    academy: { ...academy, labels: Object.fromEntries(academy.activities.map((a) => [a, a === 'other' && academy.other ? academy.other : ACTIVITIES[a].label])) },
    activityOf,
    levels,
    progress,
    awards: awards.map((a) => ({ id: a.id, studentId: a.student_id, kind: a.kind, title: a.title, at: new Date(a.created_at).toISOString() })),
    logins: accounts.map((a) => ({
      id: a.id,
      role: a.role,
      login: a.login,
      name: a.display_name,
      links: typeof a.links === 'string' ? JSON.parse(a.links) : a.links,
      active: a.active,
      lastLoginAt: a.last_login_at ? new Date(a.last_login_at).toISOString() : null,
    })),
  });
}
