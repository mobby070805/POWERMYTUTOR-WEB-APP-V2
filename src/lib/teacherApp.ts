/** Teacher app access: one-time codes, sign-in matching and the invite message. */
import { phoneKey, todayISO } from './format';
import type { AppData, Center, Teacher, TeacherAccess } from './types';

/** A random 6-digit code. Used once to activate the app; the teacher then sets their own password. */
export function newAccessCode() {
  const n = new Uint32Array(1);
  crypto.getRandomValues(n);
  return String(100000 + (n[0] % 900000));
}

export function grantAccess(login: string): TeacherAccess {
  return { enabled: true, login: login.trim(), code: newAccessCode(), invitedAt: todayISO() };
}

export function isValidLogin(login: string) {
  const v = login.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) || phoneKey(v).length === 10;
}

/** Same login written differently (case, spaces, +91) still matches. */
export function sameLogin(a: string, b: string) {
  if (a.includes('@') || b.includes('@')) return a.trim().toLowerCase() === b.trim().toLowerCase();
  return phoneKey(a) === phoneKey(b) && phoneKey(a).length === 10;
}

export function findTeacherByLogin(data: AppData, login: string, code: string) {
  return data.teachers.find((t) => t.access?.enabled && sameLogin(t.access.login, login) && t.access.code === code.trim());
}

export function inviteText(t: Teacher, center: Center, appUrl: string) {
  if (!t.access) return '';
  return [
    `Hello ${t.name}, you can now take attendance for your batches at ${center.name} from your phone.`,
    `1. Open ${appUrl} in Chrome.`,
    `2. Sign in with ${t.access.login} and the one-time code ${t.access.code}.`,
    `3. Tap ⋮ → "Add to Home screen" to keep it like an app.`,
    'Please keep the code private.',
  ].join('\n');
}
