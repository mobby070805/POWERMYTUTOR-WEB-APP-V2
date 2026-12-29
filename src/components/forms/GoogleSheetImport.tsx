'use client';

import { Loader2, Sheet } from 'lucide-react';
import { useState } from 'react';

/**
 * "From Google Sheets": paste a sheet's link and its first tab (or the tab in the link) is read as
 * CSV through our server. The sheet must be shared "Anyone with the link can view".
 */
export function GoogleSheetImport({ onLoaded }: { onLoaded: (csv: string) => void }) {
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function load(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const res = await fetch('/api/import/sheet', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ url }),
    }).catch(() => null);
    const json = (await res?.json().catch(() => ({}))) as { csv?: string; error?: string } | undefined;
    setBusy(false);
    if (!res || !res.ok || json?.csv === undefined) return setError(json?.error || 'Couldn’t reach the server. Try again.');
    if (!json.csv.trim()) return setError('That sheet is empty.');
    onLoaded(json.csv);
    setOpen(false);
    setUrl('');
  }

  if (!open) {
    return (
      <button type="button" className="inline-flex items-center gap-1.5 text-[13px] font-medium text-ink hover:underline" onClick={() => setOpen(true)}>
        <Sheet className="h-4 w-4" strokeWidth={1.8} />
        From Google Sheets
      </button>
    );
  }

  return (
    <form onSubmit={load} className="mt-3 w-full rounded-2xl border border-ink/10 p-3" noValidate>
      <label className="text-[13px] font-semibold text-ink" htmlFor="sheet-url">
        Google Sheets link
      </label>
      <div className="mt-1.5 flex flex-col gap-2 sm:flex-row">
        <input
          id="sheet-url"
          autoFocus
          className={`input flex-1 text-[13px] ${error ? 'input-error' : ''}`}
          placeholder="https://docs.google.com/spreadsheets/d/…"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
        />
        <div className="flex gap-2">
          <button className="btn-ink btn-sm" disabled={busy || !url.trim()}>
            {busy && <Loader2 className="h-4 w-4 animate-spin" />}
            Load
          </button>
          <button type="button" className="btn-ghost btn-sm" onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </div>
      {error ? (
        <p className="mt-2 text-[12px] font-medium text-danger">{error}</p>
      ) : (
        <p className="mt-2 text-[12px] text-ink-muted">
          In Google Sheets: <span className="font-medium text-ink">Share → General access → “Anyone with the link” → Viewer</span>, then copy the link here. The
          open tab is used.
        </p>
      )}
    </form>
  );
}
