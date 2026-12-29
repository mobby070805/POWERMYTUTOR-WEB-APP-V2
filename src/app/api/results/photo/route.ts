import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { CODES_COOKIE, SLUG, parseCodes, photoForParent } from '@/lib/server/results';

export const dynamic = 'force-dynamic';

const ID = /^[\w:.\-]{1,160}$/;

/**
 * A student's photo on the parents' results page. Served only when the page shows photos and the
 * visitor's saved exam passwords open that student's batch — otherwise "not found", so it can't be
 * used to look up any child's photo.
 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const slug = q.get('slug') ?? '';
  const studentId = q.get('s') ?? '';
  if (!SLUG.test(slug) || !ID.test(studentId)) return json({ error: 'Not found.' }, 404);
  const { query } = await db();
  const workspaceId = await photoForParent(query, slug, studentId, parseCodes(req.cookies.get(CODES_COOKIE)?.value));
  if (!workspaceId) return json({ error: 'Not found.' }, 404);
  const { rows } = await query<{ mime: string; data: Uint8Array }>(`select mime, data from student_photos where workspace_id = $1 and student_id = $2`, [
    workspaceId,
    studentId,
  ]);
  if (!rows[0]) return json({ error: 'Not found.' }, 404);
  return new Response(Buffer.from(rows[0].data), {
    headers: {
      'Content-Type': rows[0].mime,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
      'X-Robots-Tag': 'noindex',
    },
  });
}
