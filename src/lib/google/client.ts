'use client';

import { useCallback, useEffect, useState } from 'react';

export interface GoogleStatus {
  configured: boolean;
  connected: boolean;
  email: string;
}

export interface ClassEventRequest {
  summary: string;
  description: string;
  weekdays: number[];
  startTime: string;
  endTime: string;
  startDate: string;
  endDate: string;
  timeZone: string;
  meet: boolean;
  attendees: string[];
}

export interface ClassEventResult {
  eventId: string;
  calendarLink: string;
  meetLink: string;
  firstSession: string;
}

/** Google Calendar status for this browser; `null` while loading. `refresh` re-checks (e.g. after connecting). */
export function useGoogleStatus() {
  const [status, setStatus] = useState<GoogleStatus | null>(null);
  const refresh = useCallback(() => {
    fetch('/api/google/status', { cache: 'no-store' })
      .then((r) => r.json())
      .then(setStatus)
      .catch(() => setStatus({ configured: false, connected: false, email: '' }));
  }, []);
  useEffect(refresh, [refresh]);
  return { status, refresh };
}

/** Where "Connect Google" goes; Google sends the user back to `back` afterwards. */
export function connectGoogleUrl(back: string) {
  return `/api/google/connect?back=${encodeURIComponent(back)}`;
}

export async function disconnectGoogle() {
  await fetch('/api/google/disconnect', { method: 'POST' });
}

export async function createClassEvent(req: ClassEventRequest): Promise<ClassEventResult> {
  const res = await fetch('/api/google/calendar', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(req),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Google Calendar error ${res.status}`);
  return json as ClassEventResult;
}

/** The viewer's time zone, falling back to India. */
export function localTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata';
  } catch {
    return 'Asia/Kolkata';
  }
}
