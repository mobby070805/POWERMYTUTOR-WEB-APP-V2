import { NextResponse, type NextRequest } from 'next/server';
import { parseWebhook, verifySignature, whatsappConfig } from '@/lib/whatsapp/cloud';

export const dynamic = 'force-dynamic';

/**
 * Meta calls this URL with delivery receipts (sent / delivered / read / failed) and parents' replies.
 * Set it in the Meta app: Webhooks → WhatsApp Business Account → https://<your-app>/api/whatsapp/webhook,
 * subscribe to "messages".
 */

/** One-time verification handshake when the webhook is set up. */
export function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const token = whatsappConfig().verifyToken;
  if (q.get('hub.mode') === 'subscribe' && token && q.get('hub.verify_token') === token) {
    return new NextResponse(q.get('hub.challenge') ?? '', { status: 200, headers: { 'Content-Type': 'text/plain' } });
  }
  return new NextResponse('Forbidden', { status: 403 });
}

export async function POST(req: NextRequest) {
  const raw = await req.text();
  if (!verifySignature(raw, req.headers.get('x-hub-signature-256'))) {
    return new NextResponse('Invalid signature', { status: 401 });
  }
  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return new NextResponse('Bad JSON', { status: 400 });
  }
  const { statuses, incoming } = parseWebhook(payload);
  // Phase 1 stores these: statuses update the message log (failed sends refund the center's
  // balance), replies are forwarded to the center. Until the database exists they go to the logs.
  for (const s of statuses) console.info('[whatsapp] status', s.id, s.status, s.to, s.error ?? '', s.category ?? '');
  for (const m of incoming) console.info('[whatsapp] reply from', m.from, m.text.slice(0, 80));
  // Meta retries anything that isn't a quick 200.
  return NextResponse.json({ ok: true });
}
