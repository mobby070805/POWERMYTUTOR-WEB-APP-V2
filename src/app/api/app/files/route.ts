import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { MAX_IMAGE, MAX_PDF, MAX_VIDEO, saveFile, sniff } from '@/lib/server/appFiles';
import { requireAppRole } from '@/lib/server/appAuth';
import { requireOwner } from '@/lib/server/appOwner';
import { requireTeacher } from '@/lib/server/appTeacher';
import { requireFamily } from '@/lib/server/appFamily';

export const dynamic = 'force-dynamic';

/**
 * Uploads one photo or PDF (multipart form, field "file"): teachers for homework, the Admin for notices,
 * parents for a leave request (e.g. a medical note; photos and PDFs only).
 * Returns { id }; the file is attached when the homework / notice is saved.
 */
export async function POST(req: NextRequest) {
  const who = await requireAppRole(req, ['owner', 'teacher', 'family']);
  if (!who.user) return who.error as Response;
  const auth = who.user.role === 'owner' ? await requireOwner(req) : who.user.role === 'teacher' ? await requireTeacher(req) : await requireFamily(req);
  if (auth.error) return auth.error;
  if (Number(req.headers.get('content-length') ?? 0) > MAX_VIDEO + 64 * 1024) return json({ error: 'That file is too large.' }, 413);
  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!file || typeof file === 'string') return json({ error: 'Choose a photo or PDF.' }, 400);
  const bytes = new Uint8Array(await file.arrayBuffer());
  const mime = sniff(bytes);
  if (!mime) return json({ error: 'Only photos (JPG, PNG), PDFs and short videos (MP4) can be attached.' }, 400);
  if (mime.startsWith('video/')) {
    // Videos only for the class gallery (teachers), about a minute long.
    if (who.user.role !== 'teacher') return json({ error: 'Videos can be shared from the teacher’s class gallery.' }, 400);
    if (bytes.length > MAX_VIDEO) return json({ error: 'That video is too large (40 MB at most, about 1 minute).' }, 413);
  } else if (mime === 'application/pdf' ? bytes.length > MAX_PDF : bytes.length > MAX_IMAGE) {
    return json({ error: mime === 'application/pdf' ? 'That PDF is too large (10 MB at most).' : 'That photo is too large (4 MB at most).' }, 413);
  }
  const { query } = await db();
  const id = await saveFile(query, auth.user.workspaceId, auth.user.subjectId, file.name || '', mime, bytes);
  return json({ ok: true, id, mime, size: bytes.length });
}
