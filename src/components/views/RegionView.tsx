'use client';

import { Check } from 'lucide-react';
import { useCallback, useEffect, useState } from 'react';
import { Field, PageHeader } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { appApi, forgetAppMe, useAppMe } from '@/lib/appApi';

interface Country { code: string; name: string; currency: string; symbol: string; dial: string; zones: string[] }
interface Bank { accountName: string; bankName: string; accountNumber: string; bankCode: string; note: string }
interface Payment { bank: Bank; link: { url: string; label: string }; upiButton: boolean }
interface Tax { enabled: boolean; name: string; percent: number; since: string }
interface Data { countries: Country[]; region: { country: string; timeZone: string; symbol: string }; payment: Payment; tax: Tax }

const zoneLabel = (z: string) => z.split('/').slice(1).join(' / ').replace(/_/g, ' ') || z;

export function Toggle({ on, onChange, label }: { on: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => onChange(!on)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${on ? 'bg-brand' : 'bg-cream-line'}`}
    >
      <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition-all ${on ? 'left-[22px]' : 'left-0.5'}`} />
    </button>
  );
}

function useSaver(reload: () => Promise<void>) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function save(body: Record<string, unknown>, done: (r: Record<string, unknown>) => string) {
    setBusy(true);
    setError('');
    try {
      const r = await appApi<Record<string, unknown>>('/api/app/owner/region', { body });
      await reload();
      toast(done(r), 'success');
      return true;
    } catch (e) {
      setError((e as Error).message);
      return false;
    } finally {
      setBusy(false);
    }
  }
  return { busy, error, save };
}

function SaveButton({ busy, disabled }: { busy: boolean; disabled: boolean }) {
  return (
    <button className="btn btn-primary mt-4" disabled={disabled || busy}>
      <Check className="h-4 w-4" /> {busy ? 'Saving…' : 'Save'}
    </button>
  );
}

/** Same as the phone app's "Country & payments": country (currency, time zone, phone format), how parents pay, tax. */
export function RegionView() {
  const { me, error: meError } = useAppMe();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(() => appApi<Data>('/api/app/owner/region').then(setData).catch((e) => setError((e as Error).message)), []);
  useEffect(() => {
    if (me) load();
  }, [me, load]);
  if (!data) return <div className={`card card-pad text-sm ${meError || error ? 'text-danger' : 'text-ink-muted'}`}>{meError || error || 'Loading…'}</div>;
  return (
    <div>
      <PageHeader title="Country & payments"/>
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <CountryCard key={`c${JSON.stringify(data.region)}`} data={data} reload={load} />
          <TaxCard key={`t${JSON.stringify(data.tax)}`} data={data} reload={load} />
        </div>
        <PaymentCard key={`p${JSON.stringify(data.payment)}`} data={data} reload={load} />
      </div>
    </div>
  );
}

function CountryCard({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const [country, setCountry] = useState(data.region.country);
  const c = data.countries.find((x) => x.code === country) ?? data.countries[0];
  const [zone, setZone] = useState(data.region.timeZone);
  const [symbol, setSymbol] = useState(data.region.symbol.trim());
  const tz = c.zones.includes(zone) ? zone : c.zones[0];
  const changed = country !== data.region.country || tz !== data.region.timeZone || symbol !== data.region.symbol.trim();
  const { busy, error, save } = useSaver(reload);
  function pick(code: string) {
    const n = data.countries.find((x) => x.code === code);
    setCountry(code);
    if (n) {
      setZone(n.zones[0]);
      setSymbol(n.symbol.trim());
    }
  }
  return (
    <form
      className="card card-pad"
      onSubmit={async (e) => {
        e.preventDefault();
        const ok = await save({ action: 'region', country, timeZone: tz, symbol: symbol.trim() === c.symbol.trim() ? '' : symbol.trim() }, () => 'Saved');
        if (ok) {
          forgetAppMe();
          window.location.reload();
        }
      }}
    >
      <h2 className="h2">Country</h2>
      <div className="mt-4 space-y-3">
        <Field label="Country">
          <select className="select" value={country} onChange={(e) => pick(e.target.value)}>
            {data.countries.map((x) => <option key={x.code} value={x.code}>{x.name} ({x.currency} · +{x.dial})</option>)}
          </select>
        </Field>
        {c.zones.length > 1 && (
          <Field label="Time zone">
            <select className="select" value={tz} onChange={(e) => setZone(e.target.value)}>
              {c.zones.map((z) => <option key={z} value={z}>{zoneLabel(z)}</option>)}
            </select>
          </Field>
        )}
        <Field label="Money symbol" hint={`${c.currency}`}>
          <input className="input" value={symbol} onChange={(e) => setSymbol(e.target.value.slice(0, 6))} />
        </Field>
        <p className="text-[13px] text-ink-muted">Phone numbers: +{c.dial}. Time zone: {zoneLabel(tz)}.</p>
      </div>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <SaveButton busy={busy} disabled={!changed} />
    </form>
  );
}

function PaymentCard({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const p0 = data.payment;
  const india = data.region.country === 'IN';
  const [bank, setBank] = useState<Bank>(p0.bank);
  const [url, setUrl] = useState(p0.link.url);
  const [label, setLabel] = useState(p0.link.label);
  const [upi, setUpi] = useState(p0.upiButton);
  const setB = (k: keyof Bank) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setBank((b) => ({ ...b, [k]: e.target.value }));
  const changed = JSON.stringify(bank) !== JSON.stringify(p0.bank) || url !== p0.link.url || label !== p0.link.label || upi !== p0.upiButton;
  const { busy, error, save } = useSaver(reload);
  return (
    <form
      className="card card-pad h-fit"
      onSubmit={(e) => {
        e.preventDefault();
        save({ action: 'payment', bank, link: { url, label }, upiButton: upi }, () => 'Saved');
      }}
    >
      <h2 className="h2">How parents pay</h2>
      {india && (
        <div className="mt-4 flex items-center gap-3 rounded-xl bg-cream-soft px-3.5 py-3">
          <div className="flex-1">
            <div className="text-sm font-semibold">“Pay by UPI” button</div>
            <div className="text-[13px] text-ink-muted">Uses the UPI ID from Settings</div>
          </div>
          <Toggle on={upi} onChange={setUpi} label="Pay by UPI button" />
        </div>
      )}
      <h3 className="mt-5 text-sm font-semibold">Bank details</h3>
      <div className="mt-2 grid gap-3 sm:grid-cols-2">
        <Field label="Account name"><input className="input" maxLength={100} placeholder="e.g. Star Dance Academy" value={bank.accountName} onChange={setB('accountName')} /></Field>
        <Field label="Bank"><input className="input" maxLength={100} placeholder={india ? 'e.g. HDFC Bank, Anna Nagar' : 'e.g. Emirates NBD'} value={bank.bankName} onChange={setB('bankName')} /></Field>
        <Field label={india ? 'Account number' : 'Account number / IBAN'}><input className="input uppercase" maxLength={40} value={bank.accountNumber} onChange={setB('accountNumber')} /></Field>
        <Field label={india ? 'IFSC' : 'Bank code (SWIFT / sort code / routing no.)'}><input className="input uppercase" maxLength={40} value={bank.bankCode} onChange={setB('bankCode')} /></Field>
      </div>
      <Field label="Note for parents (optional)" className="mt-3">
        <textarea className="input min-h-[72px]" maxLength={300} placeholder="e.g. Cash also accepted at the front desk." value={bank.note} onChange={setB('note')} />
      </Field>
      <h3 className="mt-5 text-sm font-semibold">Payment link (optional)</h3>
      <div className="mt-2 space-y-3">
        <Field label="Link" hint="Razorpay, PayPal or Stripe link">
          <input className="input" type="url" maxLength={300} placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />
        </Field>
        {url.trim() && (
          <Field label="Button text"><input className="input" placeholder="Pay now" value={label} onChange={(e) => setLabel(e.target.value.slice(0, 30))} /></Field>
        )}
      </div>
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <SaveButton busy={busy} disabled={!changed} />
    </form>
  );
}

function TaxCard({ data, reload }: { data: Data; reload: () => Promise<void> }) {
  const t0 = data.tax;
  const india = data.region.country === 'IN';
  const [enabled, setEnabled] = useState(t0.enabled);
  const [name, setName] = useState(t0.name || (india ? 'GST' : 'VAT'));
  const [percent, setPercent] = useState(t0.percent ? String(t0.percent) : '');
  const changed = enabled !== t0.enabled || (enabled && (name !== t0.name || Number(percent) !== t0.percent));
  const { busy, error, save } = useSaver(reload);
  return (
    <form
      className="card card-pad"
      onSubmit={(e) => {
        e.preventDefault();
        save({ action: 'tax', enabled, name: name.trim(), percent: Number(percent) || 0 }, (r) =>
          enabled ? (Number(r.added) ? `Saved. Added to ${r.added} unpaid bill${r.added === 1 ? '' : 's'}.` : 'Saved') : 'Tax switched off',
        );
      }}
    >
      <div className="flex items-center gap-3">
        <div className="flex-1">
          <h2 className="h2">Tax on fees</h2>
          <p className="mt-0.5 text-[13px] text-ink-muted">{enabled ? `On: ${name} ${percent || 0}% added to new bills` : 'Off: bills show the fee only'}</p>
        </div>
        <Toggle on={enabled} onChange={setEnabled} label="Tax on fees" />
      </div>
      {enabled && (
        <div className="mt-4 space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Name"><input className="input" placeholder={india ? 'GST' : 'VAT'} value={name} onChange={(e) => setName(e.target.value.slice(0, 20))} /></Field>
            <Field label="Percent (%)"><input className="input" inputMode="decimal" placeholder={india ? '18' : '5'} value={percent} onChange={(e) => setPercent(e.target.value.replace(/[^\d.]/g, '').slice(0, 5))} /></Field>
          </div>
          <p className="text-[13px] text-ink-muted">
            Added once as its own line (e.g. “{name || 'VAT'} {percent || 5}%”) to unpaid bills issued from {t0.enabled && t0.since ? 'when you switched it on' : 'today'}. Bills already paid or part-paid are left as they are.
          </p>
        </div>
      )}
      {error && <p className="mt-3 text-sm text-danger">{error}</p>}
      <SaveButton busy={busy} disabled={!changed} />
    </form>
  );
}
