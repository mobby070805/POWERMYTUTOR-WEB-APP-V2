'use client';

import { CalendarX2, Check, Minus, Plus, X } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { type AppFile, Attachments } from '@/components/app/Attachments';
import { Chips } from '@/components/views/NoticesView';
import { CardHeader, EmptyState, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { appApi, useAppMe } from '@/lib/appApi';
import { formatDate } from '@/lib/format';

export interface Leave {
  id: string; kind: 'student' | 'teacher'; studentId: string; batchId: string; teacherId: string; centerId: string | null;
  name: string; batch: string; from: string; to: string; days: number; reason: string; detail: string; files: AppFile[];
  status: 'pending' | 'approved' | 'declined' | 'cancelled'; paid: boolean | null; decidedBy: string; decidedAt: string | null; decisionNote: string; at: string;
}
interface LeaveData { role: string; today: string; paidPerMonth?: number; noClassTeacher?: string[]; leave?: Leave[] }

const REASONS: Record<string, string> = { sick: 'Sick', family: 'Family function', travel: 'Travel', other: 'Other' };
const STATUS: Record<Leave['status'], [string, string]> = {
  pending: ['Waiting', 'pill-danger'],
  approved: ['Approved', 'pill-green'],
  declined: ['Declined', 'pill-outline'],
  cancelled: ['Cancelled', 'pill-muted'],
};
export const rangeText = (l: Pick<Leave, 'from' | 'to' | 'days'>) =>
  l.from === l.to ? formatDate(l.from, { year: true }) : `${formatDate(l.from)} – ${formatDate(l.to, { year: true })} · ${l.days} days`;

export function LeaveCard({ l, today, children }: { l: Leave; today: string; children?: React.ReactNode }) {
  const st = STATUS[l.status];
  const onNow = l.status === 'approved' && l.from <= today && l.to >= today;
  return (
    <div className="card card-pad">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold">{l.name}{l.batch && <span className="font-normal text-ink-muted"> · {l.batch}</span>}</div>
          <div className="text-[13px] text-ink-soft">{rangeText(l)}</div>
          <div className="text-[13px] text-ink-muted">{REASONS[l.reason] ?? l.reason}{l.detail ? ` – ${l.detail}` : ''}</div>
        </div>
        <span className={`pill ${onNow ? 'pill-green' : st[1]}`}>{onNow ? 'On leave now' : st[0]}</span>
      </div>
      <Attachments files={l.files} compact />
      {(l.status === 'approved' || l.status === 'declined') && (
        <div className="mt-2 text-[12px] text-ink-muted">{st[0]}{l.decidedBy ? ` by ${l.decidedBy}` : ''}{l.decisionNote ? ` · ${l.decisionNote}` : ''}</div>
      )}
      {children}
    </div>
  );
}

/** Same as the phone app's Admin "Leave requests": answer teachers' leave, paid leaves per month, see students' leave. */
export function LeaveView() {
  const toast = useToast();
  const { me, error: meError } = useAppMe();
  const [data, setData] = useState<LeaveData | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<'teachers' | 'students'>('teachers');
  const [perMonth, setPerMonth] = useState<number | null>(null);
  const [busy, setBusy] = useState('');
  const load = useCallback(() => appApi<LeaveData>('/api/app/leave').then(setData).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    if (me) load();
  }, [me, load]);

  async function run(key: string, body: Record<string, unknown>, done?: string) {
    setBusy(key);
    try {
      await appApi('/api/app/leave', { body });
      await load();
      if (done) toast(done, 'success');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }

  if (!data) return <div className={`card card-pad text-sm ${meError || error ? 'text-danger' : 'text-ink-muted'}`}>{meError || error || 'Loading…'}</div>;
  const all = data.leave ?? [];
  const teachers = all.filter((l) => l.kind === 'teacher');
  const students = all.filter((l) => l.kind === 'student');
  const tPending = teachers.filter((l) => l.status === 'pending');
  const noCT = new Set(data.noClassTeacher ?? []);
  const sPendingMine = students.filter((l) => l.status === 'pending' && noCT.has(l.batchId));
  const pm = perMonth ?? data.paidPerMonth ?? 1;

  const decide = (l: Leave) => (
    <div className="mt-3 flex gap-2">
      <button className="btn btn-primary btn-sm" disabled={busy === l.id} onClick={() => run(l.id, { action: 'decide', id: l.id, decision: 'approve' }, 'Approved. They get a notification.')}><Check className="h-4 w-4" /> Approve</button>
      <button
        className="btn btn-ghost btn-sm"
        disabled={busy === l.id}
        onClick={() => window.confirm(`Decline ${l.name}’s leave? They get a notification.`) && run(l.id, { action: 'decide', id: l.id, decision: 'decline' }, 'Declined')}
      >
        <X className="h-4 w-4" /> Decline
      </button>
    </div>
  );

  return (
    <div>
      <PageHeader title="Leave requests"/>
      <Chips
        value={tab}
        options={[
          { id: 'teachers', label: `Teachers${tPending.length ? ` (${tPending.length})` : ''}` },
          { id: 'students', label: `Students${sPendingMine.length ? ` (${sPendingMine.length})` : ''}` },
        ]}
        onChange={setTab}
      />

      {tab === 'teachers' ? (
        <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="card card-pad h-fit">
            <CardHeader title="Paid leaves per month" />
            <div className="mt-4 flex items-center gap-3">
              <button type="button" className="icon-btn border border-cream-line" aria-label="One less" onClick={() => setPerMonth(Math.max(0, pm - 1))}><Minus className="h-4 w-4" /></button>
              <span className="num w-8 text-center font-display text-xl font-bold">{pm}</span>
              <button type="button" className="icon-btn border border-cream-line" aria-label="One more" onClick={() => setPerMonth(Math.min(31, pm + 1))}><Plus className="h-4 w-4" /></button>
              <div className="flex-1" />
              <button className="btn btn-ghost btn-sm" disabled={pm === data.paidPerMonth || busy === 'set'} onClick={() => run('set', { action: 'settings', paidPerMonth: pm }, 'Saved')}>Save</button>
            </div>
          </div>
          <div className="space-y-3">
            <h2 className="h2">Waiting for you</h2>
            {tPending.length === 0 ? (
              <div className="card"><EmptyState icon={CalendarX2} title="No requests waiting"/></div>
            ) : (
              tPending.map((l) => <LeaveCard key={l.id} l={l} today={data.today}>{decide(l)}</LeaveCard>)
            )}
            {teachers.some((l) => l.status !== 'pending') && (
              <>
                <h2 className="h2 pt-3">Answered</h2>
                {teachers.filter((l) => l.status !== 'pending').slice(0, 30).map((l) => (
                  <LeaveCard key={l.id} l={l} today={data.today}>
                    {l.status === 'approved' && (
                      <label className="mt-3 flex cursor-pointer items-center gap-2 text-[13px]">
                        <input type="checkbox" className="h-4 w-4 accent-brand" checked={l.paid === true} disabled={busy === l.id} onChange={() => run(l.id, { action: 'paid', id: l.id, paid: l.paid !== true })} />
                        Paid anyway (not counted as unpaid)
                      </label>
                    )}
                  </LeaveCard>
                ))}
              </>
            )}
          </div>
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          {sPendingMine.length > 0 && (
            <>
              <h2 className="h2">Waiting for you</h2>
              <div className="grid gap-3 lg:grid-cols-2">{sPendingMine.map((l) => <LeaveCard key={l.id} l={l} today={data.today}>{decide(l)}</LeaveCard>)}</div>
            </>
          )}
          <h2 className="h2 pt-2">Students’ leave</h2>
          {students.length === 0 ? (
            <div className="card"><EmptyState icon={CalendarX2} title="No leave requests"/></div>
          ) : (
            <div className="grid gap-3 lg:grid-cols-2">{students.filter((l) => !sPendingMine.includes(l)).slice(0, 50).map((l) => <LeaveCard key={l.id} l={l} today={data.today} />)}</div>
          )}
        </div>
      )}
    </div>
  );
}
