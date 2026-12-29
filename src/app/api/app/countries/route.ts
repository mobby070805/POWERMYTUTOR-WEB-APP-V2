import { json } from '@/lib/server/auth';
import { COUNTRIES } from '@/lib/server/appRegion';

export const dynamic = 'force-dynamic';

/** The countries an academy can choose (sign-up form; no sign-in needed). */
export async function GET() {
  return json({ countries: COUNTRIES.map((c) => ({ code: c.code, name: c.name, currency: c.currency, symbol: c.symbol, dial: c.dial, zones: c.zones })) });
}
