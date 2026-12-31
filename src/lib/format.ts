import { US_LETTERS, dayMonth, formatMoney, isUS, region, schoolBands, usLetter } from './region';
import type { GradingScale } from './types';

export function uid(prefix: string) {
  return `${prefix}-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
}

export function todayISO(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Local date-time like 2026-10-02T15:48:09 — local, so the date part matches the user's calendar. */
export function nowISO(d = new Date()) {
  const t = [d.getHours(), d.getMinutes(), d.getSeconds()].map((n) => String(n).padStart(2, '0')).join(':');
  return `${todayISO(d)}T${t}`;
}

export function addDays(iso: string, days: number) {
  const d = parseISO(iso);
  d.setDate(d.getDate() + days);
  return todayISO(d);
}

export function parseISO(iso: string) {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function daysBetween(fromISO: string, toISO: string) {
  return Math.round((parseISO(toISO).getTime() - parseISO(fromISO).getTime()) / 86_400_000);
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

export function formatDate(iso: string, opts: { year?: boolean; weekday?: boolean } = {}) {
  if (!iso) return '—';
  const d = parseISO(iso);
  const withYear = dayMonth(d.getDate(), MONTHS[d.getMonth()], opts.year === false ? undefined : d.getFullYear());
  return opts.weekday ? `${WEEKDAYS[d.getDay()]}, ${withYear}` : withYear;
}

export function formatShortDate(iso: string) {
  return formatDate(iso, { year: false });
}

export function relativeDay(iso: string, today = todayISO()) {
  const diff = daysBetween(today, iso);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  if (diff > 1 && diff < 7) return `In ${diff} days`;
  if (diff < -1 && diff > -7) return `${-diff} days ago`;
  return formatDate(iso, { year: false });
}

/** First day of an academic session label like "2026–27" (sessions run June → May). */
export function academicYearStart(year: string) {
  const y = /^(\d{4})/.exec(year)?.[1];
  return y ? `${y}-06-01` : todayISO();
}

/** Indian academic sessions run June → May. */
export function academicYearFor(iso: string) {
  const d = parseISO(iso);
  const start = d.getMonth() >= 5 ? d.getFullYear() : d.getFullYear() - 1;
  return `${start}–${String((start + 1) % 100).padStart(2, '0')}`;
}

export function formatTime(hhmm: string) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hr = h % 12 === 0 ? 12 : h % 12;
  return `${hr}:${String(m).padStart(2, '0')} ${suffix}`;
}

export const WEEKDAY_SHORT = WEEKDAYS;
/** Monday-first order for pickers. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];

/** [1,2,3,4,5] → "Mon – Fri"; [1,3,5] → "Mon, Wed, Fri"; [6,0] → "Sat, Sun". */
export function daysLabel(weekdays: number[]) {
  const days = WEEK_ORDER.filter((d) => weekdays.includes(d));
  if (!days.length) return 'No days set';
  if (days.length === 7) return 'Every day';
  const idx = days.map((d) => WEEK_ORDER.indexOf(d));
  const run = idx.every((v, i) => i === 0 || v === idx[i - 1] + 1);
  if (run && days.length >= 3) return `${WEEKDAYS[days[0]]} – ${WEEKDAYS[days[days.length - 1]]}`;
  return days.map((d) => WEEKDAYS[d]).join(', ');
}

/** Reads labels like "Mon – Fri", "Tue, Thu, Sat" or "Sat, Sun" back into weekday numbers. */
export function parseDaysLabel(label: string): number[] {
  const found = (label.match(/sun|mon|tue|wed|thu|fri|sat/gi) ?? []).map((w) =>
    WEEKDAYS.findIndex((d) => d.toLowerCase() === w.toLowerCase()),
  );
  if (found.length === 2 && /[–-]/.test(label)) {
    const a = WEEK_ORDER.indexOf(found[0]);
    const b = WEEK_ORDER.indexOf(found[1]);
    if (a >= 0 && b > a) return WEEK_ORDER.slice(a, b + 1);
  }
  return found.length ? Array.from(new Set(found)) : [1, 2, 3, 4, 5];
}

export function weekdayOf(iso: string) {
  return parseISO(iso).getDay();
}

export function formatRupees(n: number) {
  // The academy's own money: ₹ exactly as before in India; $, AED, £… elsewhere.
  const r = region();
  if (r.india && r.symbol === '₹') return `${n < 0 ? '-' : ''}₹${Math.abs(n).toLocaleString('en-IN')}`;
  return formatMoney(n);
}

/** Last 10 digits of a phone number — how parents are matched at sign-in. */
export function phoneKey(phone: string) {
  return phone.replace(/\D/g, '').slice(-10);
}

export function pct(value: number | null | undefined, digits = 1) {
  if (value === null || value === undefined || Number.isNaN(value)) return '—';
  return `${value.toFixed(digits).replace(/\.0$/, '')}%`;
}

/** Roll numbers are strings like "07" or "12A" — compare them the way a person would. */
export function compareRoll(a: string, b: string) {
  return a.localeCompare(b, undefined, { numeric: true });
}

export function round1(n: number) {
  return Math.round(n * 10) / 10;
}

export function mean(values: number[]) {
  if (!values.length) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

export function initials(name: string) {
  const cleaned = name.replace(/^(mr|mrs|ms|dr)\.?\s+/i, '');
  const parts = cleaned.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? '') + (parts.length > 1 ? parts[parts.length - 1][0] : '')).toUpperCase() || '?';
}

export function firstName(name: string) {
  const cleaned = name.replace(/^(mr|mrs|ms|dr)\.?\s+/i, '').replace(/^[A-Z]\.\s*/, '');
  return cleaned.split(/\s+/)[0] || name;
}

export function article(word: string) {
  return /^[aeiou]/i.test(word) || /^[AEFHILMNORSX][A-Z0-9]/.test(word) ? 'an' : 'a';
}

export function plural(n: number, word: string, pluralWord = `${word}s`) {
  return `${n} ${n === 1 ? word : pluralWord}`;
}

export function gradeFor(percent: number, scale: GradingScale) {
  // United States: the usual A–F with + and − (A 90–100 … F below 60).
  if (isUS()) return usLetter(percent);
  // A school: its own bands, the same as the report card (A … E).
  const sb = schoolBands();
  if (sb) return percent >= sb.A ? 'A' : percent >= sb.B ? 'B' : percent >= sb.C ? 'C' : percent >= sb.D ? 'D' : 'E';
  if (percent >= scale.aPlus) return 'A+';
  if (percent >= scale.a) return 'A';
  if (percent >= scale.bPlus) return 'B+';
  if (percent >= scale.b) return 'B';
  if (percent >= scale.c) return 'C';
  return 'D';
}

export const GRADES = ['A+', 'A', 'B+', 'B', 'C', 'D'] as const;

/** The grades charts and counts use: A+ … D, or in the US A, B, C, D, F (a B+ counts as B). */
export const gradeList = (): string[] => (isUS() ? US_LETTERS : schoolBands() ? ['A', 'B', 'C', 'D', 'E'] : [...GRADES]);
export const gradeBucket = (percent: number, scale: GradingScale) => (isUS() ? usLetter(percent)[0] : gradeFor(percent, scale));

export function greeting(d = new Date()) {
  const h = d.getHours();
  if (h < 12) return 'Good morning';
  if (h < 17) return 'Good afternoon';
  return 'Good evening';
}

/** Digits only, with India's country code added to 10-digit numbers — for wa.me links. */
export function whatsappNumber(phone: string) {
  const digits = phone.replace(/\D/g, '');
  return digits.length === 10 ? `91${digits}` : digits;
}

export function csvEscape(v: string | number | null | undefined) {
  const s = v === null || v === undefined ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function downloadFile(filename: string, content: string, type = 'text/csv;charset=utf-8') {
  // A BOM makes Excel read UTF-8 CSVs correctly (names, ₹, en dashes).
  const blob = new Blob([type.startsWith('text/csv') ? `\uFEFF${content}` : content], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function slugify(s: string) {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');
}

/** A student's photo URL (cached forever per version), or undefined when they have none. */
export function photoUrl(s: { id: string; photo?: string }) {
  return s.photo ? `/api/photos/${encodeURIComponent(s.id)}?v=${encodeURIComponent(s.photo)}` : undefined;
}
