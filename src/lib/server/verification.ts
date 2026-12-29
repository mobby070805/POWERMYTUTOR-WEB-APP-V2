/** Sends (or re-sends) the "confirm your email" link for a password account (server only). */
import type { NextRequest } from 'next/server';
import { appOrigin, createEmailToken } from './auth';
import { sendVerifyEmail } from './email';

export async function sendVerification(req: NextRequest, user: { id: string; email: string; name: string }) {
  const token = await createEmailToken(user.id, 'verify', 24 * 60);
  await sendVerifyEmail(user.email, user.name, `${appOrigin(req)}/api/auth/verify?token=${token}`);
}
