'use client';

/**
 * Teachers and parents on the web: the same app API the phone app uses, signed in with an http-only
 * cookie (set by /api/app/auth/login with web: true). Every request says it comes from the portal
 * (x-pmt-portal), so the server reads that cookie and never mixes it with an Admin's web session.
 */
import { setRegion, type Region } from './region';

export class PortalError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

export async function portalApi<T = unknown>(path: string, opts: { method?: 'GET' | 'POST'; body?: unknown } = {}): Promise<T> {
  const res = await fetch(path, {
    method: opts.method ?? (opts.body !== undefined ? 'POST' : 'GET'),
    credentials: 'same-origin',
    headers: { 'x-pmt-portal': '1', ...(opts.body !== undefined ? { 'Content-Type': 'application/json' } : {}) },
    body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    cache: 'no-store',
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (res.status === 401 && typeof window !== 'undefined' && !path.includes('/auth/login')) {
    window.location.replace(`/app-login?next=${encodeURIComponent(window.location.pathname)}`);
  }
  if (!res.ok) throw new PortalError(data.error || 'Something went wrong. Please try again.', res.status);
  return data as T;
}

/** Upload a photo, PDF or video for homework, notes, leave… (same as the phone app). */
export async function portalUpload(file: File) {
  const form = new FormData();
  form.append('file', file);
  const res = await fetch('/api/app/files', { method: 'POST', body: form, credentials: 'same-origin', headers: { 'x-pmt-portal': '1' } });
  const data = (await res.json().catch(() => ({}))) as { error?: string; id?: string; name?: string; mime?: string; size?: number; url?: string };
  if (!res.ok) throw new PortalError(data.error || 'Upload failed.', res.status);
  return data as { id: string; name: string; mime: string; size: number; url: string };
}

export interface PortalMe {
  role: 'owner' | 'teacher' | 'family';
  name: string;
  login: string;
  institute: { id: string; name: string };
  region: Region;
}

export async function loadPortalMe() {
  const me = await portalApi<PortalMe>('/api/app/auth/me');
  setRegion(me.region);
  return me;
}

export async function portalSignOut() {
  const r = await portalApi<{ switched?: boolean }>('/api/app/auth/logout', { body: {} }).catch(() => null);
  // A parent with another child signed in on this browser carries on as that child.
  window.location.replace(r?.switched ? '/family' : '/app-login');
}
