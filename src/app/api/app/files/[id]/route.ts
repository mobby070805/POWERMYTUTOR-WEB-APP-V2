import { timingSafeEqual } from 'node:crypto';
import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';

export const dynamic = 'force-dynamic';

const ID = /^[\w\-]{1,80}$/;

/** One attached photo or PDF. The link's random key (?k=) is the permission. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const k = req.nextUrl.searchParams.get('k') ?? '';
  if (!ID.test(id) || !k) return json({ error: 'Not found.' }, 404);
  const { rows } = await (await db()).query<{ name: string; mime: string; data: Uint8Array; access_key: string }>(
    `select name, mime, data, access_key from app_files where id = $1`,
    [id],
  );
  const f = rows[0];
  const a = Buffer.from(f?.access_key ?? '');
  const b = Buffer.from(k);
  if (!f || a.length !== b.length || !timingSafeEqual(a, b)) return json({ error: 'Not found.' }, 404);
  return new Response(Buffer.from(f.data), {
    headers: {
      'Content-Type': f.mime,
      'Content-Disposition': `inline; filename="${f.name.replace(/"/g, '')}"`,
      'Cache-Control': 'private, max-age=31536000, immutable',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
