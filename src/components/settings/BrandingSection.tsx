'use client';

import { ImageUp, Trash2 } from 'lucide-react';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import { CenterLogo } from '@/components/ui/CenterLogo';
import { CardHeader, Field } from '@/components/ui/primitives';
import { useToast } from '@/components/ui/Toast';
import { LOGO_TYPES, logoToDataUrl } from '@/lib/image';
import { useStore } from '@/lib/store';
import type { Branding } from '@/lib/types';

const GSTIN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

/** Settings → Branding: the logo and GSTIN that appear on every invoice, receipt, report card and result sheet. */
export function BrandingSection() {
  const toast = useToast();
  const { center, updateCenter, invoices } = useStore();
  const branding: Branding = { logo: '', gstin: '', ...center.branding };
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [gstin, setGstin] = useState(branding.gstin);
  const [gstError, setGstError] = useState('');
  useEffect(() => setGstin(center.branding?.gstin ?? ''), [center.branding?.gstin]);
  const [titles, setTitles] = useState({ reportTitle: branding.reportTitle ?? '', sheetTitle: branding.sheetTitle ?? '' });
  useEffect(
    () => setTitles({ reportTitle: center.branding?.reportTitle ?? '', sheetTitle: center.branding?.sheetTitle ?? '' }),
    [center.branding?.reportTitle, center.branding?.sheetTitle],
  );
  const titlesChanged = titles.reportTitle.trim() !== (branding.reportTitle ?? '') || titles.sheetTitle.trim() !== (branding.sheetTitle ?? '');

  const save = (patch: Partial<Branding>) => updateCenter({ branding: { ...branding, ...patch } });

  async function take(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      save({ logo: await logoToDataUrl(file) });
      toast('Logo saved — it’s on your invoices and reports now');
    } catch (e) {
      toast(e instanceof Error ? e.message : 'Could not use that image.', 'error');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  }

  const sampleInvoice = invoices[0];

  return (
    <section id="branding" className="card card-pad scroll-mt-24">
      <CardHeader title="Branding" sub="Your logo and titles on invoices, receipts, report cards and result sheets." />

      <div className="mt-5 grid grid-cols-1 gap-5 md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <div>
          <span className="label">Logo</span>
          <div
            role="button"
            tabIndex={0}
            onClick={() => input.current?.click()}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && input.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragging(false);
              take(e.dataTransfer.files?.[0]);
            }}
            className={`flex min-h-[156px] cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed p-5 text-center transition ${
              dragging ? 'border-ink bg-cream-soft' : 'border-ink/15 hover:border-ink/35 hover:bg-cream-soft/50'
            }`}
          >
            {branding.logo ? (
              <CenterLogo center={center} size={72} />
            ) : (
              <ImageUp className="h-7 w-7 text-ink-muted" strokeWidth={1.6} />
            )}
            <span className="text-[13px] text-ink-soft">
              {busy ? 'Saving…' : branding.logo ? 'Click or drop an image to replace' : <><span className="font-semibold text-ink">Upload your logo</span> or drop it here</>}
            </span>
            <span className="text-[12px] text-ink-muted">PNG with a transparent background works best · JPG, WebP or SVG also fine</span>
          </div>
          <input
            ref={input}
            type="file"
            accept={LOGO_TYPES.join(',')}
            className="hidden"
            onChange={(e) => take(e.target.files?.[0])}
          />
          {branding.logo && (
            <button
              className="mt-2 inline-flex items-center gap-1.5 text-[13px] font-medium text-danger hover:underline"
              onClick={() => {
                save({ logo: '' });
                toast('Logo removed', 'info');
              }}
            >
              <Trash2 className="h-3.5 w-3.5" strokeWidth={1.8} />
              Remove logo
            </button>
          )}

          <form
            className="mt-5"
            onSubmit={(e) => {
              e.preventDefault();
              const v = gstin.trim().toUpperCase();
              if (v && !GSTIN.test(v)) return setGstError('That doesn’t look like a 15-character GSTIN, e.g. 33ABCDE1234F1Z5.');
              setGstError('');
              save({ gstin: v });
              toast(v ? 'GSTIN saved — printed on invoices' : 'GSTIN removed');
            }}
          >
            <Field label="GSTIN (optional)" error={gstError} hint="Printed on invoices if you’re GST-registered">
              <div className="flex gap-2">
                <input className="input num uppercase" maxLength={15} value={gstin} onChange={(e) => setGstin(e.target.value)} placeholder="33ABCDE1234F1Z5" />
                <button className="btn-ghost btn-sm" type="submit" disabled={gstin.trim().toUpperCase() === branding.gstin}>
                  Save
                </button>
              </div>
            </Field>
          </form>

          <form
            className="mt-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              save({ reportTitle: titles.reportTitle.trim(), sheetTitle: titles.sheetTitle.trim() });
              toast('Titles saved — printed on your reports now');
            }}
          >
            <Field label="Report card title" hint="Top right of every report card. Leave blank for “Progress report”.">
              <input
                className="input"
                maxLength={40}
                value={titles.reportTitle}
                onChange={(e) => setTitles((t) => ({ ...t, reportTitle: e.target.value }))}
                placeholder="Progress report"
              />
            </Field>
            <Field label="Result sheet title" hint="Top right of exam result sheets. Leave blank for “Result sheet”.">
              <input
                className="input"
                maxLength={40}
                value={titles.sheetTitle}
                onChange={(e) => setTitles((t) => ({ ...t, sheetTitle: e.target.value }))}
                placeholder="Result sheet"
              />
            </Field>
            <button className="btn-ghost btn-sm" type="submit" disabled={!titlesChanged}>
              Save titles
            </button>
          </form>
        </div>

        {/* A live preview of the document header, so owners see exactly what parents will see. */}
        <div>
          <span className="label">Preview</span>
          <div className="rounded-2xl border border-ink/10 bg-white p-5 shadow-soft">
            <div className="flex items-start justify-between gap-4 border-b-2 border-ink pb-4">
              <div className="flex min-w-0 items-center gap-3">
                <CenterLogo center={center} size={44} />
                <div className="min-w-0">
                  <div className="truncate font-display text-[15px] font-extrabold tracking-tight">{center.name}</div>
                  <div className="truncate text-[11px] text-ink-muted">{[center.address, center.city].filter(Boolean).join(', ') || 'Add your address in Center profile'}</div>
                </div>
              </div>
              <div className="shrink-0 text-right">
                <div className="font-display text-[13px] font-extrabold uppercase tracking-[0.14em]">Invoice</div>
                <div className="num text-[11px] text-ink-muted">{sampleInvoice?.number ?? `${center.billing.prefix || center.code}-0000-001`}</div>
              </div>
            </div>
            <div className="mt-3 space-y-1.5">
              <div className="h-2 w-2/3 rounded-full bg-ink/[0.07]" />
              <div className="h-2 w-1/2 rounded-full bg-ink/[0.07]" />
              <div className="h-2 w-3/5 rounded-full bg-ink/[0.07]" />
            </div>
          </div>
          {sampleInvoice && (
            <Link href={`/print/invoice/${sampleInvoice.id}`} target="_blank" className="mt-2 inline-block text-[13px] font-semibold text-ink hover:underline">
              Open a real invoice →
            </Link>
          )}
        </div>
      </div>
    </section>
  );
}
