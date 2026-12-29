/**
 * Server-only client for Meta's WhatsApp Cloud API. Reads credentials from the environment; never
 * import this from a client component (it would leak nothing, since env vars without NEXT_PUBLIC_
 * aren't bundled, but it also wouldn't work).
 *
 * Env:
 *   WHATSAPP_TOKEN            permanent System User access token (WhatsApp Manager → System users)
 *   WHATSAPP_PHONE_NUMBER_ID  the sending number's ID (not the phone number itself)
 *   WHATSAPP_DISPLAY_NUMBER   optional, shown to centers, e.g. "+91 80000 12345"
 *   WHATSAPP_APP_SECRET       Meta app secret, to verify webhook signatures
 *   WHATSAPP_VERIFY_TOKEN     any string you choose; must match the webhook setup in the Meta app
 *   WHATSAPP_GRAPH_VERSION    Graph API version, default v23.0
 *   WHATSAPP_TEMPLATE_LANG    language code the templates were approved in, default "en"
 */
import { createHmac, timingSafeEqual } from 'node:crypto';

const env = (k: string) => process.env[k]?.trim() ?? '';

export function whatsappConfig() {
  return {
    token: env('WHATSAPP_TOKEN'),
    phoneNumberId: env('WHATSAPP_PHONE_NUMBER_ID'),
    displayNumber: env('WHATSAPP_DISPLAY_NUMBER'),
    appSecret: env('WHATSAPP_APP_SECRET'),
    verifyToken: env('WHATSAPP_VERIFY_TOKEN'),
    version: env('WHATSAPP_GRAPH_VERSION') || 'v23.0',
    lang: env('WHATSAPP_TEMPLATE_LANG') || 'en',
  };
}

export function isConfigured() {
  const c = whatsappConfig();
  return Boolean(c.token && c.phoneNumberId);
}

export interface TemplateSend {
  to: string;
  template: string;
  params: string[];
  lang?: string;
}

export type SendOutcome = { ok: true; id: string } | { ok: false; error: string };

/** Sends one approved template message. Business-initiated messages must use a template. */
export async function sendTemplate({ to, template, params, lang }: TemplateSend): Promise<SendOutcome> {
  const c = whatsappConfig();
  const body = {
    messaging_product: 'whatsapp',
    recipient_type: 'individual',
    to,
    type: 'template',
    template: {
      name: template,
      language: { code: lang || c.lang },
      ...(params.length ? { components: [{ type: 'body', parameters: params.map((text) => ({ type: 'text', text })) }] } : {}),
    },
  };
  try {
    const res = await fetch(`https://graph.facebook.com/${c.version}/${c.phoneNumberId}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${c.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      cache: 'no-store',
    });
    const json = (await res.json().catch(() => ({}))) as {
      messages?: { id: string }[];
      error?: { message?: string; code?: number; error_data?: { details?: string } };
    };
    if (res.ok && json.messages?.[0]?.id) return { ok: true, id: json.messages[0].id };
    const e = json.error;
    return { ok: false, error: e ? `${e.code ?? res.status}: ${e.error_data?.details || e.message || 'Unknown error'}` : `HTTP ${res.status}` };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'Network error' };
  }
}

/** Checks Meta's X-Hub-Signature-256 header against the raw request body. */
export function verifySignature(rawBody: string, header: string | null) {
  const secret = whatsappConfig().appSecret;
  if (!secret || !header?.startsWith('sha256=')) return false;
  const expected = Buffer.from(createHmac('sha256', secret).update(rawBody).digest('hex'));
  const given = Buffer.from(header.slice(7));
  return expected.length === given.length && timingSafeEqual(expected, given);
}

export interface StatusUpdate {
  id: string;
  status: 'sent' | 'delivered' | 'read' | 'failed';
  to: string;
  at: string;
  error?: string;
  billable?: boolean;
  category?: string;
}

export interface IncomingMessage {
  from: string;
  id: string;
  at: string;
  text: string;
}

/** Pulls delivery receipts and incoming messages out of a webhook payload. */
export function parseWebhook(payload: unknown): { statuses: StatusUpdate[]; incoming: IncomingMessage[] } {
  const statuses: StatusUpdate[] = [];
  const incoming: IncomingMessage[] = [];
  const entries = (payload as { entry?: unknown[] })?.entry ?? [];
  for (const entry of entries as { changes?: { value?: Record<string, unknown> }[] }[]) {
    for (const change of entry.changes ?? []) {
      const value = change.value ?? {};
      for (const s of (value.statuses as Record<string, unknown>[] | undefined) ?? []) {
        const errors = s.errors as { title?: string; message?: string }[] | undefined;
        const pricing = s.pricing as { billable?: boolean; category?: string } | undefined;
        statuses.push({
          id: String(s.id),
          status: s.status as StatusUpdate['status'],
          to: String(s.recipient_id ?? ''),
          at: new Date(Number(s.timestamp) * 1000).toISOString(),
          error: errors?.[0] ? errors[0].message || errors[0].title : undefined,
          billable: pricing?.billable,
          category: pricing?.category,
        });
      }
      for (const m of (value.messages as Record<string, unknown>[] | undefined) ?? []) {
        incoming.push({
          from: String(m.from ?? ''),
          id: String(m.id ?? ''),
          at: new Date(Number(m.timestamp) * 1000).toISOString(),
          text: String((m.text as { body?: string } | undefined)?.body ?? `[${m.type}]`),
        });
      }
    }
  }
  return { statuses, incoming };
}
