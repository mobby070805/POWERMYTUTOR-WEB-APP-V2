'use client';

/**
 * The web app's door to the features it shares with the phone app (expenses, salaries, homework,
 * leave…). Those live in the app API (/api/app/*), which accepts the website's own sign-in cookie
 * for the Admin, so both apps read and write exactly the same data.
 */
import { useEffect, useState } from 'react';
import { setRegion, setSchoolBands, type Region, type SchoolBands } from './region';
import { wordsFor } from './activities';

/** The server's messages are shared with the phone app; on the website there is no pull-down. */
const webText = (e?: string) => e?.replace(/Pull down to refresh/g, 'Refresh the page');

export class AppApiError extends Error {
  constructor(message: string, public status: number, public gate?: string) {
    super(message);
  }
}

export async function appApi<T = unknown>(path: string, opts: { method?: 'GET' | 'POST' | 'PATCH' | 'DELETE'; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: opts.body !== undefined ? { 'Content-Type': 'application/json' } : undefined,
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; gate?: string };
  if (!res.ok) throw new AppApiError(webText(data.error) || 'Something went wrong. Please try again.', res.status, data.gate);
  return data as T;
}

export interface AppMe {
  role: 'owner' | 'teacher' | 'family';
  name: string;
  login: string;
  institute: { id: string; name: string };
  region: Region;
}

let cached: AppMe | null = null;

/** Who is signed in, and the academy's country (money, time zone, phone format) for formatting. */
export function useAppMe() {
  const [me, setMe] = useState<AppMe | null>(cached);
  const [error, setError] = useState('');
  useEffect(() => {
    if (cached) return;
    appApi<AppMe>('/api/app/auth/me')
      .then((m) => {
        setRegion(m.region);
        cached = m;
        setMe(m);
      })
      .catch((e) => setError((e as Error).message));
  }, []);
  return { me, error };
}

/** Call after changing the country, so money and dates use the new one. */
export function forgetAppMe() {
  cached = null;
}

/** The pieces of /api/app/owner/data the web pages use (same data the phone app's Admin screens get). */
export interface OwnerData {
  today: string;
  institute: { id: string; name: string; code: string };
  branding: { logoUrl: string | null; website: string; signatory: string; address: string; phone: string; email: string } | null;
  collections: { teachers: { id: string; name: string; phone?: string }[]; [k: string]: unknown[] };
  [k: string]: unknown;
}

/** Loads the Admin's academy data (teachers, letterhead, settings) for the shared pages. */
export function useOwnerData() {
  const { me, error: meError } = useAppMe();
  const [data, setData] = useState<OwnerData | null>(null);
  const [error, setError] = useState('');
  const reload = () => appApi<OwnerData>('/api/app/owner/data').then(setData).catch((e) => setError((e as Error).message));
  useEffect(() => {
    if (me) reload();
  }, [me]);
  return { me, data, error: meError || error, reload };
}

let schoolCached: boolean | null = null;

/** Is this academy a school? (Sports teams are for schools only, as in the phone app.) */
export function useIsSchool() {
  const [v, setV] = useState<boolean>(schoolCached ?? false);
  useEffect(() => {
    if (schoolCached !== null) return;
    appApi<{ academy: { activities: string[] } }>('/api/app/owner/academy')
      .then((r) => {
        schoolCached = r.academy.activities.includes('school');
        setV(schoolCached);
      })
      .catch(() => undefined);
  }, []);
  return v;
}

const REGION_KEY = 'pmt_region';
const BANDS_KEY = 'pmt_bands';

/**
 * For the whole Admin website: the academy's country (money, dates, US grades and words), remembered
 * in this browser so pages show it straight away, then checked with the server. Returns a number that
 * changes when the country changed, so the pages can draw again.
 */
export function useWebRegion() {
  const [version, setVersion] = useState(() => {
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem(REGION_KEY) : null;
      if (saved) setRegion(JSON.parse(saved) as Region);
      const bands = typeof window !== 'undefined' ? window.localStorage.getItem(BANDS_KEY) : null;
      if (bands) setSchoolBands(JSON.parse(bands) as SchoolBands);
    } catch {
      // Nothing saved: India until the server answers.
    }
    return 0;
  });
  useEffect(() => {
    appApi<AppMe>('/api/app/auth/me')
      .then((m) => {
        const next = JSON.stringify(m.region ?? null);
        const before = window.localStorage.getItem(REGION_KEY);
        setRegion(m.region);
        cached = m;
        if (next !== before) {
          window.localStorage.setItem(REGION_KEY, next);
          setVersion((v) => v + 1);
        }
      })
      .catch(() => undefined);
    // A school grades with its own bands (same as the report card).
    appApi<{ school: { gradeBands: SchoolBands } | null }>('/api/app/owner/school')
      .then((r) => {
        const b = r.school?.gradeBands ?? null;
        const next = JSON.stringify(b);
        setSchoolBands(b);
        if (next !== (window.localStorage.getItem(BANDS_KEY) ?? 'null')) {
          if (b) window.localStorage.setItem(BANDS_KEY, next);
          else window.localStorage.removeItem(BANDS_KEY);
          setVersion((v) => v + 1);
        }
      })
      .catch(() => undefined);
  }, []);
  return version;
}

/** What the academy teaches, as the menu needs it (same rule as the phone app's More tab). */
export interface AcademyMode {
  /** Exams, marks and results apply (tuition, school, or not set up yet). */
  marks: boolean;
  /** Level, belt or grade progress applies (sports, martial arts, dance, music…). */
  levels: boolean;
  /** Menu word for the progress page: Levels, Belts or Progress. */
  progressWord: string;
  school: boolean;
}

const MODE_KEY = 'pmt_academy_mode';
const MODE_EVENT = 'pmt-academy-changed';
let modeCached: AcademyMode | null = null;

function modeOf(r: { academy: { activities: string[] }; batchActivity?: Record<string, string> }): AcademyMode {
  const acts = r.academy.activities ?? [];
  const school = acts.includes('school');
  const batchKeys = Object.values(r.batchActivity ?? {});
  const marks = school || !acts.length || acts.some((a) => wordsFor(a).marks) || batchKeys.some((k) => wordsFor(k).marks);
  // Schools run sports as teams, not level batches.
  const levelActs = school ? [] : acts.filter((a) => a !== 'school' && !wordsFor(a).marks);
  const words = [...new Set(levelActs.map((a) => wordsFor(a).progress))];
  return { marks, levels: levelActs.length > 0, progressWord: words.length === 1 ? words[0] : 'Progress', school };
}

/** Marks pages or level pages for this academy. Remembered in this browser so the menu doesn't jump. */
export function useAcademyMode() {
  const [mode, setMode] = useState<AcademyMode | null>(() => {
    if (modeCached) return modeCached;
    try {
      const saved = typeof window !== 'undefined' ? window.localStorage.getItem(MODE_KEY) : null;
      return saved ? (JSON.parse(saved) as AcademyMode) : null;
    } catch {
      return null;
    }
  });
  useEffect(() => {
    const load = () =>
      appApi<{ academy: { activities: string[] }; batchActivity?: Record<string, string> }>('/api/app/owner/academy')
        .then((r) => {
          modeCached = modeOf(r);
          window.localStorage.setItem(MODE_KEY, JSON.stringify(modeCached));
          setMode(modeCached);
        })
        .catch(() => undefined);
    if (!modeCached) load();
    window.addEventListener(MODE_EVENT, load);
    return () => window.removeEventListener(MODE_EVENT, load);
  }, []);
  return mode;
}

/** After the Admin changes what the academy teaches, check again. */
export function forgetAcademyMode() {
  modeCached = null;
  window.dispatchEvent(new Event(MODE_EVENT));
}
