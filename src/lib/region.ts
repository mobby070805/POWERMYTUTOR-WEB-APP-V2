/**
 * The institute's country: money symbol, its clock (time zone) and phone format. Comes with the sign-in
 * (/api/app/auth/me → region) and is kept here for the whole app (same file as the phone app). India (₹, India time, +91, 10 digits)
 * until the server says otherwise, so Indian institutes look exactly as before.
 */
export interface Region {
  country: string;
  countryName: string;
  currency: string;
  symbol: string;
  decimals: number;
  dial: string;
  phoneDigits: [number, number];
  timeZone: string;
  /** Minutes ahead of UTC (India 330). */
  offsetMin: number;
  india: boolean;
}

export const INDIA: Region = {
  country: 'IN', countryName: 'India', currency: 'INR', symbol: '₹', decimals: 2, dial: '91', phoneDigits: [10, 10], timeZone: 'Asia/Kolkata', offsetMin: 330, india: true,
};

let R: Region = INDIA;

export function setRegion(r: Region | null | undefined) {
  R = r ? { ...INDIA, ...r } : INDIA;
}
export const region = () => R;

/** A school's own grade bands (A 90+, B 75+…), so the Admin website grades like the report card. Null for other academies. */
export type SchoolBands = { A: number; B: number; C: number; D: number };
let SB: SchoolBands | null = null;
export function setSchoolBands(b: SchoolBands | null | undefined) {
  SB = b ?? null;
}
export const schoolBands = () => SB;

// ── Money ─────────────────────────────────────────────────────────────────────────────

function grouped(v: number, decimals: number) {
  return v.toLocaleString(R.india ? 'en-IN' : 'en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

/** "₹1,200" / "AED 1,200" / "£1,200.50": whole amounts without decimals. */
export function formatMoney(n: number): string {
  // A loss shows as -₹22,500, not ₹-22,500.
  if (Number(n) < 0) return `-${formatMoney(-Number(n))}`;
  // India: exactly as before (whole rupees).
  if (R.india && R.symbol === '₹') return `₹${Math.round(Number(n || 0)).toLocaleString('en-IN')}`;
  const f = 10 ** R.decimals;
  const v = Math.round(Number(n || 0) * f) / f;
  return `${R.symbol}${grouped(v, Number.isInteger(v) ? 0 : R.decimals)}`;
}

/** Always with decimals, for invoices and receipts: "₹1,200.00". */
export function formatMoneyExact(n: number): string {
  if (Number(n) < 0) return `-${formatMoneyExact(-Number(n))}`;
  const f = 10 ** R.decimals;
  return `${R.symbol}${grouped(Math.round(Number(n || 0) * f) / f, R.decimals)}`;
}

/** For field labels: "Amount (₹)", "Amount (AED)". */
export const currencyLabel = () => R.symbol.trim();

// ── The institute's clock ─────────────────────────────────────────────────────────────

/** The institute's time now: { date: 'YYYY-MM-DD', hhmm: 'HH:MM' }. */
export function localNow() {
  const d = new Date(Date.now() + R.offsetMin * 60_000).toISOString();
  return { date: d.slice(0, 10), hhmm: d.slice(11, 16) };
}

/** The institute's date of a moment (ISO time) → 'YYYY-MM-DD'. */
export const localDay = (iso: string) => {
  // A plain day ('2026-12-31') is already a day; a bad value stays as it was.
  const t = new Date(iso).getTime();
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) || !Number.isFinite(t) ? iso.slice(0, 10) : new Date(t + R.offsetMin * 60_000).toISOString().slice(0, 10);
};

/** The institute's clock time of a moment → '9:05 AM'. */
export function localClock(iso: string) {
  const [h, m] = new Date(new Date(iso).getTime() + R.offsetMin * 60_000).toISOString().slice(11, 16).split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

// ── Phone numbers ─────────────────────────────────────────────────────────────────────

/** The number without country code or leading 0. */
export function nationalDigits(phone: string) {
  let d = String(phone ?? '').replace(/\D/g, '');
  const [min, max] = R.phoneDigits;
  if (d.length > max && d.startsWith(R.dial)) d = d.slice(R.dial.length);
  if (d.length > max && d.startsWith('00' + R.dial)) d = d.slice(R.dial.length + 2);
  if (d.length > min && d.startsWith('0')) d = d.slice(1);
  return d;
}

/** null when the number fits the institute's country, else the message to show. */
export function phoneProblem(phone: string, who = 'mobile') {
  const n = nationalDigits(phone).length;
  const [min, max] = R.phoneDigits;
  if (n >= min && n <= max) return null;
  return `Enter a ${min === max ? `${min}-digit` : `${min}–${max} digit`} ${who} number.`;
}

/** "10-digit mobile" / "Mobile (9 digits)" for placeholders. */
export const mobileHint = () => (R.india ? '10-digit mobile' : `Mobile number (+${R.dial})`);

/** International digits for WhatsApp links: country code + number. */
export function intlDigits(phone: string) {
  const raw = String(phone ?? '').trim();
  const d = nationalDigits(raw);
  const [min, max] = R.phoneDigits;
  if (d.length >= min && d.length <= max) return `${R.dial}${d}`;
  return raw.replace(/\D/g, '');
}

// ── United States: letter grades (A–F with + and −, GPA on the 4.0 scale), dates and words ──────────
// The usual US school scale. India and every other country keep their own grades, dates and words.

export const isUS = () => R.country === 'US';

const US_SCALE: [number, string, number][] = [
  [97, 'A+', 4.0], [93, 'A', 4.0], [90, 'A-', 3.7],
  [87, 'B+', 3.3], [83, 'B', 3.0], [80, 'B-', 2.7],
  [77, 'C+', 2.3], [73, 'C', 2.0], [70, 'C-', 1.7],
  [67, 'D+', 1.3], [63, 'D', 1.0], [60, 'D-', 0.7],
  [0, 'F', 0],
];

/** 95 → "A", 91 → "A-", 58 → "F". */
export function usLetter(percent: number) {
  for (const [min, g] of US_SCALE) if (percent >= min) return g;
  return 'F';
}

/** Grade points (4.0 scale) for one percent. */
export function usPoints(percent: number) {
  for (const [min, , pts] of US_SCALE) if (percent >= min) return pts;
  return 0;
}

/** GPA from one percent per subject: average of the grade points, e.g. 3.45. Null when there are none. */
export function usGpa(percents: number[]) {
  const ok = percents.filter((p) => Number.isFinite(p));
  if (!ok.length) return null;
  return Math.round((ok.reduce((a, p) => a + usPoints(p), 0) / ok.length) * 100) / 100;
}

/** The five letters, for counts and charts: "B+" counts as B. */
export const US_LETTERS = ['A', 'B', 'C', 'D', 'F'];

export const US_SCALE_NOTE = 'A 90–100 · B 80–89 · C 70–79 · D 60–69 · F below 60, with + and − (e.g. A− 90–92, B+ 87–89). GPA on the 4.0 scale.';

const WORDS_DEFAULT = { marks: 'Marks', mark: 'Mark', fees: 'Fees', fee: 'Fee', classTeacher: 'Class teacher', mobile: 'Mobile' };
const WORDS_US = { marks: 'Grades', mark: 'Grade', fees: 'Tuition', fee: 'Tuition', classTeacher: 'Homeroom teacher', mobile: 'Cell phone' };

/** The academy's words: "Grades", "Tuition", "Homeroom teacher", "Cell phone" in the US; "Marks", "Fees"… elsewhere. */
export const words = () => (isUS() ? WORDS_US : WORDS_DEFAULT);

/** "16 Dec 2026" / "16 Dec"; in the US "Dec 16, 2026" / "Dec 16". */
export function dayMonth(day: number, month: string, year?: number | string) {
  if (isUS()) return year === undefined || year === '' ? `${month} ${day}` : `${month} ${day}, ${year}`;
  return year === undefined || year === '' ? `${day} ${month}` : `${day} ${month} ${year}`;
}
