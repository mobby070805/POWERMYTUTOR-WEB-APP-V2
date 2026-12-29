import type { NextRequest } from 'next/server';
import { SESSION_COOKIE, destroySession, json, sameOrigin } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  await destroySession(req);
  const res = json({ ok: true });
  res.cookies.delete(SESSION_COOKIE);
  return res;
}
