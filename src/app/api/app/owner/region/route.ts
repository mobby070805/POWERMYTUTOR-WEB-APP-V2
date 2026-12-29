import type { NextRequest } from 'next/server';
import { json } from '@/lib/server/auth';
import { db } from '@/lib/server/db';
import { requireOwner, todayIso } from '@/lib/server/appOwner';
import { setSetting } from '@/lib/server/appLeave';
import { COUNTRIES, countryOf, forgetRegion, loadRegion, regionForApp, regionOf, validZone } from '@/lib/server/appRegion';
import { cleanLink, paymentSettings, savePaymentSettings } from '@/lib/server/appPayment';
import { applyTax, saveTaxSettings, taxSettings } from '@/lib/server/appTax';

export const dynamic = 'force-dynamic';

/** Country (currency, time zone, phone code), payment details and tax for the Admin's screen. */
export async function GET(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const { query } = await db();
  const r = regionOf(ws);
  return json({
    countries: COUNTRIES.map((c) => ({ code: c.code, name: c.name, currency: c.currency, symbol: c.symbol, dial: c.dial, zones: c.zones })),
    region: { country: r.country.code, timeZone: r.timeZone, symbol: r.symbol },
    app: regionForApp(ws),
    payment: await paymentSettings(query, ws),
    tax: await taxSettings(query, ws),
  });
}

/**
 *   { action: 'region', country, timeZone, symbol? }
 *   { action: 'payment', bank: { accountName, bankName, accountNumber, bankCode, note }, link: { url, label }, upiButton }
 *   { action: 'tax', enabled, name, percent }   switching on applies to unpaid bills issued from today
 */
export async function POST(req: NextRequest) {
  const auth = await requireOwner(req);
  if (auth.error) return auth.error;
  const ws = auth.user.workspaceId;
  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const str = (v: unknown, n: number) => String(v ?? '').trim().slice(0, n);
  const { query } = await db();

  if (b?.action === 'region') {
    const country = countryOf(str(b.country, 4));
    if (country.code !== str(b.country, 4)) return json({ error: 'Choose a country.' }, 400);
    const timeZone = str(b.timeZone, 60) || country.zones[0];
    if (!validZone(timeZone)) return json({ error: 'Choose a time zone.' }, 400);
    const symbol = str(b.symbol, 6);
    await setSetting(query, ws, 'region', { country: country.code, timeZone, symbol: symbol && symbol.trim() !== country.symbol.trim() ? `${symbol}${/[A-Za-z]$/.test(symbol) ? ' ' : ''}` : '' });
    forgetRegion(ws);
    await loadRegion(ws, query);
    return json({ ok: true, app: regionForApp(ws) });
  }

  if (b?.action === 'payment') {
    const bank = (b.bank ?? {}) as Record<string, unknown>;
    const link = (b.link ?? {}) as Record<string, unknown>;
    const url = cleanLink(str(link.url, 300));
    if (url === null) return json({ error: 'The payment link must be a web link starting with https://' }, 400);
    await savePaymentSettings(query, ws, {
      bank: { accountName: str(bank.accountName, 100), bankName: str(bank.bankName, 100), accountNumber: str(bank.accountNumber, 40), bankCode: str(bank.bankCode, 40), note: str(bank.note, 300) },
      link: { url, label: url ? str(link.label, 30) : '' },
      upiButton: b.upiButton !== false,
    });
    return json({ ok: true, payment: await paymentSettings(query, ws) });
  }

  if (b?.action === 'tax') {
    const enabled = b.enabled === true;
    const name = str(b.name, 20) || 'Tax';
    const percent = Math.round(Number(b.percent) * 100) / 100;
    if (enabled && (!Number.isFinite(percent) || percent <= 0 || percent > 50)) return json({ error: 'Enter the tax % (more than 0, up to 50).' }, 400);
    const before = await taxSettings(query, ws);
    const today = todayIso(ws);
    // Switching on (again) starts from bills issued today; changing name / % keeps the start date.
    const since = enabled ? (before.enabled && before.since ? before.since : today) : '';
    await saveTaxSettings(query, ws, { enabled, name, percent: enabled ? percent : before.percent, since });
    const added = enabled ? await applyTax(ws, today) : 0;
    return json({ ok: true, added });
  }

  return json({ error: 'Unknown action.' }, 400);
}
