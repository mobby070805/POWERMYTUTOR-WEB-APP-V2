import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { ID, requireOwner } from '@/lib/server/appOwner';
import { planReminders, reminderHistory, sendReminders } from '@/lib/server/appReminders';

export const dynamic = 'force-dynamic';

const branch = (v: string | null | undefined) => (v && v !== 'all' && ID.test(v) ? v : 'all');

/** Preview: which families would get a fee reminder now, the message, and recent history. ?center=<id>|all */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const [plan, history] = await Promise.all([planReminders(ws, branch(req.nextUrl.searchParams.get('center'))), reminderHistory(ws)]);
  return json({ ...plan, history });
}

/** "Remind all unpaid": { center }. Sends WhatsApp + email (or records them in test mode). */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const body = (await req.json().catch(() => null)) as { center?: string } | null;
  return json(await sendReminders(auth.user.workspaceId, branch(body?.center)));
}
