import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { instituteName } from '@/lib/server/appAuth';
import { todayIso } from '@/lib/server/appOwner';
import { familyData, requireFamily } from '@/lib/server/appFamily';
import { db } from '@/lib/server/db';
import { paymentForFamily, paymentSettings } from '@/lib/server/appPayment';
import { applyTax } from '@/lib/server/appTax';

export const dynamic = 'force-dynamic';

/** Everything the signed-in student / parent sees: their own child only. */
export async function GET(req: NextRequest) {
  const auth = await requireFamily(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  await applyTax(ws, todayIso(ws)).catch(() => 0);
  const data = await familyData(ws, auth.studentId);
  if (!data) return json({ error: 'This student is no longer on the institute’s list. Please contact your institute.' }, 404);
  return json({ institute: { id: ws, name: await instituteName(ws) }, today: todayIso(ws), login: auth.user.login, payment: paymentForFamily(await paymentSettings((await db()).query, ws)), ...data });
}
