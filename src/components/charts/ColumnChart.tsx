'use client';

import { useState } from 'react';

export interface Column {
  label: string;
  value: number;
  detail?: string;
}

/** Single-series columns: ≤24px bars, 4px rounded tops, value on the cap, hover tooltip. */
export function ColumnChart({
  data,
  height = 180,
  format = (v: number) => String(v),
  highlight,
}: {
  data: Column[];
  height?: number;
  format?: (v: number) => string;
  highlight?: (c: Column) => boolean;
}) {
  const [hover, setHover] = useState<number | null>(null);
  const max = Math.max(1, ...data.map((d) => d.value));
  const plotH = height - 40;

  return (
    <div className="relative flex w-full items-end gap-1 sm:gap-2" style={{ height }}>
      <div className="pointer-events-none absolute inset-x-0 bottom-6 border-t border-cream-line" />
      {data.map((d, i) => {
        const h = d.value === 0 ? 0 : Math.max(4, (d.value / max) * plotH);
        const strong = highlight ? highlight(d) : true;
        return (
          <div
            key={d.label}
            className="relative flex h-full flex-1 flex-col items-center justify-end"
            onPointerEnter={() => setHover(i)}
            onPointerLeave={() => setHover(null)}
          >
            <span className="num mb-1 text-[11px] font-semibold text-ink">{format(d.value)}</span>
            <div
              className={`w-full max-w-[24px] rounded-t-[4px] transition-opacity ${strong ? 'bg-brand' : 'bg-brand/25'} ${
                hover !== null && hover !== i ? 'opacity-40' : ''
              }`}
              style={{ height: h }}
            />
            <span className="mt-1.5 h-[18px] truncate text-[11px] text-ink-muted">{d.label}</span>
            {hover === i && d.detail && (
              <div className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-lg border border-ink/10 bg-white px-2.5 py-1.5 text-[12px] text-ink shadow-lift">
                {d.detail}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Horizontal bars for ranked lists (e.g. batch averages). */
export function BarList({
  rows,
  max = 100,
  format = (v: number) => `${v.toFixed(1).replace(/\.0$/, '')}%`,
  marker,
}: {
  rows: { label: string; sub?: string; value: number | null; href?: string }[];
  max?: number;
  format?: (v: number) => string;
  marker?: { value: number; label: string };
}) {
  return (
    <div className="space-y-3">
      {rows.map((r) => (
        <div key={r.label}>
          <div className="mb-1 flex items-baseline justify-between gap-3 text-[13px]">
            <span className="min-w-0 truncate font-medium text-ink">
              {r.label}
              {r.sub && <span className="ml-1.5 font-normal text-ink-muted">{r.sub}</span>}
            </span>
            <span className="num shrink-0 font-semibold text-ink">{r.value === null ? '—' : format(r.value)}</span>
          </div>
          <div className="relative h-2 rounded-full bg-ink/[0.06]">
            <div
              className="h-full rounded-full bg-brand transition-[width] duration-700"
              style={{ width: `${r.value === null ? 0 : Math.min(100, (r.value / max) * 100)}%` }}
            />
            {marker && (
              <div
                className="absolute -top-0.5 h-3 w-px bg-danger/60"
                style={{ left: `${(marker.value / max) * 100}%` }}
                title={marker.label}
              />
            )}
          </div>
        </div>
      ))}
    </div>
  );
}
