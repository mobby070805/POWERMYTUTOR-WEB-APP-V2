import type { NextRequest } from 'next/server';
import { randomInt } from 'node:crypto';
import { json } from '@/lib/server/auth';
import { db, type Query } from '@/lib/server/db';
import { requireOwner, upsertRecord } from '@/lib/server/appOwner';
import { DOMAIN, type PageRow, cleanSettings, slugProblem } from '@/lib/server/results';
import { PASSWORD, normPassword } from '@/lib/results';
import { academicYearFor } from '@/lib/format';

export const dynamic = 'force-dynamic';

/**
 * The phone app's "Results for parents": the same results link and exam passwords as the website's
 * Results page (table result_pages, exams' parentCodes).
 *   GET  ?centerId                       → { page, link, year, classes, tests: [{ key, name, classId, batchId, date, code, ready, examIds }] }
 *                                          (every test × batch without a password gets one, as on the website)
 *   POST { action: 'page', centerId, slug, domain?, active, settings }
 *   POST { action: 'code', examIds, batchId, code? }   → set a password (or make a new one when none is given)
 */
interface Exam { id: string; centerId: string; classId: string; groupId?: string; name: string; date: string; academicYear?: string; batchIds: string[]; parentCodes?: Record<string, string> }
interface Center { id: string; activeYear?: string; name: string }
const OWN = /(^|\.)powermytutor\.com$|\.up\.railway\.app$|^localhost$/;
const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
const pageOut = (r: PageRow) => ({ slug: r.slug, domain: r.domain, active: r.active, settings: cleanSettings(parse(r.settings)), views: Number(r.views) });

async function load(q: Query, ws: string, kind: string) {
  const { rows } = await q<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = $2`, [ws, kind]);
  return rows.map((r) => parse<Record<string, unknown>>(r.data));
}
function newCode(taken: Set<string>) {
  for (;;) {
    const code = String(randomInt(100000, 1000000));
    if (!taken.has(code)) {
      taken.add(code);
      return code;
    }
  }
}

export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { tx, query } = await db();
  const centers = (await load(query, ws, 'centers')) as unknown as Center[];
  const centerId = req.nextUrl.searchParams.get('centerId') || centers[0]?.id || '';
  const center = centers.find((c) => c.id === centerId);
  if (!center) return json({ error: 'Branch not found.' }, 404);
  const out = await tx(async (q) => {
    const exams = ((await load(q, ws, 'exams')) as unknown as Exam[]).filter((e) => e.centerId === centerId);
    const batches = (await load(q, ws, 'batches')) as { id: string; classId: string; centerId: string }[];
    const students = (await load(q, ws, 'students')) as { id: string; batchId: string; status: string }[];
    const marks = (await load(q, ws, 'marks')) as { examId: string; studentId: string }[];
    const year = center.activeYear || academicYearFor(new Date().toISOString().slice(0, 10));
    const yearExams = exams.filter((e) => (e.academicYear || academicYearFor(e.date)) === year);
    const batchesOf = (e: Exam) => (e.batchIds?.length ? e.batchIds : batches.filter((b) => b.classId === e.classId).map((b) => b.id));
    // Every test × batch gets a password (shared by the test's subject exams), as the website does.
    const taken = new Set(exams.flatMap((e) => Object.values(e.parentCodes ?? {}).map(normPassword)));
    const tests = new Map<string, Exam[]>();
    for (const e of yearExams) tests.set(`${e.classId}|${e.groupId ?? ''}|${e.name}`, [...(tests.get(`${e.classId}|${e.groupId ?? ''}|${e.name}`) ?? []), e]);
    const changed = new Set<Exam>();
    for (const list of tests.values()) {
      for (const b of new Set(list.flatMap(batchesOf))) {
        const mine = list.filter((e) => batchesOf(e).includes(b));
        if (mine.every((e) => e.parentCodes?.[b])) continue;
        const code = mine.find((e) => e.parentCodes?.[b])?.parentCodes?.[b] ?? newCode(taken);
        for (const e of mine) if (!e.parentCodes?.[b]) { e.parentCodes = { ...e.parentCodes, [b]: code }; changed.add(e); }
      }
    }
    for (const e of changed) await upsertRecord(q, ws, 'exams', e.id, e.centerId, e);
    const marked = new Set(marks.map((m) => `${m.examId}:${m.studentId}`));
    const rows = new Map<string, { key: string; name: string; classId: string; batchId: string; date: string; code: string; ready: boolean; examIds: string[] }>();
    for (const e of yearExams) {
      for (const b of batchesOf(e)) {
        const key = `${e.classId}|${e.groupId ?? ''}|${e.name}|${b}`;
        const r = rows.get(key) ?? { key, name: e.name, classId: e.classId, batchId: b, date: e.date, code: '', ready: true, examIds: [] };
        r.examIds.push(e.id);
        r.code ||= e.parentCodes?.[b] ?? '';
        if (e.date > r.date) r.date = e.date;
        const roster = students.filter((s) => s.batchId === b && s.status === 'active');
        r.ready &&= roster.length > 0 && roster.every((s) => marked.has(`${e.id}:${s.id}`));
        rows.set(key, r);
      }
    }
    return { year, tests: [...rows.values()].sort((a, b) => b.date.localeCompare(a.date) || a.name.localeCompare(b.name)), classIds: [...new Set(yearExams.map((e) => e.classId))] };
  });
  const { rows } = await query<PageRow>(`select workspace_id, center_id, slug, domain, active, settings, views from result_pages where workspace_id = $1 and center_id = $2`, [ws, centerId]);
  const page = rows[0] ? pageOut(rows[0]) : null;
  // The address the app reached us on (behind a proxy: the forwarded one), like the website's own origin.
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? req.nextUrl.host;
  const proto = req.headers.get('x-forwarded-proto') ?? req.nextUrl.protocol.replace(':', '');
  const link = page ? (page.domain ? `https://${page.domain}` : `${proto}://${host}/c/${page.slug}`) : '';
  return json({ centerId, centerName: center.name, page, link, ...out });
}

export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const { tx, query } = await db();

  if (b?.action === 'page') {
    const centerId = String(b.centerId ?? '').slice(0, 160);
    const slug = String(b.slug ?? '').trim().toLowerCase();
    const domain = String(b.domain ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    const centers = (await load(query, ws, 'centers')) as unknown as Center[];
    if (!centers.some((c) => c.id === centerId)) return json({ error: 'Branch not found.' }, 404);
    const problem = slugProblem(slug);
    if (problem) return json({ error: problem, field: 'slug' }, 400);
    if (domain && (!DOMAIN.test(domain) || OWN.test(domain))) return json({ error: 'Enter a domain like results.yourcenter.in', field: 'domain' }, 400);
    try {
      const { rows } = await query<PageRow>(
        `insert into result_pages (workspace_id, center_id, slug, domain, active, settings) values ($1, $2, $3, $4, $5, $6::jsonb)
         on conflict (workspace_id, center_id) do update set slug = excluded.slug, domain = excluded.domain, active = excluded.active, settings = excluded.settings, updated_at = now()
         returning workspace_id, center_id, slug, domain, active, settings, views`,
        [ws, centerId, slug, domain || null, b.active !== false, JSON.stringify(cleanSettings(b.settings))],
      );
      return json({ ok: true, page: pageOut(rows[0]) });
    } catch (e) {
      const msg = String((e as Error).message);
      if (msg.includes('domain')) return json({ error: 'That domain is already used by another center.', field: 'domain' }, 409);
      if (msg.includes('slug') || msg.includes('unique')) return json({ error: 'That name is taken. Try another.', field: 'slug' }, 409);
      throw e;
    }
  }

  if (b?.action === 'code') {
    const examIds = Array.isArray(b.examIds) ? (b.examIds as unknown[]).map(String).slice(0, 50) : [];
    const batchId = String(b.batchId ?? '');
    const wanted = String(b.code ?? '').trim();
    if (!examIds.length || !batchId) return json({ error: 'Something is missing. Please try again.' }, 400);
    if (wanted && !PASSWORD.test(wanted)) return json({ error: 'Use 4–20 letters or numbers (no spaces).' }, 400);
    const out = await tx(async (q) => {
      const exams = (await load(q, ws, 'exams')) as unknown as Exam[];
      const mine = exams.filter((e) => examIds.includes(e.id));
      if (mine.length !== examIds.length) return { error: 'Exam not found. Pull down to refresh.', status: 404 };
      const used = new Set(exams.flatMap((e) => Object.entries(e.parentCodes ?? {}).filter(([bid]) => !(examIds.includes(e.id) && bid === batchId)).map(([, c]) => normPassword(c))));
      if (wanted && used.has(normPassword(wanted))) return { error: 'Another exam or batch already uses this password.', status: 409 };
      const code = wanted || newCode(used);
      for (const e of mine) await upsertRecord(q, ws, 'exams', e.id, e.centerId, { ...e, parentCodes: { ...e.parentCodes, [batchId]: code } });
      return { code };
    });
    if ('error' in out) return json({ error: out.error }, out.status);
    return json({ ok: true, code: out.code });
  }

  return json({ error: 'Unknown action.' }, 400);
}
