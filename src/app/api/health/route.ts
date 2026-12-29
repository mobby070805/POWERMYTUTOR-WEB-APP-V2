import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

/** Railway's health check: answers fast and touches nothing else. */
export function GET() {
  return NextResponse.json({ ok: true });
}
