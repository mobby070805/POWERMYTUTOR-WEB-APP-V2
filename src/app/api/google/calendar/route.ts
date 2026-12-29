import { NextResponse, type NextRequest } from 'next/server';
import { createClassEvent, isGoogleConfigured, readConnection, type ClassEventInput } from '@/lib/google/server';

export const dynamic = 'force-dynamic';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^\d{2}:\d{2}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Creates a batch's recurring Google Calendar event (optionally with a Meet link) on the
 * connected account and emails invites to the attendees.
 */
export async function POST(req: NextRequest) {
  if (!isGoogleConfigured()) return NextResponse.json({ error: 'Google Calendar isn’t set up on the server.' }, { status: 503 });
  const conn = readConnection(req);
  if (!conn) return NextResponse.json({ error: 'Connect Google Calendar first (Settings → Integrations).' }, { status: 401 });

  let b: Partial<ClassEventInput>;
  try {
    b = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const weekdays = Array.isArray(b.weekdays) ? b.weekdays.filter((w) => Number.isInteger(w) && w >= 0 && w <= 6) : [];
  const attendees = Array.isArray(b.attendees) ? b.attendees.filter((e) => typeof e === 'string' && EMAIL.test(e)).slice(0, 100) : [];
  if (
    !b.summary?.trim() ||
    !weekdays.length ||
    !TIME.test(b.startTime ?? '') ||
    !TIME.test(b.endTime ?? '') ||
    (b.endTime ?? '') <= (b.startTime ?? '') ||
    !DATE.test(b.startDate ?? '') ||
    (b.endDate && (!DATE.test(b.endDate) || b.endDate < b.startDate!))
  ) {
    return NextResponse.json({ error: 'Check the days, times and dates.' }, { status: 400 });
  }

  try {
    const out = await createClassEvent(conn.refreshToken, {
      summary: b.summary.trim().slice(0, 200),
      description: String(b.description ?? '').slice(0, 2000),
      weekdays,
      startTime: b.startTime!,
      endTime: b.endTime!,
      startDate: b.startDate!,
      endDate: b.endDate ?? '',
      timeZone: typeof b.timeZone === 'string' && b.timeZone ? b.timeZone : 'Asia/Kolkata',
      meet: !!b.meet,
      attendees,
    });
    return NextResponse.json(out);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Google Calendar error' }, { status: 502 });
  }
}
