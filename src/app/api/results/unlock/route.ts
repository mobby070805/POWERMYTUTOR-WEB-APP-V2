import type { NextRequest } from 'next/server';
import { allowAttempt, json, sameOrigin } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { PASSWORD, normPassword } from '@/lib/results';
import { CODES_COOKIE, SLUG, parseCodes, resolveCode, signCode } from '@/lib/server/results';

export const dynamic = 'force-dynamic';

const clientIp = (req: NextRequest) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';

/**
 * A parent enters an exam password on a center's results page. A valid one is remembered on this
 * device (cookie) so the exam stays open; wrong tries are rate-limited so passwords can't be guessed.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req)) return json({ error: 'Bad origin.' }, 403);
  const body = (await req.json().catch(() => ({}))) as { slug?: string; code?: string };
  const slug = String(body.slug ?? '');
  const code = normPassword(String(body.code ?? ''));
  if (!SLUG.test(slug)) return json({ error: 'This results page wasn’t found.' }, 404);
  if (!(await allowAttempt(`unlock:${clientIp(req)}`, 20, 15))) return json({ error: 'Too many tries. Please wait 15 minutes and try again.' }, 429);
  if (!PASSWORD.test(code)) return json({ error: 'Exam passwords are 4–20 letters or numbers.' }, 400);

  const hit = await resolveCode((await db()).query, slug, code);
  if (!hit) {
    // Also cap wrong codes for the whole page, so guessing can't be spread over many connections.
    if (!(await allowAttempt(`unlock-page:${slug}`, 300, 15))) return json({ error: 'Too many tries. Please wait 15 minutes and try again.' }, 429);
    return json({ error: 'That password didn’t open any exam. Check it with your center.' }, 400);
  }

  const codes = [...parseCodes(req.cookies.get(CODES_COOKIE)?.value).filter((c) => c !== code), code];
  const res = json({ ok: true, ...hit });
  res.cookies.set(CODES_COOKIE, codes.map(signCode).join('.'), {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: 180 * 86400,
  });
  return res;
}
