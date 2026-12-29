'use client';

import { Check, Clock, Minus, Plus } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CardHeader, EmptyState, Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { appApi, useAppMe } from '@/lib/appApi';
import { formatDate } from '@/lib/format';
import { currencyLabel, formatMoney } from '@/lib/region';

interface Settings { enabled: boolean; amount: number; graceDays: number; since: string }
interface LateFee { invoiceId: string; amount: number; addedOn: string; waived: boolean; number: string; studentId: string; student: string; centerId: string | null; dueOn: string; status: string; total: number }
interface Data { today: string; settings: Settings; fees: LateFee[] }

/** Same as the phone app's "Late fee": on/off, amount, grace days, and the late fees added (with Waive). */
export function LateFeeView() {
  const { me, error: meError } = useAppMe();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => appApi<Data>('/api/app/owner/late-fee').then(setData).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    if (me) load();
  }, [me, load]);
  if (!data) return <div className={`card card-pad text-sm ${meError || error ? 'text-danger' : 'text-ink-muted'}`}>{meError || error || 'Loading…'}</div>;
  return <Form key={JSON.stringify(data.settings)} data={data} reload={load} />;
}

function Form({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const toast = useToast();
  const s0 = data.settings;
  const [enabled, setEnabled] = useState(s0.enabled);
  const [amount, setAmount] = useState(s0.amount ? String(s0.amount) : '');
  const [grace, setGrace] = useState(s0.graceDays ?? 5);
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const changed = enabled !== s0.enabled || (enabled && (Number(amount) !== s0.amount || grace !== s0.graceDays));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (enabled && !(Number(amount) >= 1)) return setError('Enter the late fee amount.');
    setBusy('save');
    try {
      const r = await appApi<{ added: number }>('/api/app/owner/late-fee', { body: { action: 'settings', enabled, amount: Number(amount) || 0, graceDays: grace } });
      toast(enabled ? (r.added ? `Saved. Late fee added to ${r.added} bill${r.added === 1 ? '' : 's'}.` : 'Saved') : 'Late fee switched off', 'success');
      await reload();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy('');
    }
  }

  async function waive(f: LateFee) {
    if (!window.confirm(`Waive the ${formatMoney(f.amount)} late fee for ${f.student} (${f.number})?`)) return;
    setBusy(f.invoiceId);
    try {
      await appApi('/api/app/owner/late-fee', { body: { action: 'waive', invoiceId: f.invoiceId } });
      toast('Late fee waived', 'info');
      await reload();
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }

  return (
    <div>
      <PageHeader title="Late fee"/>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
        <form className="card card-pad h-fit" onSubmit={save}>
          <div className="flex items-center gap-3">
            <div className="flex-1">
              <h2 className="h2">Late fee</h2>
              <p className="text-[13px] text-ink-muted">{enabled ? 'On: added automatically to unpaid bills' : 'Off'}</p>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={enabled}
              aria-label="Late fee on or off"
              onClick={() => setEnabled((v) => !v)}
              className={`relative h-7 w-12 rounded-full transition ${enabled ? 'bg-brand' : 'bg-cream-line'}`}
            >
              <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${enabled ? 'left-[22px]' : 'left-0.5'}`} />
            </button>
          </div>
          {enabled && (
            <div className="mt-4 space-y-4">
              <Field label={`Late fee amount (${currencyLabel()})`} hint="Added once to a bill, not every day.">
                <input className="input" inputMode="numeric" placeholder="e.g. 50" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, '').slice(0, 7))} />
              </Field>
              <div>
                <span className="label">Grace days after the due date</span>
                <div className="flex items-center gap-3">
                  <button type="button" className="icon-btn border border-cream-line" aria-label="One day less" onClick={() => setGrace((n) => Math.max(0, n - 1))}><Minus className="h-4 w-4" /></button>
                  <span className="num w-8 text-center font-display text-xl font-bold">{grace}</span>
                  <button type="button" className="icon-btn border border-cream-line" aria-label="One day more" onClick={() => setGrace((n) => Math.min(90, n + 1))}><Plus className="h-4 w-4" /></button>
                  <span className="text-sm text-ink-muted">days</span>
                </div>
              </div>
              <p className="text-[13px] text-ink-muted">
                If a bill is still unpaid {grace + 1} day{grace === 0 ? '' : 's'} after its due date, {amount ? formatMoney(Number(amount)) : 'the late fee'} is added once. For monthly and school term fees.
                Only bills due from {s0.enabled && s0.since ? formatDate(s0.since, { year: true }) : 'today'} onwards; older overdue bills are left as they are.
              </p>
            </div>
          )}
          {error && <p className="mt-3 text-sm text-danger">{error}</p>}
          <button className="btn btn-primary mt-4 w-full" disabled={!changed || busy === 'save'}>
            <Check className="h-4 w-4" /> {busy === 'save' ? 'Saving…' : 'Save'}
          </button>
        </form>

        <div className="card overflow-hidden">
          <div className="card-pad pb-2"><CardHeader title="Late fees added" /></div>
          {data.fees.length === 0 ? (
            <EmptyState icon={Clock} title="No late fees yet" description="No late fees yet" />
          ) : (
            <div className="divide-y divide-cream-line">
              {data.fees.map((f) => (
                <div key={f.invoiceId} className="flex items-center gap-3 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className={`truncate text-sm font-semibold ${f.waived ? 'text-ink-muted line-through' : ''}`}>{f.student}</div>
                    <div className="truncate text-[13px] text-ink-muted">{[f.number, `due ${formatDate(f.dueOn)}`, `added ${formatDate(f.addedOn)}`].filter(Boolean).join(' · ')}</div>
                  </div>
                  <span className="num text-sm font-semibold">{formatMoney(f.amount)}</span>
                  {f.waived ? (
                    <span className="pill pill-muted">Waived</span>
                  ) : f.status === 'paid' ? (
                    <span className="pill pill-green">Paid</span>
                  ) : (
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy === f.invoiceId} onClick={() => waive(f)}>Waive</button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
