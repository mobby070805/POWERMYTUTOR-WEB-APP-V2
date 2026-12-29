/**
 * Country, money, time zone and phone format of an institute (server only).
 *
 * The Admin picks the institute's Country in the app (More → Country & payments). That sets the
 * currency, the time zone (what "today" and "8 PM" mean for reminders, attendance, late fees…) and the
 * phone code / number length. Institutes that never chose one are India (₹, India time, +91, 10 digits),
 * so every existing institute works exactly as before.
 *
 * Stored in app_settings: 'region' { country, timeZone, symbol }, 'payment' (bank details, pay link,
 * Pay-by-UPI button) and 'tax' (optional VAT / GST % added to bills, see appTax.ts).
 * App only: the website keeps showing ₹.
 */
import { type Query, db } from './db';

export interface Country {
  code: string;
  name: string;
  currency: string;
  symbol: string;
  dial: string;
  /** Time zones; the first is the default. */
  zones: string[];
  /** Phone number length without the country code (and without a leading 0). */
  digits: [number, number];
}

// prettier-ignore
export const COUNTRIES: Country[] = [
  { code: 'IN', name: 'India', currency: 'INR', symbol: '₹', dial: '91', zones: ['Asia/Kolkata'], digits: [10, 10] },
  { code: 'AE', name: 'United Arab Emirates', currency: 'AED', symbol: 'AED ', dial: '971', zones: ['Asia/Dubai'], digits: [8, 9] },
  { code: 'SA', name: 'Saudi Arabia', currency: 'SAR', symbol: 'SAR ', dial: '966', zones: ['Asia/Riyadh'], digits: [8, 9] },
  { code: 'QA', name: 'Qatar', currency: 'QAR', symbol: 'QAR ', dial: '974', zones: ['Asia/Qatar'], digits: [8, 8] },
  { code: 'OM', name: 'Oman', currency: 'OMR', symbol: 'OMR ', dial: '968', zones: ['Asia/Muscat'], digits: [8, 8] },
  { code: 'KW', name: 'Kuwait', currency: 'KWD', symbol: 'KWD ', dial: '965', zones: ['Asia/Kuwait'], digits: [8, 8] },
  { code: 'BH', name: 'Bahrain', currency: 'BHD', symbol: 'BHD ', dial: '973', zones: ['Asia/Bahrain'], digits: [8, 8] },
  { code: 'GB', name: 'United Kingdom', currency: 'GBP', symbol: '£', dial: '44', zones: ['Europe/London'], digits: [9, 10] },
  { code: 'IE', name: 'Ireland', currency: 'EUR', symbol: '€', dial: '353', zones: ['Europe/Dublin'], digits: [7, 9] },
  { code: 'US', name: 'United States', currency: 'USD', symbol: '$', dial: '1', zones: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Phoenix', 'America/Los_Angeles', 'America/Anchorage', 'Pacific/Honolulu'], digits: [10, 10] },
  { code: 'CA', name: 'Canada', currency: 'CAD', symbol: 'CA$', dial: '1', zones: ['America/Toronto', 'America/Halifax', 'America/St_Johns', 'America/Winnipeg', 'America/Regina', 'America/Edmonton', 'America/Vancouver'], digits: [10, 10] },
  { code: 'AU', name: 'Australia', currency: 'AUD', symbol: 'A$', dial: '61', zones: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Adelaide', 'Australia/Darwin', 'Australia/Perth', 'Australia/Hobart'], digits: [9, 9] },
  { code: 'NZ', name: 'New Zealand', currency: 'NZD', symbol: 'NZ$', dial: '64', zones: ['Pacific/Auckland'], digits: [8, 10] },
  { code: 'SG', name: 'Singapore', currency: 'SGD', symbol: 'S$', dial: '65', zones: ['Asia/Singapore'], digits: [8, 8] },
  { code: 'MY', name: 'Malaysia', currency: 'MYR', symbol: 'RM ', dial: '60', zones: ['Asia/Kuala_Lumpur'], digits: [9, 10] },
  { code: 'LK', name: 'Sri Lanka', currency: 'LKR', symbol: 'Rs ', dial: '94', zones: ['Asia/Colombo'], digits: [9, 9] },
  { code: 'NP', name: 'Nepal', currency: 'NPR', symbol: 'Rs ', dial: '977', zones: ['Asia/Kathmandu'], digits: [8, 10] },
  { code: 'BD', name: 'Bangladesh', currency: 'BDT', symbol: '৳', dial: '880', zones: ['Asia/Dhaka'], digits: [10, 10] },
  { code: 'PK', name: 'Pakistan', currency: 'PKR', symbol: 'Rs ', dial: '92', zones: ['Asia/Karachi'], digits: [10, 10] },
  { code: 'BT', name: 'Bhutan', currency: 'BTN', symbol: 'Nu ', dial: '975', zones: ['Asia/Thimphu'], digits: [7, 8] },
  { code: 'MV', name: 'Maldives', currency: 'MVR', symbol: 'MVR ', dial: '960', zones: ['Indian/Maldives'], digits: [7, 7] },
  { code: 'MU', name: 'Mauritius', currency: 'MUR', symbol: 'Rs ', dial: '230', zones: ['Indian/Mauritius'], digits: [7, 8] },
  { code: 'SC', name: 'Seychelles', currency: 'SCR', symbol: 'SR ', dial: '248', zones: ['Indian/Mahe'], digits: [7, 7] },
  { code: 'ZA', name: 'South Africa', currency: 'ZAR', symbol: 'R ', dial: '27', zones: ['Africa/Johannesburg'], digits: [9, 9] },
  { code: 'KE', name: 'Kenya', currency: 'KES', symbol: 'KSh ', dial: '254', zones: ['Africa/Nairobi'], digits: [9, 9] },
  { code: 'UG', name: 'Uganda', currency: 'UGX', symbol: 'USh ', dial: '256', zones: ['Africa/Kampala'], digits: [9, 9] },
  { code: 'TZ', name: 'Tanzania', currency: 'TZS', symbol: 'TSh ', dial: '255', zones: ['Africa/Dar_es_Salaam'], digits: [9, 9] },
  { code: 'RW', name: 'Rwanda', currency: 'RWF', symbol: 'FRw ', dial: '250', zones: ['Africa/Kigali'], digits: [9, 9] },
  { code: 'ET', name: 'Ethiopia', currency: 'ETB', symbol: 'Br ', dial: '251', zones: ['Africa/Addis_Ababa'], digits: [9, 9] },
  { code: 'ZM', name: 'Zambia', currency: 'ZMW', symbol: 'K ', dial: '260', zones: ['Africa/Lusaka'], digits: [9, 9] },
  { code: 'NG', name: 'Nigeria', currency: 'NGN', symbol: '₦', dial: '234', zones: ['Africa/Lagos'], digits: [10, 10] },
  { code: 'GH', name: 'Ghana', currency: 'GHS', symbol: 'GH₵', dial: '233', zones: ['Africa/Accra'], digits: [9, 9] },
  { code: 'EG', name: 'Egypt', currency: 'EGP', symbol: 'E£', dial: '20', zones: ['Africa/Cairo'], digits: [9, 10] },
  { code: 'JO', name: 'Jordan', currency: 'JOD', symbol: 'JOD ', dial: '962', zones: ['Asia/Amman'], digits: [8, 9] },
  { code: 'TR', name: 'Turkey', currency: 'TRY', symbol: '₺', dial: '90', zones: ['Europe/Istanbul'], digits: [10, 10] },
  { code: 'DE', name: 'Germany', currency: 'EUR', symbol: '€', dial: '49', zones: ['Europe/Berlin'], digits: [9, 11] },
  { code: 'FR', name: 'France', currency: 'EUR', symbol: '€', dial: '33', zones: ['Europe/Paris'], digits: [9, 9] },
  { code: 'NL', name: 'Netherlands', currency: 'EUR', symbol: '€', dial: '31', zones: ['Europe/Amsterdam'], digits: [9, 9] },
  { code: 'BE', name: 'Belgium', currency: 'EUR', symbol: '€', dial: '32', zones: ['Europe/Brussels'], digits: [8, 9] },
  { code: 'ES', name: 'Spain', currency: 'EUR', symbol: '€', dial: '34', zones: ['Europe/Madrid'], digits: [9, 9] },
  { code: 'PT', name: 'Portugal', currency: 'EUR', symbol: '€', dial: '351', zones: ['Europe/Lisbon'], digits: [9, 9] },
  { code: 'IT', name: 'Italy', currency: 'EUR', symbol: '€', dial: '39', zones: ['Europe/Rome'], digits: [9, 11] },
  { code: 'AT', name: 'Austria', currency: 'EUR', symbol: '€', dial: '43', zones: ['Europe/Vienna'], digits: [9, 12] },
  { code: 'CH', name: 'Switzerland', currency: 'CHF', symbol: 'CHF ', dial: '41', zones: ['Europe/Zurich'], digits: [9, 9] },
  { code: 'SE', name: 'Sweden', currency: 'SEK', symbol: 'kr ', dial: '46', zones: ['Europe/Stockholm'], digits: [7, 10] },
  { code: 'NO', name: 'Norway', currency: 'NOK', symbol: 'kr ', dial: '47', zones: ['Europe/Oslo'], digits: [8, 8] },
  { code: 'DK', name: 'Denmark', currency: 'DKK', symbol: 'kr ', dial: '45', zones: ['Europe/Copenhagen'], digits: [8, 8] },
  { code: 'FI', name: 'Finland', currency: 'EUR', symbol: '€', dial: '358', zones: ['Europe/Helsinki'], digits: [6, 10] },
  { code: 'PL', name: 'Poland', currency: 'PLN', symbol: 'zł ', dial: '48', zones: ['Europe/Warsaw'], digits: [9, 9] },
  { code: 'JP', name: 'Japan', currency: 'JPY', symbol: '¥', dial: '81', zones: ['Asia/Tokyo'], digits: [9, 10] },
  { code: 'KR', name: 'South Korea', currency: 'KRW', symbol: '₩', dial: '82', zones: ['Asia/Seoul'], digits: [9, 10] },
  { code: 'CN', name: 'China', currency: 'CNY', symbol: '¥', dial: '86', zones: ['Asia/Shanghai'], digits: [11, 11] },
  { code: 'HK', name: 'Hong Kong', currency: 'HKD', symbol: 'HK$', dial: '852', zones: ['Asia/Hong_Kong'], digits: [8, 8] },
  { code: 'TH', name: 'Thailand', currency: 'THB', symbol: '฿', dial: '66', zones: ['Asia/Bangkok'], digits: [9, 9] },
  { code: 'ID', name: 'Indonesia', currency: 'IDR', symbol: 'Rp ', dial: '62', zones: ['Asia/Jakarta', 'Asia/Makassar', 'Asia/Jayapura'], digits: [9, 12] },
  { code: 'PH', name: 'Philippines', currency: 'PHP', symbol: '₱', dial: '63', zones: ['Asia/Manila'], digits: [10, 10] },
  { code: 'VN', name: 'Vietnam', currency: 'VND', symbol: '₫', dial: '84', zones: ['Asia/Ho_Chi_Minh'], digits: [9, 10] },
  { code: 'MM', name: 'Myanmar', currency: 'MMK', symbol: 'K ', dial: '95', zones: ['Asia/Yangon'], digits: [8, 10] },
  { code: 'BN', name: 'Brunei', currency: 'BND', symbol: 'B$', dial: '673', zones: ['Asia/Brunei'], digits: [7, 7] },
  { code: 'FJ', name: 'Fiji', currency: 'FJD', symbol: 'FJ$', dial: '679', zones: ['Pacific/Fiji'], digits: [7, 7] },
  { code: 'BR', name: 'Brazil', currency: 'BRL', symbol: 'R$', dial: '55', zones: ['America/Sao_Paulo', 'America/Manaus', 'America/Fortaleza'], digits: [10, 11] },
  { code: 'MX', name: 'Mexico', currency: 'MXN', symbol: 'MX$', dial: '52', zones: ['America/Mexico_City', 'America/Tijuana', 'America/Cancun'], digits: [10, 10] },
  { code: 'AR', name: 'Argentina', currency: 'ARS', symbol: 'AR$', dial: '54', zones: ['America/Argentina/Buenos_Aires'], digits: [10, 11] },
  { code: 'CL', name: 'Chile', currency: 'CLP', symbol: 'CLP$', dial: '56', zones: ['America/Santiago'], digits: [9, 9] },
  { code: 'CO', name: 'Colombia', currency: 'COP', symbol: 'COL$', dial: '57', zones: ['America/Bogota'], digits: [10, 10] },
  { code: 'PE', name: 'Peru', currency: 'PEN', symbol: 'S/ ', dial: '51', zones: ['America/Lima'], digits: [9, 9] },
];

/** Currencies without decimals (and with 3). Everything else shows 2. */
const NO_DECIMALS = new Set(['JPY', 'KRW', 'VND', 'IDR', 'UGX', 'RWF', 'CLP']);
const THREE_DECIMALS = new Set(['KWD', 'BHD', 'OMR', 'JOD']);
export const decimalsOf = (currency: string) => (NO_DECIMALS.has(currency) ? 0 : THREE_DECIMALS.has(currency) ? 3 : 2);

export const INDIA = COUNTRIES[0];
export const countryOf = (code: string | undefined) => COUNTRIES.find((c) => c.code === code) ?? INDIA;

export interface RegionSetting { country: string; timeZone: string; symbol: string }
export interface Region { country: Country; timeZone: string; symbol: string }

const parse = <T>(d: unknown) => (typeof d === 'string' ? JSON.parse(d) : d) as T;

/** A valid IANA time zone name (Node knows them all). */
export function validZone(tz: string) {
  try {
    new Intl.DateTimeFormat('en-GB', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

function toRegion(s: Partial<RegionSetting> | null): Region {
  const country = countryOf(s?.country);
  const timeZone = s?.timeZone && validZone(s.timeZone) ? s.timeZone : country.zones[0];
  const symbol = (s?.symbol ?? '').trim() ? String(s?.symbol) : country.symbol;
  return { country, timeZone, symbol };
}

// Remembered per institute for a minute, so the many "today" checks need no database call.
const CACHE_MS = 60_000;
const g = globalThis as unknown as { __pmtRegions?: Map<string, { r: Region; at: number }> };
const cache = (g.__pmtRegions ??= new Map());

/** Reads the institute's region into memory (done when someone signs in to any app screen). */
export async function loadRegion(ws: string, q?: Query): Promise<Region> {
  const hit = cache.get(ws);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.r;
  const query = q ?? (await db()).query;
  const { rows } = await query<{ value: unknown }>(`select value from app_settings where workspace_id = $1 and key = 'region'`, [ws]);
  const r = toRegion(rows[0] ? parse<RegionSetting>(rows[0].value) : null);
  cache.set(ws, { r, at: Date.now() });
  return r;
}

/** The institute's region from memory (India until loaded / never chosen). */
export const regionOf = (ws?: string | null): Region => (ws && cache.get(ws)?.r) || toRegion(null);

export function forgetRegion(ws: string) {
  cache.delete(ws);
}

// ── Time ───────────────────────────────────────────────────────────────────────────────

/** Local date and time in a time zone: { date: 'YYYY-MM-DD', hhmm: 'HH:MM' }. */
export function nowIn(timeZone: string, at = Date.now()) {
  const parts = new Intl.DateTimeFormat('en-GB', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date(at));
  const p = (t: string) => parts.find((x) => x.type === t)?.value ?? '00';
  return { date: `${p('year')}-${p('month')}-${p('day')}`, hhmm: `${p('hour')}:${p('minute')}` };
}

/** Minutes ahead of UTC right now in a time zone (India +330; London 0 or +60 with summer time). */
export function offsetMinutes(timeZone: string, at = Date.now()) {
  const { date, hhmm } = nowIn(timeZone, at);
  const local = Date.parse(`${date}T${hhmm}:00Z`);
  return Math.round((local - Math.floor(at / 60_000) * 60_000) / 60_000);
}

/** The institute's now: { date, hhmm }. */
export const localNow = (ws?: string | null) => nowIn(regionOf(ws).timeZone);
/** The institute's today ('YYYY-MM-DD'). */
export const localToday = (ws?: string | null) => localNow(ws).date;

// ── Money and phone ────────────────────────────────────────────────────────────────────

/** "₹1,23,456" in India, "AED 1,234", "£1,234.50" elsewhere (whole amounts without decimals). */
export function moneyText(ws: string | null | undefined, n: number) {
  const r = regionOf(ws);
  const dec = decimalsOf(r.country.currency);
  const v = Math.round(Number(n || 0) * 10 ** dec) / 10 ** dec;
  const whole = Number.isInteger(v);
  const s = v.toLocaleString(r.country.code === 'IN' ? 'en-IN' : 'en-US', { minimumFractionDigits: whole ? 0 : dec, maximumFractionDigits: dec });
  return `${r.symbol}${s}`;
}

/** The number without country code or leading 0, e.g. '+971 50 123 4567' → '501234567'. */
export function nationalDigits(phone: string, c: Country) {
  let d = String(phone ?? '').replace(/\D/g, '');
  if (d.length > c.digits[1] && d.startsWith(c.dial)) d = d.slice(c.dial.length);
  if (d.length > c.digits[1] && d.startsWith('00' + c.dial)) d = d.slice(c.dial.length + 2);
  if (d.length > c.digits[0] && d.startsWith('0')) d = d.slice(1);
  return d;
}

/** A teacher's login: their mobile number without country code or leading 0 (India: the 10 digits, as before). */
export function teacherLogin(ws: string, raw: string) {
  const d = nationalDigits(raw, regionOf(ws).country);
  return d || raw.trim();
}

/** null when the number fits the institute's country, else the error to show. */
export function phoneProblem(ws: string, phone: string, who = 'mobile') {
  const c = regionOf(ws).country;
  const n = nationalDigits(phone, c).length;
  if (n >= c.digits[0] && n <= c.digits[1]) return null;
  const len = c.digits[0] === c.digits[1] ? `${c.digits[0]}-digit` : `${c.digits[0]}–${c.digits[1]} digit`;
  return `Enter a ${len} ${who} number.`;
}

/** What the app shows and uses for this institute (sent to the phone with the sign-in). */
export function regionForApp(ws: string) {
  const r = regionOf(ws);
  return {
    country: r.country.code,
    countryName: r.country.name,
    currency: r.country.currency,
    symbol: r.symbol,
    decimals: decimalsOf(r.country.currency),
    dial: r.country.dial,
    phoneDigits: r.country.digits,
    timeZone: r.timeZone,
    offsetMin: offsetMinutes(r.timeZone),
    india: r.country.code === 'IN',
  };
}
