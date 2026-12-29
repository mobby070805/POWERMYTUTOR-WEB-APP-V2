import type { NextRequest } from 'next/server';
import { requireAccess } from '@/lib/server/access';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

type Ctx = { params: Promise<{ studentId: string }> };

const MAX_BYTES = 300 * 1024; // the app sends ~10–30 KB squares; this is a safety cap
const ID = /^[\w:.\-]{1,160}$/;

/** What the bytes really are (by their signature), not what the request claims. */
function sniff(b: Uint8Array): string | null {
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png';
  return null;
}

/** A student's photo — only to signed-in staff of the same center; cached by the browser per version. */
export async function GET(req: NextRequest, { params }: Ctx) {
  const a = await requireAccess(req);
  if (a.error) return a.error;
  const { studentId } = await params;
  if (!ID.test(studentId)) return json({ error: 'Not found.' }, 404);
  const { rows } = await (await db()).query<{ mime: string; data: Uint8Array }>(
    `select mime, data from student_photos where workspace_id = $1 and student_id = $2`,
    [a.user.workspaceId, studentId],
  );
  const photo = rows[0];
  if (!photo) return json({ error: 'Not found.' }, 404);
  return new Response(Buffer.from(photo.data), {
    headers: {
      'Content-Type': photo.mime,
      // The URL carries ?v=<version>, so a changed photo has a new URL — safe to keep for a year.
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}

/** Saves (or replaces) a student's photo. The body is the image itself, already resized by the app. */
export async function PUT(req: NextRequest, { params }: Ctx) {
  const a = await requireAccess(req, true);
  if (a.error) return a.error;
  const { studentId } = await params;
  if (!ID.test(studentId)) return json({ error: 'Not found.' }, 404);
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BYTES) return json({ error: 'That photo is too large.' }, 413);
  const bytes = new Uint8Array(await req.arrayBuffer());
  if (!bytes.length || bytes.length > MAX_BYTES) return json({ error: 'That photo is too large.' }, 413);
  const mime = sniff(bytes);
  if (!mime) return json({ error: 'Use a JPG, PNG or WebP photo.' }, 415);

  const { query } = await db();
  const { rows: exists } = await query(`select 1 from records where workspace_id = $1 and kind = 'students' and id = $2`, [a.user.workspaceId, studentId]);
  if (!exists.length) return json({ error: 'Save the student first, then add a photo.' }, 404);
  const { rows } = await query<{ updated_at: string }>(
    `insert into student_photos (workspace_id, student_id, mime, data) values ($1, $2, $3, $4)
     on conflict (workspace_id, student_id) do update set mime = excluded.mime, data = excluded.data, updated_at = now()
     returning updated_at`,
    [a.user.workspaceId, studentId, mime, Buffer.from(bytes)],
  );
  return json({ version: String(new Date(rows[0].updated_at).getTime()) });
}

export async function DELETE(req: NextRequest, { params }: Ctx) {
  const a = await requireAccess(req, true);
  if (a.error) return a.error;
  const { studentId } = await params;
  if (!ID.test(studentId)) return json({ error: 'Not found.' }, 404);
  await (await db()).query(`delete from student_photos where workspace_id = $1 and student_id = $2`, [a.user.workspaceId, studentId]);
  return json({ ok: true });
}
