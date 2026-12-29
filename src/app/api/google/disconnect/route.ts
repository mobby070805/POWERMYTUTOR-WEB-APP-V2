import { NextResponse, type NextRequest } from 'next/server';
import { TOKEN_COOKIE, readConnection, revoke } from '@/lib/google/server';

export const dynamic = 'force-dynamic';

/** Revokes the app's access at Google and forgets the account in this browser. */
export async function POST(req: NextRequest) {
  const conn = readConnection(req);
  if (conn) await revoke(conn.refreshToken);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(TOKEN_COOKIE);
  return res;
}
