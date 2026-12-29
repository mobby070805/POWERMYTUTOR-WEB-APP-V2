'use client';

import { useEffect, useState } from 'react';
import type { PlannedMessage, SendResult, WhatsAppStatus } from '@/lib/messaging';

/** Whether the server can send WhatsApp messages. `null` while checking. */
export function useWhatsAppStatus() {
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  useEffect(() => {
    let alive = true;
    fetch('/api/whatsapp/status', { cache: 'no-store' })
      .then((r) => r.json())
      .then((s: WhatsAppStatus) => alive && setStatus(s))
      .catch(() => alive && setStatus({ configured: false, canSend: false, sender: '', reason: 'Could not reach the server.' }));
    return () => {
      alive = false;
    };
  }, []);
  return status;
}

/** Sends planned messages in chunks; returns one result per message (keyed by invoice id). */
export async function sendPlanned(planned: PlannedMessage[], template: string): Promise<Map<string, SendResult>> {
  const out = new Map<string, SendResult>();
  for (let i = 0; i < planned.length; i += 100) {
    const chunk = planned.slice(i, i + 100);
    try {
      const res = await fetch('/api/whatsapp/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: chunk.map((p) => ({ ref: p.invoice.id, to: p.to, template, params: p.params })) }),
      });
      const json = (await res.json().catch(() => ({}))) as { results?: SendResult[]; error?: string };
      if (!res.ok || !json.results) {
        chunk.forEach((p) => out.set(p.invoice.id, { ref: p.invoice.id, ok: false, error: json.error || `HTTP ${res.status}` }));
        continue;
      }
      json.results.forEach((r) => out.set(r.ref, r));
    } catch (err) {
      chunk.forEach((p) => out.set(p.invoice.id, { ref: p.invoice.id, ok: false, error: err instanceof Error ? err.message : 'Network error' }));
    }
  }
  return out;
}
