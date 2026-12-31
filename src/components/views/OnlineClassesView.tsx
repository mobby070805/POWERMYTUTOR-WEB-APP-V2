'use client';

import { Radio, Video } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Chips } from '@/components/views/NoticesView';
import { EmptyState, PageHeader } from '@/components/ui/primitives';
import { appApi, useAppMe } from '@/lib/appApi';
import { formatDate, formatTime } from '@/lib/format';
import { localNow } from '@/lib/region';

export interface OnlineClass {
  id: string; targetKind: 'batch' | 'team'; targetId: string; label: string; centerId: string | null;
  subjectId: string; subject: string; teacherId: string; teacher: string;
  date: string; start: string; end: string; link: string; provider: 'meet' | 'zoom'; note: string; status: 'scheduled' | 'cancelled';
  mine?: boolean;
}
interface OnlineData { role: string; today: string; classes: OnlineClass[] }

type Phase = 'cancelled' | 'upcoming' | 'soon' | 'live' | 'done';
const mins = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
/** Same rules as the phone app: Join shows 15 minutes before the start until the end. */
export function phaseOf(c: OnlineClass, now = localNow()): Phase {
  if (c.status === 'cancelled') return 'cancelled';
  if (c.date < now.date) return 'done';
  if (c.date > now.date) return 'upcoming';
  const t = mins(now.hhmm);
  if (t >= mins(c.end)) return 'done';
  if (t >= mins(c.start)) return 'live';
  if (t >= mins(c.start) - 15) return 'soon';
  return 'upcoming';
}
export const PHASE: Record<Phase, [string, string]> = {
  cancelled: ['Cancelled', 'pill-danger'], upcoming: ['Upcoming', 'pill-muted'], soon: ['Starting soon', 'pill-outline'], live: ['Live now', 'pill-green'], done: ['Done', 'pill-muted'],
};
export const classTitle = (c: OnlineClass) => [c.subject, c.label].filter(Boolean).join(' – ') || 'Online class';
export const whenText = (c: OnlineClass, today: string) => `${c.date === today ? 'Today' : formatDate(c.date, { year: true, weekday: true })} · ${formatTime(c.start)}–${formatTime(c.end)}`;
export const providerLabel = (p: string) => (p === 'zoom' ? 'Zoom' : 'Google Meet');

/** Same as the phone app's Admin "Online classes": watch only — every online class, by day and teacher. */
export function OnlineClassesView() {
  const { me, error: meError } = useAppMe();
  const [data, setData] = useState<OnlineData | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'today' | 'upcoming' | 'past'>('today');
  const [teacherId, setTeacherId] = useState('');
  const [, tick] = useState(0);
  const load = useCallback(() => appApi<OnlineData>('/api/app/online-classes').then(setData).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    if (!me) return;
    load();
    const t = setInterval(() => tick((n) => n + 1), 30_000);
    return () => clearInterval(t);
  }, [me, load]);
  if (!data) return <div className={`card card-pad text-sm ${meError || error ? 'text-danger' : 'text-ink-muted'}`}>{meError || error || 'Loading…'}</div>;

  const now = localNow();
  const teachers = [...new Map(data.classes.map((c) => [c.teacherId, c.teacher || 'Teacher'])).entries()].sort((a, b) => a[1].localeCompare(b[1]));
  const list = data.classes
    .filter((c) => !teacherId || c.teacherId === teacherId)
    .filter((c) => (tab === 'today' ? c.date === now.date : tab === 'upcoming' ? c.date > now.date : c.date < now.date));
  if (tab === 'past') list.reverse();
  const liveNow = data.classes.filter((c) => phaseOf(c, now) === 'live').length;

  return (
    <div>
      <PageHeader title="Online classes"/>
      {liveNow > 0 && (
        <div className="card card-pad mb-4 flex items-center gap-3 border-green">
          <Radio className="h-5 w-5 text-green" />
          <span className="font-semibold">{liveNow} online class{liveNow === 1 ? ' is' : 'es are'} live now</span>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Chips value={tab} options={[{ id: 'today', label: 'Today' }, { id: 'upcoming', label: 'Upcoming' }, { id: 'past', label: 'Past' }]} onChange={setTab} />
        {teachers.length > 1 && (
          <select className="select w-auto" value={teacherId} onChange={(e) => setTeacherId(e.target.value)} aria-label="Teacher">
            <option value="">All teachers</option>
            {teachers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </select>
        )}
      </div>
      <div className="card mt-4 overflow-hidden">
        {list.length === 0 ? (
          <EmptyState icon={Video} title={tab === 'today' ? 'No online classes today' : tab === 'upcoming' ? 'No online classes planned' : 'No online classes in the last 30 days'} description="Teachers add online classes from their app." />
        ) : (
          <div className="divide-y divide-cream-line">
            {list.map((c) => {
              const p = phaseOf(c, now);
              return (
                <div key={c.id} className="flex items-start gap-3 px-5 py-3.5">
                  <Video className={`mt-0.5 h-5 w-5 ${p === 'live' ? 'text-green' : p === 'soon' ? 'text-brand' : 'text-ink-faint'}`} />
                  <div className="min-w-0 flex-1">
                    <div className={`text-sm font-semibold ${p === 'cancelled' ? 'text-ink-muted line-through' : ''}`}>{classTitle(c)}</div>
                    <div className="text-[13px] text-ink-muted">{whenText(c, now.date)}</div>
                    <div className="text-[13px] text-ink-muted">{[providerLabel(c.provider), c.teacher].filter(Boolean).join(' · ')}</div>
                    {c.note && p !== 'cancelled' && <div className="mt-1 text-[13px] text-ink-soft">{c.note}</div>}
                  </div>
                  <span className={`pill ${PHASE[p][1]}`}>{PHASE[p][0]}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
