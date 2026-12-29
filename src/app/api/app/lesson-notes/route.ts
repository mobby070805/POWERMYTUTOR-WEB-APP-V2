import type { NextRequest } from 'next/server';
import { json, newId } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { type AppUser, requireAppRole } from '@/lib/server/appAuth';
import { DATE, ID, instituteClosed, todayIso } from '@/lib/server/appOwner';
import { MAX_FILES, fileInfos } from '@/lib/server/appFiles';
import { teachingBatches } from '@/lib/server/appTeacher';

export const dynamic = 'force-dynamic';

const parse = <T,>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;
const arr = (v: unknown) => (parse<string[]>(v) ?? []).map(String);
const addDays = (iso: string, n: number) => new Date(Date.parse(`${iso}T00:00:00Z`) + n * 86400_000).toISOString().slice(0, 10);
/** Notes shown: the last 60 days. A teacher can write or change a note for today and the 30 days before. */
const LIST_DAYS = 60;
const EDIT_DAYS = 30;

interface NoteRow { id: string; batch_id: string; subject_id: string; teacher_id: string; on_date: string; body: string; file_ids: unknown; updated_at: string }

async function who(req: NextRequest): Promise<{ u: AppUser; error?: undefined } | { error: Response }> {
  const auth = await requireAppRole(req, ['teacher', 'family']);
  if (!auth.user) return { error: auth.error as Response };
  const u = auth.user;
  if (u.role === 'teacher' && !u.links.teacherId) return { error: json({ error: 'This login isn’t linked to a teacher. Please contact your institute.' }, 403) };
  if (u.role === 'family' && !(Array.isArray(u.links.studentIds) && u.links.studentIds[0])) return { error: json({ error: 'This login isn’t linked to a student. Please contact your institute.' }, 403) };
  const closed = await instituteClosed(u.workspaceId);
  if (closed) return { error: closed };
  return { u };
}

/** Lesson notes: a teacher's classes (theirs and their colleagues' in the same sections), or the child's class. */
export async function GET(req: NextRequest) {
  const a = await who(req);
  if (a.error) return a.error;
  const ws = a.u.workspaceId;
  const { query } = await db();
  const today = todayIso(ws);
  let batchIds: string[] = [];
  let teacherId = '';
  if (a.u.role === 'teacher') {
    teacherId = String(a.u.links.teacherId);
    batchIds = (await teachingBatches(query, ws, teacherId)).batches.map((b) => b.id);
  } else {
    const sid = String((a.u.links.studentIds as unknown[])[0]);
    const { rows } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind = 'students' and id = $2`, [ws, sid]);
    const s = rows[0] ? parse<{ batchId?: string }>(rows[0].data) : null;
    if (s?.batchId) batchIds = [s.batchId];
  }
  const { rows } = batchIds.length
    ? await query<NoteRow>(`select id, batch_id, subject_id, teacher_id, on_date, body, file_ids, updated_at from app_lesson_notes where workspace_id = $1 and batch_id = any($2) and on_date >= $3 order by on_date desc, updated_at desc limit 300`, [ws, batchIds, addDays(today, -LIST_DAYS)])
    : { rows: [] as NoteRow[] };
  const { rows: nm } = await query<{ data: unknown }>(`select data from records where workspace_id = $1 and kind in ('teachers', 'subjects')`, [ws]);
  const names = new Map(nm.map((r) => parse<{ id: string; name: string }>(r.data)).map((x) => [x.id, x.name]));
  const files = await fileInfos(query, ws, rows.flatMap((r) => arr(r.file_ids)));
  return json({
    role: a.u.role, today, editDays: EDIT_DAYS,
    notes: rows.map((r) => ({
      id: r.id, batchId: r.batch_id, subjectId: r.subject_id, subject: names.get(r.subject_id) ?? '', teacherId: r.teacher_id, teacher: names.get(r.teacher_id) ?? '',
      date: r.on_date, body: r.body, files: arr(r.file_ids).map((id) => files.get(id)).filter(Boolean), mine: r.teacher_id === teacherId, at: new Date(r.updated_at).toISOString(),
    })),
  });
}

/**
 * Teacher only:
 *   { action: 'save', batchId, date, subjectId?, body, fileIds }   one note per class, day, teacher and subject (saving again changes it)
 *   { action: 'delete', id }
 */
export async function POST(req: NextRequest) {
  const a = await who(req);
  if (a.error) return a.error;
  if (a.u.role !== 'teacher') return json({ error: 'Only teachers write lesson notes.' }, 403);
  const ws = a.u.workspaceId;
  const teacherId = String(a.u.links.teacherId);
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const today = todayIso(ws);
  const { tx } = await db();

  const out = await tx(async (q) => {
    if (b?.action === 'delete') {
      const id = String(b.id ?? '');
      if (!ID.test(id)) return { error: 'Note not found.', status: 404 };
      const { rows } = await q<{ teacher_id: string }>(`select teacher_id from app_lesson_notes where id = $1 and workspace_id = $2`, [id, ws]);
      if (!rows[0]) return { error: 'Note not found.', status: 404 };
      if (rows[0].teacher_id !== teacherId) return { error: 'Only the teacher who wrote this note can delete it.', status: 403 };
      await q(`delete from app_lesson_notes where id = $1`, [id]);
      return { id };
    }
    if (b?.action !== 'save') return { error: 'Unknown action.', status: 400 };
    const { batches, roles } = await teachingBatches(q, ws, teacherId);
    const batch = batches.find((x) => x.id === String(b.batchId ?? ''));
    if (!batch) return { error: 'Choose one of your classes.', status: 403 };
    const date = String(b.date ?? '');
    if (!DATE.test(date)) return { error: 'Choose the day.', status: 400 };
    if (date > today) return { error: 'You can write a lesson note on or after the day of the class.', status: 400 };
    if (date < addDays(today, -EDIT_DAYS)) return { error: `Lesson notes can be written for the last ${EDIT_DAYS} days.`, status: 400 };
    const body = String(b.body ?? '').trim().slice(0, 2000);
    if (!body) return { error: 'Write what you taught.', status: 400 };
    const fileIds = Array.isArray(b.fileIds) ? [...new Set((b.fileIds as unknown[]).map(String))] : [];
    if (fileIds.length > MAX_FILES) return { error: `You can attach up to ${MAX_FILES} files.`, status: 400 };
    if (fileIds.length) {
      // New files uploaded by this teacher, or files already on their notes.
      const { rows } = await q<{ id: string }>(`select id from app_files where workspace_id = $1 and uploaded_by = $2 and id = any($3)`, [ws, a.u.subjectId, fileIds]);
      if (rows.length !== fileIds.length) return { error: 'An attachment is missing. Please add it again.', status: 400 };
    }
    // Subject (schools): a subject teacher's own subject (their only one when not given); a class teacher may leave it general.
    const role = roles[batch.id];
    let subjectId = String(b.subjectId ?? '');
    if (!role.classTeacher) {
      if (!subjectId && role.subjectIds.length === 1) subjectId = role.subjectIds[0];
      if (!role.subjectIds.includes(subjectId)) return { error: 'Choose the subject you teach in this class.', status: 400 };
    } else if (subjectId && !role.subjectIds.includes(subjectId)) subjectId = '';
    const { rows } = await q<{ id: string }>(
      `insert into app_lesson_notes (id, workspace_id, center_id, batch_id, subject_id, teacher_id, on_date, body, file_ids) values ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)
       on conflict (workspace_id, batch_id, on_date, teacher_id, subject_id) do update set body = excluded.body, file_ids = excluded.file_ids, updated_at = now()
       returning id`,
      [newId('ln'), ws, batch.centerId, batch.id, subjectId, teacherId, date, body, JSON.stringify(fileIds)],
    );
    return { id: rows[0].id };
  });
  if ('error' in out) return json({ error: out.error }, out.status);
  return json({ ok: true, id: out.id });
}
