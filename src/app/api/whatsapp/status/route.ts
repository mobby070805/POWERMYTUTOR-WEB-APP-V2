import { NextResponse } from 'next/server';
import type { WhatsAppStatus } from '@/lib/messaging';
import { isConfigured, whatsappConfig } from '@/lib/whatsapp/cloud';

export const dynamic = 'force-dynamic';

/** Tells the app whether WhatsApp sending is set up. Never returns secrets. */
export function GET() {
  const configured = isConfigured();
  const production = process.env.NODE_ENV === 'production';
  const status: WhatsAppStatus = {
    configured,
    // Until sign-in exists, the send route only runs on a developer's machine.
    canSend: configured && !production,
    sender: whatsappConfig().displayNumber,
    reason: !configured
      ? 'WhatsApp Business credentials are not set on the server.'
      : production
        ? 'Sending from the app switches on with staff sign-in (Phase 1).'
        : undefined,
  };
  return NextResponse.json(status);
}
