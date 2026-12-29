import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { getAppUser, instituteName } from '@/lib/server/appAuth';
import { regionForApp } from '@/lib/server/appRegion';
import { accessFor } from '@/lib/server/appOwner';

export const dynamic = 'force-dynamic';

/** Who is signed in on this phone. */
export async function GET(req: NextRequest) {
  const user = await getAppUser(req);
  if (!user) return json({ error: 'Please sign in again.' }, 401);
  return json({
    role: user.role,
    name: user.name,
    login: user.login,
    emailVerified: user.emailVerified,
    institute: { id: user.workspaceId, name: await instituteName(user.workspaceId) },
    region: regionForApp(user.workspaceId),
    // Plan / free trial: the app shows the plans screen, the days-left banner or the "paused" screen.
    access: await accessFor(user.workspaceId),
  });
}
