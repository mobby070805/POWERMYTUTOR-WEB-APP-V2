'use client';

import { ChevronRight, Printer, UserRound, Wallet } from 'lucide-react';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CardHeader, EmptyState, Field, PageHeader, StatCard } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { appApi, useOwnerData, type OwnerData } from '@/lib/appApi';
import { formatDate } from '@/lib/format';
import { type Inst, payslipHtml, printHtml } from '@/lib/docs';
import { currencyLabel, formatMoney, localClock } from '@/lib/region';

interface WorkDay { teacherId: string; day: string; inAt: string | null; outAt: string | null; source: string }
interface Payslip { id: string; teacherId: string; month: string; amount: number; method: string; reference: string; paidOn: string }
interface StaffData { today: string; days: WorkDay[]; salaries: Record<string, number>; payments: Payslip[] }
interface LeaveData { summary?: { teacherId: string; month: string; days: number; paid: number; unpaid: number }[]; leave?: { kind: string; teacherId?: string; status: string; from: string; to: string }[] }

const METHOD_LABEL: Record<string, string> = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', card: 'Card', cheque: 'Cheque', other: 'Other' };
const monthLabel = (m: string) => new Date(`${m}-01T00:00:00Z`).toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
const clock = (iso: string | null) => (iso ? localClock(iso) : '—');
const hours = (a: string | null, b: string | null) => (a && b ? `${Math.round(((new Date(b).getTime() - new Date(a).getTime()) / 3600_000) * 10) / 10} h` : '');

function useStaff(enabled: boolean) {
  const [staff, setStaff] = useState<StaffData | null>(null);
  const [leave, setLeave] = useState<LeaveData | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try {
      const [s, l] = await Promise.all([appApi<StaffData>('/api/app/owner/staff'), appApi<LeaveData>('/api/app/leave').catch(() => null)]);
      setStaff(s);
      setLeave(l);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    if (enabled) load();
  }, [enabled, load]);
  return { staff, leave, error, load };
}

const Loading = ({ error }: { error?: string }) => <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;

/** Same as the phone app's "Teachers: attendance & salary": who checked in today, days this month, salary status. */
export function StaffView() {
  const { data, error: dataError } = useOwnerData();
  const { staff, leave, error } = useStaff(Boolean(data));
  if (!data || !staff) return <Loading error={dataError || error} />;
  const month = staff.today.slice(0, 7);
  const teachers = [...data.collections.teachers].sort((a, b) => a.name.localeCompare(b.name));
  const inToday = teachers.filter((t) => staff.days.some((x) => x.teacherId === t.id && x.day === staff.today && x.inAt)).length;
  const paidMonth = staff.payments.filter((p) => p.month === month).reduce((n, p) => n + p.amount, 0);
  return (
    <div>
      <PageHeader title="Teachers: attendance & salary"/>
      <div className="grid gap-3 sm:grid-cols-2">
        <StatCard label="Checked in today" value={`${inToday}/${teachers.length}`} icon={UserRound} />
        <StatCard label={`Salary paid · ${monthLabel(month)}`} value={formatMoney(paidMonth)} icon={Wallet} />
      </div>
      <div className="card mt-5 overflow-hidden">
        {teachers.length === 0 ? (
          <EmptyState icon={UserRound} title="No teachers yet" description="Add teachers under Setup → Teachers." />
        ) : (
          <div className="divide-y divide-cream-line">
            {teachers.map((t) => {
              const today = staff.days.find((x) => x.teacherId === t.id && x.day === staff.today);
              const onLeave = (leave?.leave ?? []).some((l) => l.kind === 'teacher' && l.teacherId === t.id && l.status === 'approved' && l.from <= staff.today && l.to >= staff.today);
              const days = staff.days.filter((x) => x.teacherId === t.id && x.day.startsWith(month) && x.inAt).length;
              const sal = staff.salaries[t.id] ?? 0;
              const paid = staff.payments.filter((p) => p.teacherId === t.id && p.month === month).reduce((n, p) => n + p.amount, 0);
              const pill = !sal ? ['Set salary', 'pill-muted'] : paid >= sal ? ['Paid', 'pill-green'] : paid ? ['Part paid', 'pill-outline'] : ['Salary due', 'pill-danger'];
              return (
                <Link key={t.id} href={`/staff/${encodeURIComponent(t.id)}`} className="flex items-center gap-3 px-5 py-3.5 hover:bg-cream-soft/60">
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-semibold text-ink">{t.name}</div>
                    <div className="text-[13px] text-ink-muted">
                      {today?.inAt ? `In ${clock(today.inAt)}${today.outAt ? ` · out ${clock(today.outAt)}` : ''}` : onLeave ? 'On leave today' : 'Not in today'} · {days === 1 ? '1 day' : `${days} days`} this month
                    </div>
                  </div>
                  <span className={`pill ${pill[1]}`}>{pill[0]}</span>
                  <ChevronRight className="h-4 w-4 text-ink-faint" />
                </Link>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}

function instOf(d: OwnerData): Inst {
  const b = d.branding;
  return { name: d.institute.name, address: b?.address, phone: b?.phone, email: b?.email, logoUrl: b?.logoUrl, signatory: b?.signatory };
}

/** One teacher: monthly salary, pay (full or part, with the leave cut suggested), payments with payslips, check-ins. */
export function SalaryView({ teacherId }: { teacherId: string }) {
  const toast = useToast();
  const { data, error: dataError } = useOwnerData();
  const { staff, leave, error, load } = useStaff(Boolean(data));
  const [monthly, setMonthly] = useState<string | null>(null);
  const [amount, setAmount] = useState('');
  const [method, setMethod] = useState('bank');
  const [ref, setRef] = useState('');
  const [busy, setBusy] = useState('');

  if (!data || !staff) return <Loading error={dataError || error} />;
  const t = data.collections.teachers.find((x) => x.id === teacherId);
  if (!t) return <Loading error="Teacher not found." />;
  const month = staff.today.slice(0, 7);
  const sal = staff.salaries[teacherId] ?? 0;
  const pays = staff.payments.filter((p) => p.teacherId === teacherId);
  const paidNow = pays.filter((p) => p.month === month).reduce((n, p) => n + p.amount, 0);
  const days = staff.days.filter((x) => x.teacherId === teacherId && x.day.startsWith(month) && x.inAt);
  const lv = leave?.summary?.find((x) => x.teacherId === teacherId && x.month === month);
  const dim = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate();
  const cut = lv && sal ? Math.round((sal / dim) * lv.unpaid) : 0;
  const suggested = Math.max(sal - cut - paidNow, 0);
  const monthlyValue = monthly ?? (sal ? String(sal) : '');

  async function run(kind: string, body: Record<string, unknown>, done: string) {
    setBusy(kind);
    try {
      await appApi('/api/app/owner/staff', { body: { teacherId, ...body } });
      await load();
      toast(done, 'success');
      setAmount('');
      setRef('');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy('');
    }
  }

  function printSlip(p: Payslip) {
    const d = staff!.days.filter((x) => x.teacherId === teacherId && x.day.startsWith(p.month) && x.inAt).length;
    const html = payslipHtml(instOf(data!), { id: p.id, month: monthLabel(p.month), teacher: t!.name, mobile: t!.phone ?? '', days: d, monthly: sal, amount: p.amount, paidOn: p.paidOn, method: p.method, reference: p.reference });
    if (!printHtml(html)) toast('Allow pop-ups for this site to print the payslip.', 'error');
  }

  return (
    <div>
      <PageHeader title={t.name} description="Salary, payments and check-ins" back={{ href: '/staff', label: 'Teachers: attendance & salary' }} />
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <div className="card card-pad">
            <CardHeader title="Monthly salary" />
            <div className="mt-3 flex items-end gap-2">
              <Field label={`Amount (${currencyLabel()})`} className="flex-1">
                <input className="input" inputMode="numeric" placeholder="e.g. 20000" value={monthlyValue} onChange={(e) => setMonthly(e.target.value.replace(/\D/g, '').slice(0, 8))} />
              </Field>
              <button className="btn btn-ghost" disabled={busy === 'sal'} onClick={() => run('sal', { action: 'salary', monthly: Number(monthlyValue) || 0 }, 'Salary saved')}>
                {busy === 'sal' ? 'Saving…' : 'Save salary'}
              </button>
            </div>
          </div>

          <form
            className="card card-pad"
            onSubmit={(e) => {
              e.preventDefault();
              run('pay', { action: 'pay', month, amount: Number(amount || suggested), method, reference: ref }, 'Payment saved');
            }}
          >
            <CardHeader title={`Pay ${monthLabel(month)} salary`} sub={sal ? `Paid ${formatMoney(paidNow)} of ${formatMoney(sal)}` : 'No salary set'} />
            {lv && lv.days ? (
              <div className="mt-3 rounded-xl bg-cream-soft px-3.5 py-2.5 text-sm">
                <div className="font-semibold">Leave this month: {lv.days} day{lv.days === 1 ? '' : 's'}</div>
                <div className="text-[13px] text-ink-muted">
                  {lv.paid} paid · {lv.unpaid} unpaid{cut ? ` · suggested cut ${formatMoney(cut)} (${formatMoney(Math.round(sal / dim))} a day)` : ''}
                </div>
              </div>
            ) : null}
            <div className="mt-3 space-y-3">
              <Field label={`Amount (${currencyLabel()})`} hint={cut ? `Suggested: ${formatMoney(suggested)} after leave` : undefined}>
                <input className="input" inputMode="decimal" placeholder={String(suggested)} value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, '').slice(0, 10))} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Paid by">
                  <select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>
                    {['cash', 'upi', 'bank', 'cheque', 'other'].map((m) => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}
                  </select>
                </Field>
                <Field label="Reference (optional)">
                  <input className="input" maxLength={80} value={ref} onChange={(e) => setRef(e.target.value)} />
                </Field>
              </div>
              <button className="btn btn-primary w-full" disabled={busy === 'pay'}>
                <Wallet className="h-4 w-4" /> {busy === 'pay' ? 'Saving…' : 'Pay salary'}
              </button>
            </div>
          </form>
        </div>

        <div className="space-y-5">
          <div className="card overflow-hidden">
            <div className="card-pad pb-2"><CardHeader title="Payments" sub="Print a payslip for any payment" /></div>
            {pays.length === 0 ? (
              <EmptyState icon={Wallet} title="No payments yet" />
            ) : (
              <div className="divide-y divide-cream-line">
                {pays.map((p) => (
                  <div key={p.id} className="flex items-center gap-3 px-5 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-semibold">{monthLabel(p.month)}</div>
                      <div className="text-[13px] text-ink-muted">{formatDate(p.paidOn, { year: true })} · {METHOD_LABEL[p.method] ?? p.method}</div>
                    </div>
                    <span className="num text-sm font-semibold">{formatMoney(p.amount)}</span>
                    <button type="button" className="icon-btn" aria-label="Print payslip" title="Print payslip" onClick={() => printSlip(p)}>
                      <Printer className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card overflow-hidden">
            <div className="card-pad pb-2"><CardHeader title={`${monthLabel(month)} check-ins`} sub={`${days.length} days`} /></div>
            {days.length === 0 ? (
              <EmptyState icon={UserRound} title="No check-ins this month" />
            ) : (
              <div className="divide-y divide-cream-line">
                {days.map((x) => (
                  <div key={x.day} className="flex justify-between px-5 py-2.5 text-sm">
                    <span className="font-medium">{formatDate(x.day, { weekday: true })}</span>
                    <span className="text-ink-muted">{clock(x.inAt)} – {clock(x.outAt)} {hours(x.inAt, x.outAt)}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
