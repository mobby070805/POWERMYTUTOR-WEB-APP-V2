import type { NextRequest } from 'next/server';
import { requireAccess } from '@/lib/server/access';
import { json } from '@/lib/server/auth';

export const dynamic = 'force-dynamic';

const MAX_BYTES = 2 * 1024 * 1024;

/**
 * Reads a Google Sheet as CSV for the import dialogs. Only docs.google.com spreadsheet links are
 * fetched (never arbitrary URLs), and the sheet must be shared "Anyone with the link can view".
 */
export async function POST(req: NextRequest) {
  const a = await requireAccess(req, true);
  if (a.error) return a.error;
  const body = (await req.json().catch(() => ({}))) as { url?: string };
  const raw = String(body.url ?? '').trim();

  let id = '';
  let gid = '';
  try {
    const u = new URL(raw);
    if (u.hostname !== 'docs.google.com') throw new Error();
    id = /\/spreadsheets\/d\/([a-zA-Z0-9_-]{20,})/.exec(u.pathname)?.[1] ?? '';
    gid = u.searchParams.get('gid') ?? /gid=(\d+)/.exec(u.hash)?.[1] ?? '';
  } catch {
    /* handled below */
  }
  if (!id) return json({ error: 'Paste the link of a Google Sheet (it starts with https://docs.google.com/spreadsheets/…).' }, 400);
  if (gid && !/^\d{1,12}$/.test(gid)) gid = '';

  const exportUrl = `https://docs.google.com/spreadsheets/d/${id}/export?format=csv${gid ? `&gid=${gid}` : ''}`;
  try {
    const res = await fetch(exportUrl, { redirect: 'follow', signal: AbortSignal.timeout(15_000), cache: 'no-store' });
    const type = res.headers.get('content-type') ?? '';
    if (!res.ok || type.includes('text/html')) {
      return json({ error: 'Couldn’t open that sheet. In Google Sheets: Share → General access → “Anyone with the link” → Viewer, then try again.' }, 400);
    }
    const text = await res.text();
    if (text.length > MAX_BYTES) return json({ error: 'That sheet is too big to import. Keep just the marks columns.' }, 413);
    return json({ csv: text.replace(/^﻿/, '') });
  } catch {
    return json({ error: 'Google Sheets didn’t respond. Try again in a moment.' }, 502);
  }
}
