'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

export interface LineSeries {
  id: string;
  label: string;
  /** 'focus' = green 2px line with dots; 'context' = muted gray dashed comparison line. */
  tone: 'focus' | 'ink' | 'context';
  values: (number | null)[];
}

interface Props {
  labels: string[];
  details?: string[];
  series: LineSeries[];
  height?: number;
  reference?: { value: number; label: string };
  yMin?: number;
  yMax?: number;
  unit?: string;
}

const STROKE = { focus: '#168A4C', ink: '#EA5A2A', context: '#A8A29E' };
const PAD = { top: 16, right: 40, bottom: 26, left: 34 };

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export function LineChart({ labels, details, series, height = 240, reference, yMin, yMax, unit = '%' }: Props) {
  const [ref, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const n = labels.length;

  const { lo, hi, ticks } = useMemo(() => {
    const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
    if (reference) all.push(reference.value);
    let lo = yMin ?? Math.max(0, Math.floor((Math.min(...all, 100) - 5) / 10) * 10);
    let hi = yMax ?? Math.min(100, Math.ceil((Math.max(...all, 0) + 5) / 10) * 10);
    if (!all.length) {
      lo = 0;
      hi = 100;
    }
    if (hi - lo < 20) lo = Math.max(0, hi - 20);
    const step = hi - lo > 50 ? 20 : 10;
    const ticks: number[] = [];
    for (let t = Math.ceil(lo / step) * step; t <= hi; t += step) ticks.push(t);
    return { lo, hi, ticks };
  }, [series, reference, yMin, yMax]);

  const innerW = Math.max(0, width - PAD.left - PAD.right);
  const innerH = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (n <= 1 ? innerW / 2 : (i / (n - 1)) * innerW);
  const y = (v: number) => PAD.top + innerH - ((v - lo) / (hi - lo || 1)) * innerH;

  const paths = series.map((s) => {
    let d = '';
    let pen = false;
    s.values.forEach((v, i) => {
      if (v === null) {
        pen = false;
        return;
      }
      d += `${pen ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
      pen = true;
    });
    return d;
  });

  const labelEvery = Math.max(1, Math.ceil(n / Math.max(1, Math.floor(innerW / 64))));

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const rect = (e.target as SVGRectElement).getBoundingClientRect();
    const px = e.clientX - rect.left;
    const i = n <= 1 ? 0 : Math.round((px / rect.width) * (n - 1));
    setHover(Math.max(0, Math.min(n - 1, i)));
  }

  const focus = series.find((s) => s.tone !== 'context');
  const lastIdx = focus ? focus.values.map((v, i) => (v === null ? -1 : i)).filter((i) => i >= 0).pop() : undefined;

  return (
    <div ref={ref} className="relative w-full select-none" style={{ height }}>
      {width > 0 && n > 0 && (
        <svg width={width} height={height} role="img" aria-label={series.map((s) => s.label).join(' vs ')}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={PAD.left} x2={width - PAD.right} y1={y(t)} y2={y(t)} stroke="#EAE4DA" strokeWidth={1} />
              <text x={PAD.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-ink-muted text-[11px] num">
                {t}
              </text>
            </g>
          ))}
          {reference && reference.value >= lo && reference.value <= hi && (
            <g>
              <line
                x1={PAD.left}
                x2={width - PAD.right}
                y1={y(reference.value)}
                y2={y(reference.value)}
                stroke="#B42318"
                strokeOpacity={0.45}
                strokeWidth={1}
                strokeDasharray="3 4"
              />
              <text x={width - PAD.right + 4} y={y(reference.value)} dy="0.32em" className="fill-ink-muted text-[10px]">
                {reference.label}
              </text>
            </g>
          )}
          {labels.map((l, i) =>
            i % labelEvery === 0 || i === n - 1 ? (
              <text key={i} x={x(i)} y={height - 6} textAnchor="middle" className="fill-ink-muted text-[11px]">
                {l}
              </text>
            ) : null,
          )}
          {hover !== null && (
            <line x1={x(hover)} x2={x(hover)} y1={PAD.top} y2={PAD.top + innerH} stroke="#A8A29E" strokeWidth={1} />
          )}
          {series.map((s, si) => (
            <path
              key={s.id}
              d={paths[si]}
              fill="none"
              stroke={STROKE[s.tone]}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
              strokeDasharray={s.tone === 'context' ? '5 5' : undefined}
            />
          ))}
          {series.map((s) =>
            s.tone === 'context'
              ? null
              : s.values.map((v, i) =>
                  v === null || (n > 24 && i !== hover && i !== lastIdx) ? null : (
                    <circle
                      key={`${s.id}-${i}`}
                      cx={x(i)}
                      cy={y(v)}
                      r={i === hover ? 5 : 3.5}
                      fill={STROKE[s.tone]}
                      stroke="#fff"
                      strokeWidth={2}
                    />
                  ),
                ),
          )}
          {focus && lastIdx !== undefined && hover === null && focus.values[lastIdx] !== null && (
            <text x={x(lastIdx) + 8} y={y(focus.values[lastIdx] as number)} dy="0.32em" className="fill-ink text-[11px] font-semibold num">
              {Math.round(focus.values[lastIdx] as number)}
              {unit}
            </text>
          )}
          <rect
            x={PAD.left}
            y={PAD.top}
            width={innerW}
            height={innerH}
            fill="transparent"
            onPointerMove={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
      )}
      {hover !== null && width > 0 && (
        <div
          className="pointer-events-none absolute top-1 z-10 min-w-[150px] max-w-[220px] rounded-xl border border-ink/10 bg-white px-3 py-2 text-[12px] shadow-lift"
          style={{
            left: Math.min(Math.max(x(hover) - 80, 0), width - 200),
          }}
        >
          <div className="font-semibold text-ink">{labels[hover]}</div>
          {details?.[hover] && <div className="mb-1 truncate text-ink-muted">{details[hover]}</div>}
          {series.map((s) => (
            <div key={s.id} className="flex items-center justify-between gap-3">
              <span className="flex items-center gap-1.5 text-ink-muted">
                <span
                  className="inline-block h-0.5 w-3 rounded"
                  style={{ background: STROKE[s.tone] }}
                />
                {s.label}
              </span>
              <span className="num font-semibold text-ink">
                {s.values[hover] === null ? '—' : `${(s.values[hover] as number).toFixed(1).replace(/\.0$/, '')}${unit}`}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export function ChartLegend({ items }: { items: { label: string; tone: LineSeries['tone'] }[] }) {
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] text-ink-muted">
      {items.map((it) => (
        <span key={it.label} className="inline-flex items-center gap-1.5">
          <svg width="16" height="4" aria-hidden>
            <line
              x1="1"
              x2="15"
              y1="2"
              y2="2"
              stroke={STROKE[it.tone]}
              strokeWidth="2"
              strokeLinecap="round"
              strokeDasharray={it.tone === 'context' ? '3 3' : undefined}
            />
          </svg>
          {it.label}
        </span>
      ))}
    </div>
  );
}
