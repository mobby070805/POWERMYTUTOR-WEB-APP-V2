'use client';

import { Bell, Plus, Printer, Search, Trash2, Wallet } from 'lucide-react';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { CardHeader, EmptyState, Field, PageHeader, StatCard } from '@/components/ui/primitives';
import { Modal } from '@/components/ui/Modal';
import { useToast } from '@/components/ui/Toast';
import { appApi, useOwnerData } from '@/lib/appApi';
import { type Inst, invoiceHtml, printHtml, receiptHtml } from '@/lib/docs';
import { addDays, formatDate, plural } from '@/lib/format';
import { currencyLabel, formatMoney } from '@/lib/region';

type Item = { label: string; amount: number };
interface Inv { id: string; centerId: string; studentId: string; number: string; month: string; issuedOn: string; dueOn: string; items: Item[]; total: number; status: 'due' | 'paid' | 'void' }
interface Pay { id: string; invoiceId: string; number: string; amount: number; method: string; reference: string; paidOn: string }
interface Stu { id: string; code: string; name: string; classId: string; batchId: string; parentName: string; parentPhone: string; status: string }
interface Cls { id: string; name: string; order: number; centerId: string }
interface Fees { terms: string[]; termOf: Record<string, string>; payments: Pay[]; reminded: Record<string, string> }

const METHODS: Record<string, string> = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', cheque: 'Cheque', card: 'Card', other: 'Other' };
const SUGGEST = ['Tuition fee', 'Books', 'Exam fee', 'Transport', 'Uniform', 'Lab fee', 'Activity fee'];
const round = (n: number) => Math.round(n * 100) / 100;
const sameDay = (iso: string | undefined, today: string) => !!iso && Date.now() - new Date(iso).getTime() < 20 * 3600_000 && iso.slice(0, 10) <= today;

/** The phone app's School fees for the website: fee parts per class, term bills, part payments with receipts, reminders. */
export function SchoolFeesView() {
  const { data, error, reload } = useOwnerData();
  const toast = useToast();
  const [structure, setStructure] = useState<Record<string, Item[]> | null>(null);
  const [term, setTerm] = useState('');
  const [tab, setTab] = useState<'unpaid' | 'paid'>('unpaid');
  const [q, setQ] = useState('');
  const [editClass, setEditClass] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [billId, setBillId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const loadStructure = useCallback(() => appApi<{ structure: Record<string, Item[]> }>('/api/app/owner/school-fees').then((r) => setStructure(r.structure)), []);
  useEffect(() => {
    if (data) loadStructure().catch(() => setStructure({}));
  }, [data, loadStructure]);

  const view = useMemo(() => {
    if (!data) return null;
    const c = data.collections as unknown as { invoices: Inv[]; students: Stu[]; classes: Cls[]; batches: { id: string; name: string }[] };
    const fees = (data.fees ?? { terms: [], termOf: {}, payments: [], reminded: {} }) as Fees;
    return { c, fees, students: new Map(c.students.map((s) => [s.id, s])), classes: new Map(c.classes.map((k) => [k.id, k])), batches: new Map(c.batches.map((b) => [b.id, b])) };
  }, [data]);
  if (!data || !view || !structure) return <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;

  const { c, fees } = view;
  const school = data.school as { terms: string[] } | null | undefined;
  if (!school) {
    return (
      <div>
        <PageHeader title="School fees" description="Term fees for schools." />
        <EmptyState icon={Wallet} title="For schools only" description="Set up your school first." />
      </div>
    );
  }
  const terms = fees.terms.length ? fees.terms : school.terms;
  const t = term || terms[0] || '';
  const today = data.today;
  const paidOf = (i: Inv) => { const ps = fees.payments.filter((p) => p.invoiceId === i.id); return ps.length ? round(ps.reduce((n, p) => n + p.amount, 0)) : i.status === 'paid' ? i.total : 0; };
  const bills = c.invoices
    .filter((i) => fees.termOf[i.id] === t && i.status !== 'void')
    .map((i) => { const paid = paidOf(i); return { i, st: view.students.get(i.studentId), paid, balance: Math.max(0, round(i.total - paid)) }; });
  const billed = round(bills.reduce((n, b) => n + b.i.total, 0));
  const collected = round(bills.reduce((n, b) => n + b.paid, 0));
  const unpaid = bills.filter((b) => b.balance > 0).sort((a, b) => a.i.dueOn.localeCompare(b.i.dueOn) || (a.st?.name ?? '').localeCompare(b.st?.name ?? ''));
  const paidList = bills.filter((b) => b.balance <= 0).sort((a, b) => (a.st?.name ?? '').localeCompare(b.st?.name ?? ''));
  const needle = q.trim().toLowerCase();
  const list = (tab === 'unpaid' ? unpaid : paidList).filter((b) => !needle || [b.st?.name ?? '', b.st?.code ?? '', b.i.number].some((x) => x.toLowerCase().includes(needle)));
  const remindable = unpaid.filter((b) => !sameDay(fees.reminded[b.i.id], today));
  const classes = [...c.classes].sort((a, b) => a.order - b.order);
  const totalOf = (cid: string) => (structure[cid] ?? []).reduce((n, x) => n + x.amount, 0);
  const className = (s?: Stu) => (s ? `${view.classes.get(s.classId)?.name ?? ''} · ${view.batches.get(s.batchId)?.name ?? ''}` : '');

  async function remindAll() {
    setBusy(true);
    try {
      const r = await appApi<{ sent: number; skipped: number }>('/api/app/owner/school-fees', { body: { action: 'remind', invoiceIds: remindable.map((b) => b.i.id) } });
      await reload();
      toast(`${r.sent} reminder${r.sent === 1 ? '' : 's'} sent${r.skipped ? ` · ${r.skipped} skipped` : ''}`);
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  }

  const bill = billId ? bills.find((b) => b.i.id === billId) ?? null : null;

  return (
    <div>
      <PageHeader
        title="School fees"
actions={<button className="btn-primary btn-sm" onClick={() => setCreating(true)}><Plus className="h-4 w-4" strokeWidth={2} />Create term fees</button>}
      />
      <div className="mb-4 flex flex-wrap gap-2" role="tablist" aria-label="Term">
        {terms.map((x) => (
          <button key={x} role="tab" aria-selected={x === t} onClick={() => setTerm(x)} className={`pill border px-3 py-1.5 text-[13px] ${x === t ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft hover:border-ink/30'}`}>{x}</button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-3">
        <StatCard label={`Billed · ${t}`} value={formatMoney(billed)} sub={plural(bills.length, 'bill')} />
        <StatCard label="Collected" value={formatMoney(collected)} sub={billed ? `${Math.round((collected / billed) * 100)}%` : ''} />
        <StatCard label="Balance" value={formatMoney(round(billed - collected))} sub={`${unpaid.length} unpaid`} />
      </div>

      <div className="mt-5 grid grid-cols-1 gap-4 lg:grid-cols-5">
        <section className="card card-pad lg:col-span-3">
          <div className="flex flex-wrap items-center gap-2">
            {(['unpaid', 'paid'] as const).map((k) => (
              <button key={k} onClick={() => setTab(k)} className={`pill border px-3 py-1 text-[13px] ${tab === k ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft'}`}>
                {k === 'unpaid' ? `Unpaid (${unpaid.length})` : `Paid (${paidList.length})`}
              </button>
            ))}
            <label className="relative ml-auto">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" />
              <input className="input rounded-full py-1.5 pl-9 text-[13px]" placeholder="Search name, ID, bill no." value={q} onChange={(e) => setQ(e.target.value)} />
            </label>
          </div>
          {tab === 'unpaid' && unpaid.length > 0 && (
            <button className="btn-ghost btn-sm mt-3" onClick={remindAll} disabled={busy || !remindable.length}>
              <Bell className="h-4 w-4" strokeWidth={1.8} />
              {remindable.length ? `Remind all unpaid (${remindable.length})` : 'All reminded today'}
            </button>
          )}
          <ul className="mt-3 divide-y divide-ink/[0.06]">
            {list.length === 0 && <li className="py-8 text-center text-sm text-ink-muted">{bills.length ? 'Nothing here.' : `No ${t} bills yet`}</li>}
            {list.map((b) => {
              const late = b.balance > 0 && b.i.dueOn < today;
              return (
                <li key={b.i.id}>
                  <button onClick={() => setBillId(b.i.id)} className="-mx-2 flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-cream-soft">
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium text-ink">{b.st?.name ?? 'Student'}</span>
                      <span className="block truncate text-[12px] text-ink-muted">{className(b.st)} · {b.i.number} · due {formatDate(b.i.dueOn)}</span>
                    </span>
                    <span className="text-right">
                      <span className={`num block text-sm font-semibold ${late ? 'text-danger' : 'text-ink'}`}>{formatMoney(b.balance > 0 ? b.balance : b.i.total)}</span>
                      <span className="block text-[11px] text-ink-muted">{b.balance <= 0 ? 'Paid' : late ? 'Overdue' : b.paid > 0 ? 'Part paid' : 'Due'}</span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        </section>

        <section className="card card-pad lg:col-span-2">
          <CardHeader title="Fee for each class"/>
          <ul className="mt-3 divide-y divide-ink/[0.06]">
            {classes.length === 0 && <li className="py-6 text-center text-sm text-ink-muted">No classes yet. Set up your school first.</li>}
            {classes.map((k) => {
              const total = totalOf(k.id);
              const parts = structure[k.id]?.length ?? 0;
              return (
                <li key={k.id}>
                  <button onClick={() => setEditClass(k.id)} className="-mx-2 flex w-full items-center gap-3 rounded-xl px-2 py-2.5 text-left hover:bg-cream-soft">
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium text-ink">{k.name}</span>
                      <span className={`block text-[12px] ${total ? 'text-ink-muted' : 'text-brand'}`}>{total ? `${parts} part${parts === 1 ? '' : 's'} per term` : 'Not set yet'}</span>
                    </span>
                    {total ? <span className="num text-sm font-semibold">{formatMoney(total)}</span> : null}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {editClass && <ClassFeeModal classId={editClass} classes={classes} structure={structure} onClose={() => setEditClass(null)} onSaved={async () => { await loadStructure(); setEditClass(null); toast('Fee saved'); }} />}
      {creating && <CreateModal terms={terms} initialTerm={t} classes={classes} totalOf={totalOf} today={today} onClose={() => setCreating(false)} onDone={async (msg) => { await reload(); setCreating(false); toast(msg); }} />}
      {bill && <BillModal bill={bill} data={data} fees={fees} term={t} className={className(bill.st)} today={today} onClose={() => setBillId(null)} onChanged={reload} />}
    </div>
  );
}

function ClassFeeModal({ classId, classes, structure, onClose, onSaved }: { classId: string; classes: Cls[]; structure: Record<string, Item[]>; onClose: () => void; onSaved: () => Promise<void> }) {
  const cls = classes.find((k) => k.id === classId);
  const mine = structure[classId] ?? [];
  const [rows, setRows] = useState(mine.length ? mine.map((x) => ({ label: x.label, amount: String(x.amount) })) : [{ label: 'Tuition fee', amount: '' }]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const others = classes.filter((k) => k.id !== classId && (structure[k.id] ?? []).length);
  const total = rows.reduce((n, r) => n + (Number(r.amount) || 0), 0);
  const unused = SUGGEST.filter((x) => !rows.some((r) => r.label.trim().toLowerCase() === x.toLowerCase()));
  async function save() {
    const items = rows.filter((r) => r.label.trim() || r.amount).map((r) => ({ label: r.label.trim(), amount: Number(r.amount) || 0 }));
    if (items.some((x) => !x.label)) return setError('Give every part a name.');
    if (!items.length || !items.some((x) => x.amount > 0)) return setError('Add at least one part with an amount.');
    setBusy(true);
    try {
      await appApi('/api/app/owner/school-fees', { body: { action: 'structure', classId, items } });
      await onSaved();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal open onClose={onClose} title={`${cls?.name ?? 'Class'} fee`}footer={<><button className="btn-ghost btn-sm" onClick={onClose}>Cancel</button><button className="btn-primary btn-sm" onClick={save} disabled={busy}>Save</button></>}>
      {others.length > 0 && (
        <select className="select mb-3 text-[13px]" value="" onChange={(e) => e.target.value && setRows((structure[e.target.value] ?? []).map((x) => ({ label: x.label, amount: String(x.amount) })))} aria-label="Copy from">
          <option value="">Copy from another class…</option>
          {others.map((k) => <option key={k.id} value={k.id}>{k.name} · {formatMoney((structure[k.id] ?? []).reduce((n, x) => n + x.amount, 0))}</option>)}
        </select>
      )}
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <input className="input flex-1" value={r.label} placeholder="Fee part" onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            <input className="input num w-32" value={r.amount} inputMode="decimal" placeholder={`Amount (${currencyLabel()})`} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value.replace(/[^\d.]/g, '') } : x)))} />
            <button className="icon-btn h-8 w-8" onClick={() => setRows(rows.filter((_, j) => j !== i))} aria-label="Remove part"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-1.5">
        {unused.map((x) => <button key={x} className="pill border border-ink/15 px-2.5 py-0.5 text-[12px] text-ink-soft hover:border-ink/30" onClick={() => setRows([...rows, { label: x, amount: '' }])}>+ {x}</button>)}
        <button className="pill border border-ink/15 px-2.5 py-0.5 text-[12px] text-ink-soft hover:border-ink/30" onClick={() => setRows([...rows, { label: '', amount: '' }])}>+ Other</button>
      </div>
      <p className="mt-3 text-sm font-semibold">Total per term: <span className="num">{formatMoney(total)}</span></p>
      {error && <p className="mt-2 text-sm text-danger">{error}</p>}
    </Modal>
  );
}

function CreateModal({ terms, initialTerm, classes, totalOf, today, onClose, onDone }: { terms: string[]; initialTerm: string; classes: Cls[]; totalOf: (id: string) => number; today: string; onClose: () => void; onDone: (msg: string) => Promise<void> }) {
  const [term, setTerm] = useState(initialTerm);
  const [picked, setPicked] = useState<string[]>(classes.map((k) => k.id));
  const [dueOn, setDueOn] = useState(addDays(today, 15));
  const [preview, setPreview] = useState<{ bills: number; total: number; alreadyBilled: number; classesWithoutFees: number; emptyClasses?: string[] } | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const reset = () => setPreview(null);
  async function go(dry: boolean) {
    setError('');
    if (!picked.length) return setError('Choose at least one class.');
    setBusy(true);
    try {
      if (dry) {
        const r = await appApi<{ preview: NonNullable<typeof preview> }>('/api/app/owner/school-fees', { body: { action: 'create', term, classIds: picked, dueOn, preview: true } });
        setPreview(r.preview);
      } else {
        const r = await appApi<{ created: number; total: number }>('/api/app/owner/school-fees', { body: { action: 'create', term, classIds: picked, dueOn } });
        await onDone(`${plural(r.created, 'bill')} created · ${formatMoney(r.total)} for ${term}`);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Modal
      open
      onClose={onClose}
      title="Create term fees"
footer={<><button className="btn-ghost btn-sm" onClick={onClose}>Cancel</button>{preview ? <button className="btn-primary btn-sm" onClick={() => go(false)} disabled={busy || !preview.bills}>{preview.bills ? `Create ${plural(preview.bills, 'bill')}` : 'Nothing to create'}</button> : <button className="btn-primary btn-sm" onClick={() => go(true)} disabled={busy || !term}>Check</button>}</>}
    >
      <div className="space-y-4">
        <Field label="Term">
          <select className="select" value={term} onChange={(e) => { setTerm(e.target.value); reset(); }}>{terms.map((x) => <option key={x} value={x}>{x}</option>)}</select>
        </Field>
        <Field label="Due date">
          <input type="date" className="input" value={dueOn} min={today} onChange={(e) => { setDueOn(e.target.value); reset(); }} />
        </Field>
        <div>
          <div className="mb-1.5 text-[13px] font-medium text-ink">Classes</div>
          <div className="flex flex-wrap gap-1.5">
            {classes.map((k) => {
              const on = picked.includes(k.id);
              return (
                <button key={k.id} aria-pressed={on} onClick={() => { setPicked(on ? picked.filter((x) => x !== k.id) : [...picked, k.id]); reset(); }} className={`pill border px-3 py-1 text-[13px] ${on ? 'border-brand bg-brand text-white' : 'border-ink/15 text-ink-soft'}`}>
                  {k.name}{totalOf(k.id) ? '' : ' · no fee'}
                </button>
              );
            })}
          </div>
        </div>
        {preview && (
          <div className="rounded-2xl border border-ink/10 bg-cream-soft p-3 text-sm">
            <div className="font-display text-lg font-bold">{plural(preview.bills, 'bill')} · {formatMoney(preview.total)}</div>
            <div className="text-[13px] text-ink-muted">
              {[
                preview.emptyClasses?.length ? `No students yet in ${preview.emptyClasses.join(', ')}` : '',
                preview.alreadyBilled ? `${preview.alreadyBilled} students already have their ${term} bill` : '',
                preview.classesWithoutFees ? `${preview.classesWithoutFees} class${preview.classesWithoutFees === 1 ? ' has' : 'es have'} no fee set` : '',
              ].filter(Boolean).join(' · ') || `Due ${formatDate(dueOn)}`}
            </div>
          </div>
        )}
        {error && <p className="text-sm text-danger">{error}</p>}
      </div>
    </Modal>
  );
}

function BillModal({ bill, data, fees, term, className, today, onClose, onChanged }: {
  bill: { i: Inv; st?: Stu; paid: number; balance: number }; data: { institute: { name: string }; branding: { logoUrl: string | null; website: string; signatory: string; address: string; phone: string; email: string } | null; [k: string]: unknown };
  fees: Fees; term: string; className: string; today: string; onClose: () => void; onChanged: () => Promise<unknown>;
}) {
  const toast = useToast();
  const { i, st, paid, balance } = bill;
  const [mode, setMode] = useState<'' | 'pay' | 'edit'>('');
  const [amount, setAmount] = useState(String(balance));
  const [method, setMethod] = useState('cash');
  const [reference, setReference] = useState('');
  const [items, setItems] = useState(i.items.map((x) => ({ label: x.label, amount: String(x.amount) })));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const pays = fees.payments.filter((p) => p.invoiceId === i.id).sort((a, b) => a.paidOn.localeCompare(b.paidOn) || a.number.localeCompare(b.number));
  const late = balance > 0 && i.dueOn < today;
  const remindedToday = sameDay(fees.reminded[i.id], today);
  const b = data.branding;
  const inst: Inst = { name: data.institute.name, address: b?.address, phone: b?.phone, email: b?.email, website: b?.website, logoUrl: b?.logoUrl, signatory: b?.signatory };
  const payment = data.payment as { upiId?: string } | undefined;
  const doc = {
    number: i.number, title: `${term} fee`, issuedOn: i.issuedOn, dueOn: i.dueOn, items: i.items, total: i.total, paid, balance, status: i.status,
    student: { name: st?.name ?? 'Student', code: st?.code ?? '', section: className, parent: st?.parentName },
    payments: pays.map((p) => ({ number: p.number, amount: p.amount, method: p.method, paidOn: p.paidOn, reference: p.reference })),
    upiId: payment?.upiId, today,
  };
  async function run(key: string, body: Record<string, unknown>, done: string) {
    setError('');
    setBusy(key);
    try {
      await appApi('/api/app/owner/school-fees', { body });
      await onChanged();
      setMode('');
      toast(done);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy('');
    }
  }
  return (
    <Modal open onClose={onClose} title={`${st?.name ?? 'Student'} · ${term}`} description={`${className} · ${i.number}`} size="lg">
      <div className={`rounded-2xl border p-4 ${balance <= 0 ? 'border-green/40 bg-green/5' : late ? 'border-danger/40' : 'border-ink/10'}`}>
        <div className="text-[12px] text-ink-muted">{balance <= 0 ? 'Fully paid' : 'Balance due'}</div>
        <div className={`num font-display text-2xl font-bold ${late ? 'text-danger' : balance <= 0 ? 'text-green' : ''}`}>{formatMoney(balance <= 0 ? i.total : balance)}</div>
        <div className="text-[13px] text-ink-muted">Total {formatMoney(i.total)}{paid > 0 ? ` · paid ${formatMoney(paid)}` : ''} · due {formatDate(i.dueOn)}</div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button className="btn-ghost btn-sm" onClick={() => printHtml(invoiceHtml(inst, doc))}><Printer className="h-4 w-4" />Invoice</button>
        {balance > 0 && (
          <button className="btn-ghost btn-sm" disabled={remindedToday || !!busy} onClick={() => run('remind', { action: 'remind', invoiceIds: [i.id] }, 'Reminder sent')}>
            <Bell className="h-4 w-4" />{remindedToday ? 'Reminded today' : 'Send reminder'}
          </button>
        )}
        {balance > 0 && mode !== 'pay' && <button className="btn-primary btn-sm" onClick={() => { setMode('pay'); setAmount(String(balance)); setReference(''); }}><Wallet className="h-4 w-4" />Record payment</button>}
      </div>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      {mode === 'pay' && (
        <div className="mt-4 grid gap-3 rounded-2xl border border-ink/10 p-4 sm:grid-cols-3">
          <Field label={`Amount (${currencyLabel()})`} hint="Part payments are fine."><input className="input num" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
          <Field label="Paid by"><select className="select" value={method} onChange={(e) => setMethod(e.target.value)}>{Object.entries(METHODS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></Field>
          <Field label="Reference (optional)"><input className="input" value={reference} maxLength={80} onChange={(e) => setReference(e.target.value)} placeholder="UPI ref, cheque no." /></Field>
          <div className="flex gap-2 sm:col-span-3">
            <button className="btn-ghost btn-sm" onClick={() => setMode('')}>Cancel</button>
            <button className="btn-primary btn-sm" disabled={!!busy} onClick={() => run('pay', { action: 'pay', invoiceId: i.id, amount: Number(amount || balance), method, reference }, 'Payment saved · receipt ready')}>Save payment</button>
          </div>
        </div>
      )}
      <div className="mt-5 flex items-center justify-between">
        <h3 className="text-sm font-semibold">Fee parts</h3>
        {mode !== 'edit' && <button className="text-[13px] font-semibold text-brand" onClick={() => { setMode('edit'); setItems(i.items.map((x) => ({ label: x.label, amount: String(x.amount) }))); }}>Edit for this student</button>}
      </div>
      {mode === 'edit' ? (
        <div className="mt-2 space-y-2">
          {items.map((r, k) => (
            <div key={k} className="flex items-center gap-2">
              <input className="input flex-1" value={r.label} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, label: e.target.value } : x)))} />
              <input className="input num w-32" inputMode="decimal" value={r.amount} onChange={(e) => setItems(items.map((x, j) => (j === k ? { ...x, amount: e.target.value.replace(/[^\d.]/g, '') } : x)))} />
              <button className="icon-btn h-8 w-8" onClick={() => setItems(items.filter((_, j) => j !== k))} aria-label="Remove part"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <button className="text-[13px] font-semibold text-brand" onClick={() => setItems([...items, { label: '', amount: '' }])}>+ Add part</button>
          <div className="flex gap-2">
            <button className="btn-ghost btn-sm" onClick={() => setMode('')}>Cancel</button>
            <button className="btn-primary btn-sm" disabled={!!busy} onClick={() => run('edit', { action: 'edit', invoiceId: i.id, items: items.filter((x) => x.label.trim() || x.amount).map((x) => ({ label: x.label.trim(), amount: Number(x.amount) || 0 })) }, 'Bill updated')}>Save</button>
          </div>
        </div>
      ) : (
        <table className="mt-2 w-full text-[13px]">
          <tbody>
            {i.items.map((x, k) => <tr key={k} className="border-b border-ink/[0.06]"><td className="py-1.5">{x.label}</td><td className="num py-1.5 text-right">{formatMoney(x.amount)}</td></tr>)}
            <tr><td className="py-1.5 font-semibold">Total</td><td className="num py-1.5 text-right font-semibold">{formatMoney(i.total)}</td></tr>
          </tbody>
        </table>
      )}
      <h3 className="mt-5 text-sm font-semibold">Payments</h3>
      {pays.length === 0 ? (
        <p className="mt-1 text-[13px] text-ink-muted">{i.status === 'paid' ? 'Marked paid on the Fees page.' : 'No payments yet.'}</p>
      ) : (
        <ul className="mt-1 divide-y divide-ink/[0.06]">
          {pays.map((p, k) => {
            const after = Math.max(0, round(i.total - pays.slice(0, k + 1).reduce((n, x) => n + x.amount, 0)));
            return (
              <li key={p.id} className="flex items-center gap-3 py-2 text-[13px]">
                <span className="flex-1">{p.number} · {formatDate(p.paidOn)} · {METHODS[p.method] ?? p.method}{p.reference ? ` · ${p.reference}` : ''}</span>
                <span className="num font-semibold">{formatMoney(p.amount)}</span>
                <button className="icon-btn h-8 w-8" onClick={() => printHtml(receiptHtml(inst, doc, doc.payments[k], after))} aria-label={`Print receipt ${p.number}`}><Printer className="h-4 w-4" /></button>
              </li>
            );
          })}
        </ul>
      )}
    </Modal>
  );
}
