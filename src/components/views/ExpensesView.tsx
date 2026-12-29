'use client';

import { Plus, Receipt, Trash2, TrendingUp } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { CardHeader, EmptyState, Field, PageHeader, StatCard } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { appApi, useAppMe } from '@/lib/appApi';
import { formatDate } from '@/lib/format';
import { currencyLabel, formatMoney, localNow } from '@/lib/region';

type Month = { month: string; fees: number; expenses: number; profit: number; byCategory: Record<string, number> };
type Exp = { id: string; category: string; amount: number; spentOn: string; note: string };
type Data = { months: Month[]; expenses: Exp[] };
const CATS = ['Rent', 'Electricity', 'Internet', 'Supplies', 'Maintenance', 'Marketing', 'Other'];

const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });

/** Same as the phone app's "Expenses & profit": fees collected − expenses (salaries included) = profit. */
export function ExpensesView() {
  const { me, error: meError } = useAppMe();
  const toast = useToast();
  const [d, setD] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [cat, setCat] = useState('Rent');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => appApi<Data>('/api/app/owner/expenses').then(setD).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    if (me) load();
  }, [me, load]);

  const today = me ? localNow().date : '';
  const when = date || today;

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    if (!(Number(amount) > 0)) return setError('Enter the amount.');
    setBusy(true);
    try {
      await appApi('/api/app/owner/expenses', { body: { action: 'add', category: cat, amount: Number(amount), spentOn: when, note } });
      setAmount('');
      setNote('');
      toast('Expense added', 'success');
      await load();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(x: Exp) {
    if (!window.confirm(`Delete this expense: ${x.category} ${formatMoney(x.amount)}?`)) return;
    try {
      await appApi('/api/app/owner/expenses', { body: { action: 'delete', id: x.id } });
      toast('Expense deleted', 'info');
      await load();
    } catch (err) {
      toast((err as Error).message, 'error');
    }
  }

  if (meError || (error && !d)) return <div className="card card-pad text-sm text-danger">{meError || error}</div>;
  if (!d) return <div className="card card-pad text-sm text-ink-muted">Loading…</div>;

  const cur = d.months[d.months.length - 1];
  const max = Math.max(1, ...d.months.map((m) => Math.max(m.fees, m.expenses)));
  const cats = Object.entries(cur.byCategory).sort((a, b) => b[1] - a[1]);

  return (
    <div>
      <PageHeader title="Expenses & profit"/>

      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label={`${monthLabel(cur.month)} profit`} value={<span className={cur.profit < 0 ? 'text-danger' : 'text-green'}>{formatMoney(cur.profit)}</span>} icon={TrendingUp} />
        <StatCard label="Fees collected" value={formatMoney(cur.fees)} sub={monthLabel(cur.month)} />
        <StatCard label="Spent (incl. salaries)" value={formatMoney(cur.expenses)} sub={monthLabel(cur.month)} />
      </div>

      <div className="mt-5 grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <div className="card card-pad">
          <CardHeader title="Last 6 months" sub="Green: fees collected · Orange: spent" />
          <div className="mt-4 space-y-4">
            {d.months.map((m) => (
              <div key={m.month}>
                <div className="flex justify-between text-sm font-medium">
                  <span>{monthLabel(m.month)}</span>
                  <span className={`num ${m.profit < 0 ? 'text-danger' : 'text-green'}`}>{formatMoney(m.profit)}</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-green" style={{ width: `${Math.max(0.5, (m.fees / max) * 100)}%` }} />
                <div className="mt-1 h-1.5 rounded-full bg-brand" style={{ width: `${Math.max(0.5, (m.expenses / max) * 100)}%` }} />
              </div>
            ))}
          </div>
          {cats.length > 0 && (
            <>
              <h3 className="mt-6 text-sm font-semibold text-ink">Where it went · {monthLabel(cur.month)}</h3>
              <div className="mt-2 divide-y divide-cream-line">
                {cats.map(([c, v]) => (
                  <div key={c} className="flex justify-between py-2 text-sm">
                    <span>{c}</span>
                    <span className="num font-medium">{formatMoney(v)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>

        <form className="card card-pad h-fit" onSubmit={add}>
          <CardHeader title="Add an expense" />
          <div className="mt-4 space-y-3">
            {error && <p className="text-sm text-danger">{error}</p>}
            <div className="grid grid-cols-2 gap-3">
              <Field label="Category">
                <select className="select" value={cat} onChange={(e) => setCat(e.target.value)}>
                  {CATS.map((c) => <option key={c}>{c}</option>)}
                </select>
              </Field>
              <Field label={`Amount (${currencyLabel()})`}>
                <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, '').slice(0, 10))} />
              </Field>
            </div>
            <Field label="Date">
              <input className="input" type="date" value={when} max={today} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Note (optional)">
              <input className="input" value={note} maxLength={200} placeholder="e.g. June rent" onChange={(e) => setNote(e.target.value)} />
            </Field>
            <button className="btn btn-primary w-full" disabled={busy}>
              <Plus className="h-4 w-4" /> {busy ? 'Adding…' : 'Add expense'}
            </button>
          </div>
        </form>
      </div>

      <div className="card mt-5">
        <div className="card-pad pb-2"><CardHeader title="Recent expenses" /></div>
        {d.expenses.length === 0 ? (
          <EmptyState icon={Receipt} title="No expenses yet"/>
        ) : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Date</th><th>Category</th><th>Note</th><th className="text-right">Amount</th><th /></tr></thead>
              <tbody>
                {d.expenses.slice(0, 100).map((x) => (
                  <tr key={x.id}>
                    <td className="whitespace-nowrap">{formatDate(x.spentOn, { year: true })}</td>
                    <td>{x.category}</td>
                    <td className="text-ink-muted">{x.note}</td>
                    <td className="num text-right font-medium">{formatMoney(x.amount)}</td>
                    <td className="text-right">
                      {(
                        <button type="button" className="icon-btn" aria-label="Delete expense" onClick={() => remove(x)}>
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
