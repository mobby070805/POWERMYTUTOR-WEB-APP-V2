/**
 * The parents' results page, server side: finds a center's page by its short name or its own
 * domain, loads that center's classes, exams and marks from the workspace, and builds the view.
 * Nothing else from the account (fees, phone numbers, notes…) is ever sent to the page.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { indexMarks } from '@/lib/analytics';
import { todayISO } from '@/lib/format';
import { type CenterData, DEFAULT_SETTINGS, type ExplorerView, type PageSettings, PASSWORD, type Selection, accessFor, examBatches, explore, normPassword, shortName } from '@/lib/results';
import type { AssessmentGroup, Batch, Center, ClassLevel, Exam, MarkRecord, Student, Subject } from '@/lib/types';
import type { Query } from './db';

export const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;
export const DOMAIN = /^(?=.{4,253}$)([a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,}$/;
const RESERVED = new Set(['admin', 'api', 'app', 'www', 'login', 'signup', 'results', 'billing', 'settings', 'help', 'support']);

export function slugProblem(slug: string) {
  if (!SLUG.test(slug)) return 'Use 3–40 lowercase letters, numbers or dashes.';
  if (RESERVED.has(slug)) return 'That name is reserved — try another.';
  return null;
}

export function cleanSettings(x: unknown): PageSettings {
  const s = (x ?? {}) as Partial<PageSettings>;
  const ids = (v: unknown) => (Array.isArray(v) ? v.filter((i): i is string => typeof i === 'string' && i.length <= 160).slice(0, 200) : []);
  return { classIds: ids(s.classIds), groupIds: ids(s.groupIds), completeOnly: s.completeOnly !== false, showPhotos: s.showPhotos !== false };
}

export interface PageRow {
  workspace_id: string;
  center_id: string;
  slug: string;
  domain: string | null;
  active: boolean;
  settings: PageSettings | string;
  views: number;
}

const KINDS = ['centers', 'classes', 'groups', 'exams', 'marks', 'students', 'subjects', 'batches'];

// One center's data, kept until the workspace changes (every save bumps workspaces.updated_at).
const cache = new Map<string, { updatedAt: string; data: CenterData | null }>();

async function centerData(query: Query, workspaceId: string, centerId: string): Promise<CenterData | null> {
  const { rows: ws } = await query<{ updated_at: string }>(`select updated_at from workspaces where id = $1`, [workspaceId]);
  const updatedAt = String(ws[0]?.updated_at ?? '');
  const key = `${workspaceId}:${centerId}`;
  const hit = cache.get(key);
  if (hit && hit.updatedAt === updatedAt) return hit.data;

  const { rows } = await query<{ kind: string; data: unknown }>(`select kind, data from records where workspace_id = $1 and kind = any($2)`, [
    workspaceId,
    KINDS,
  ]);
  const by: Record<string, unknown[]> = {};
  for (const r of rows) (by[r.kind] ??= []).push(typeof r.data === 'string' ? JSON.parse(r.data) : r.data);
  const mine = <T extends { centerId: string }>(k: string) => ((by[k] ?? []) as T[]).filter((x) => x.centerId === centerId);
  const center = ((by.centers ?? []) as Center[]).find((c) => c.id === centerId);
  let data: CenterData | null = null;
  if (center) {
    const exams = mine<Exam>('exams').map((e) => ({ ...e, batchIds: e.batchIds ?? [] }));
    const examIds = new Set(exams.map((e) => e.id));
    data = {
      center,
      classes: mine<ClassLevel>('classes').sort((a, b) => a.order - b.order),
      groups: mine<AssessmentGroup>('groups').sort((a, b) => a.order - b.order),
      exams,
      students: mine<Student>('students'),
      subjects: mine<Subject>('subjects'),
      batches: mine<Batch>('batches'),
      markIndex: indexMarks(((by.marks ?? []) as MarkRecord[]).filter((m) => examIds.has(m.examId))),
    };
  }
  cache.set(key, { updatedAt, data });
  if (cache.size > 200) cache.delete(cache.keys().next().value!);
  return data;
}

export interface PublicPage {
  slug: string;
  view: ExplorerView;
}

/** Codes a parent's browser has saved (cookie), newest last. */
export const CODES_COOKIE = 'pmt_codes';
// Each saved code carries a server signature, so only /api/results/unlock (which is rate-limited)
// can add one: a hand-made cookie full of guesses opens nothing.
const codeKey = () => process.env.RESULTS_COOKIE_SECRET || process.env.DATABASE_URL || 'local-test-only';
const codeSig = (c: string) => createHmac('sha256', codeKey()).update(`results-code:${c}`).digest('base64url').slice(0, 22);
export const signCode = (c: string) => `${c}_${codeSig(c)}`;
export const parseCodes = (v: string | undefined) =>
  (v ?? '')
    .split('.')
    .map((e) => {
      // The signature itself may contain '_', so split at the first one only.
      const i = e.indexOf('_');
      const c = i > 0 ? e.slice(0, i) : '';
      const sig = i > 0 ? e.slice(i + 1) : '';
      if (!c || !sig || !PASSWORD.test(c)) return '';
      const want = Buffer.from(codeSig(c));
      const got = Buffer.from(sig);
      return got.length === want.length && timingSafeEqual(got, want) ? c : '';
    })
    .filter(Boolean)
    .slice(-60);

async function pageRow(query: Query, by: { slug?: string; domain?: string }) {
  const { rows } = await query<PageRow>(
    `select workspace_id, center_id, slug, domain, active, settings, views from result_pages where ${by.slug ? 'slug' : 'domain'} = $1`,
    [by.slug ?? by.domain],
  );
  return rows[0] && rows[0].active ? rows[0] : null;
}

/** What one code opens on a center's page — where to send the parent — or null if it's not valid. */
export async function resolveCode(query: Query, slug: string, code: string) {
  const page = await pageRow(query, { slug });
  if (!page) return null;
  const data = await centerData(query, page.workspace_id, page.center_id);
  if (!data) return null;
  for (const e of data.exams) {
    for (const [batchId, c] of Object.entries(e.parentCodes ?? {})) {
      if (normPassword(c) === normPassword(code) && examBatches(e, data.batches).includes(batchId)) {
        return { batchId, groupId: e.groupId, test: e.name, label: shortName(e.name) };
      }
    }
  }
  return null;
}

/**
 * The page for a short name or a domain, showing only what `codes` open (see explore); null if the
 * page is missing or switched off.
 */
export async function loadPublicPage(
  query: Query,
  by: { slug?: string; domain?: string },
  sel: Selection,
  codes: string[],
): Promise<PublicPage | null> {
  const page = await pageRow(query, by);
  if (!page) return null;
  const data = await centerData(query, page.workspace_id, page.center_id);
  if (!data) return null;
  query(`update result_pages set views = views + 1 where slug = $1`, [page.slug]).catch(() => undefined);
  const settings = cleanSettings(typeof page.settings === 'string' ? JSON.parse(page.settings) : page.settings);
  return { slug: page.slug, view: explore(data, { ...DEFAULT_SETTINGS, ...settings }, sel, todayISO(), accessFor(data.exams, codes)) };
}

/**
 * A parent may see a student's photo only when the page shows photos and one of the passwords
 * saved on their phone opens an exam of that student's batch. Returns the workspace to read from.
 */
export async function photoForParent(query: Query, slug: string, studentId: string, codes: string[]) {
  const page = await pageRow(query, { slug });
  if (!page) return null;
  const settings = cleanSettings(typeof page.settings === 'string' ? JSON.parse(page.settings) : page.settings);
  if (!settings.showPhotos) return null;
  const data = await centerData(query, page.workspace_id, page.center_id);
  if (!data) return null;
  const student = data.students.find((s) => s.id === studentId && s.status === 'active');
  if (!student) return null;
  const batches = new Set([...accessFor(data.exams, codes)].map((k) => k.split('|')[1]));
  return batches.has(student.batchId) ? page.workspace_id : null;
}
