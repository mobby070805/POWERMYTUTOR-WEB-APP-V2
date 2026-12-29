import { NextResponse, type NextRequest } from 'next/server';
import type { GoogleStatus } from '@/lib/google/client';
import { isGoogleConfigured, readConnection } from '@/lib/google/server';

export const dynamic = 'force-dynamic';

/** Whether Google Calendar is set up on the server and connected in this browser. Never returns tokens. */
export function GET(req: NextRequest) {
  const configured = isGoogleConfigured();
  const conn = configured ? readConnection(req) : null;
  const status: GoogleStatus = { configured, connected: !!conn, email: conn?.email ?? '' };
  return NextResponse.json(status);
}
