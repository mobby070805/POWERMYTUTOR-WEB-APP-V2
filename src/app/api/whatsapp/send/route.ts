import { NextResponse, type NextRequest } from 'next/server';
import { TEMPLATES, type SendRequest, type SendResult } from '@/lib/messaging';
import { isConfigured, sendTemplate } from '@/lib/whatsapp/cloud';

export const dynamic = 'force-dynamic';

const ALLOWED_TEMPLATES = new Set([...Object.values(TEMPLATES), 'hello_world']);
const MAX_PER_REQUEST = 200;

/**
 * Sends approved WhatsApp templates. Every message costs real money, so this route refuses to run
 * in production until staff sign-in exists (Phase 1); then it will check the session, load invoices
 * from the database, charge the center's balance server-side, and ignore any amounts sent by the browser.
 */
export async function POST(req: NextRequest) {
  if (process.env.NODE_ENV === 'production') {
    return NextResponse.json({ error: 'Sending from the app switches on with staff sign-in.' }, { status: 403 });
  }
  if (!isConfigured()) {
    return NextResponse.json({ error: 'WhatsApp Business credentials are not set on the server.' }, { status: 503 });
  }

  let body: SendRequest;
  try {
    body = (await req.json()) as SendRequest;
  } catch {
    return NextResponse.json({ error: 'Invalid JSON.' }, { status: 400 });
  }
  const messages = Array.isArray(body?.messages) ? body.messages : [];
  if (!messages.length || messages.length > MAX_PER_REQUEST) {
    return NextResponse.json({ error: `Send between 1 and ${MAX_PER_REQUEST} messages.` }, { status: 400 });
  }

  const results: SendResult[] = [];
  // A few at a time keeps well inside Meta's throughput limits.
  const queue = [...messages];
  async function worker() {
    for (let m = queue.shift(); m; m = queue.shift()) {
      if (!ALLOWED_TEMPLATES.has(m.template)) {
        results.push({ ref: m.ref, ok: false, error: 'Unknown template.' });
        continue;
      }
      if (!/^\d{11,15}$/.test(m.to)) {
        results.push({ ref: m.ref, ok: false, error: 'Invalid phone number.' });
        continue;
      }
      const params = Array.isArray(m.params) ? m.params.map((p) => String(p).slice(0, 200)) : [];
      const out = await sendTemplate({ to: m.to, template: m.template, params, lang: m.template === 'hello_world' ? 'en_US' : undefined });
      results.push(out.ok ? { ref: m.ref, ok: true, id: out.id } : { ref: m.ref, ok: false, error: out.error });
    }
  }
  await Promise.all(Array.from({ length: Math.min(4, messages.length) }, worker));
  return NextResponse.json({ results });
}
