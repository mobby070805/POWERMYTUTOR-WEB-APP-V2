'use client';

import { Search, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import type { Cell, ResultSnapshot } from '@/lib/results';
import { Medal, isMedal } from './Medal';

type Row = ResultSnapshot['rows'][number];

export const fmtDate = (iso: string) =>
  iso ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : '';
const cell = (c: Cell) => (c === null ? '—' : c === 'AB' ? 'AB' : String(c));
const pct = (p: number | null) => (p === null ? '—' : `${p % 1 ? p.toFixed(1) : p}%`);

export function CenterMark({ center, size = 44 }: { center: ResultSnapshot['center']; size?: number }) {
  return center.logo ? (
    // eslint-disable-next-line @next/next/no-img-element -- the center's own uploaded logo (data URL)
    <img src={center.logo} alt="" width={size} height={size} className="shrink-0 rounded-2xl bg-white object-contain p-1" style={{ width: size, height: size }} />
  ) : (
    <span className="flex shrink-0 items-center justify-center rounded-2xl bg-white font-display text-lg font-extrabold text-ink" style={{ width: size, height: size }}>
      {center.name.slice(0, 1).toUpperCase()}
    </span>
  );
}

function RankMark({ rank, size = 30 }: { rank: number | null; size?: number }) {
  if (isMedal(rank)) return <Medal rank={rank} size={size} />;
  return (
    <span className="num flex shrink-0 items-center justify-center text-[15px] font-bold text-ink-muted" style={{ width: size }}>
      {rank ?? '—'}
    </span>
  );
}

/**
 * The ranked result parents open from the center's link. Phones first: a dark header with the
 * headline numbers, a podium for the top three, a search box, then one compact row per student.
 * Wider screens get the full table with every subject. `search` adds the find box.
 */
export function ResultBoard({
  snap,
  search,
  showCenter = true,
  note,
  photoUrl,
}: {
  snap: ResultSnapshot;
  search?: boolean;
  showCenter?: boolean;
  note?: string;
  /** e.g. "/api/photos/{id}?v={v}" — where a row's photo key is fetched from. */
  photoUrl?: string;
}) {
  const src = (key?: string) => {
    if (!key || !photoUrl) return undefined;
    const [id, v] = key.split('~');
    return photoUrl.replace('{id}', encodeURIComponent(id)).replace('{v}', encodeURIComponent(v ?? ''));
  };
  // When any student has a photo, the others get an initials circle so the list stays aligned.
  const anyPhoto = Boolean(photoUrl) && snap.rows.some((r) => r.photo);
  const [q, setQ] = useState('');
  const t = q.trim().toLowerCase();
  const rows = useMemo(
    () => (t ? snap.rows.filter((r) => r.name.toLowerCase().includes(t) || r.roll.toLowerCase() === t) : snap.rows),
    [t, snap.rows],
  );
  const podium = t ? [] : snap.rows.filter((r) => isMedal(r.rank)).slice(0, 3);
  const dates = snap.dateFrom === snap.dateTo ? fmtDate(snap.dateFrom) : `${fmtDate(snap.dateFrom)} – ${fmtDate(snap.dateTo)}`;
  // Up to 6 columns (a test's subjects) are listed per student; more (an overall of many tests) only shows totals.
  const detail = snap.columns.length > 1 && snap.columns.length <= 6;

  return (
    <div className="space-y-4">
      <header className="rounded-[28px] bg-ink p-5 text-white sm:p-7">
        {showCenter && (
          <div className="mb-6 flex items-center gap-3">
            <CenterMark center={snap.center} />
            <div className="min-w-0">
              <p className="truncate font-display text-[15px] font-extrabold">{snap.center.name}</p>
              {(snap.center.city || snap.center.phone) && (
                <p className="truncate text-[12px] text-white/60">{[snap.center.city, snap.center.phone].filter(Boolean).join(' · ')}</p>
              )}
            </div>
          </div>
        )}
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-white/55">
          {[snap.className, snap.examType].filter(Boolean).join(' · ')}
        </p>
        <h1 className="mt-1 font-display text-[1.7rem] font-extrabold leading-[1.1] tracking-tight sm:text-[2.2rem]">{snap.title}</h1>
        {dates && <p className="mt-1.5 text-[13px] text-white/65">{note ? `${note} ${dates}` : dates}</p>}
        <dl className="mt-5 grid grid-cols-3 divide-x divide-white/10 rounded-2xl bg-white/[0.07]">
          {[
            ['Students', String(snap.stats.ranked)],
            ['Class average', pct(snap.stats.average)],
            ['Highest', pct(snap.stats.highest)],
          ].map(([label, value]) => (
            <div key={label} className="px-3 py-3 sm:px-4">
              <dd className="num font-display text-lg font-extrabold sm:text-2xl">{value}</dd>
              <dt className="mt-0.5 text-[11px] text-white/60 sm:text-[12px]">{label}</dt>
            </div>
          ))}
        </dl>
      </header>

      {podium.length > 0 && <Podium rows={podium} src={src} />}

      {search && (
        <div className="sticky top-2 z-10">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} />
            <input
              className="input h-12 rounded-full bg-white pl-11 pr-11 shadow-soft"
              placeholder="Find your child by name or roll no."
              value={q}
              onChange={(e) => setQ(e.target.value)}
              aria-label="Find a student"
            />
            {q && (
              <button className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full text-ink-muted hover:bg-cream-soft" onClick={() => setQ('')} aria-label="Clear search">
                <X className="h-4 w-4" strokeWidth={2} />
              </button>
            )}
          </div>
        </div>
      )}

      {/* Phones: compact rows; every subject mark on the second line. */}
      <ol className="space-y-2 sm:hidden">
        {rows.map((r, i) => (
          <li key={`${r.name}-${r.roll}-${i}`} className="rounded-2xl bg-white px-3.5 py-3 ring-1 ring-ink/[0.06]">
            <div className="flex items-center gap-3">
              <RankMark rank={r.rank} />
              {anyPhoto && <Photo src={src(r.photo)} name={r.name} size={36} />}
              <div className="min-w-0 flex-1">
                <p className="truncate text-[15px] font-semibold leading-tight text-ink">{r.name}</p>
                <p className="mt-0.5 text-[12px] text-ink-muted">{[r.roll && `Roll ${r.roll}`, pct(r.percent)].filter(Boolean).join(' · ')}</p>
              </div>
              <p className="num shrink-0 font-display text-[1.15rem] font-extrabold">
                {r.total}/{r.max}
              </p>
            </div>
            {detail && (
              <p className="mt-2 flex flex-wrap gap-x-3 gap-y-1 border-t border-ink/[0.06] pt-2 text-[12px] text-ink-muted">
                {snap.columns.map((c, j) => (
                  <span key={c.label + j} className="whitespace-nowrap">
                    {c.label} <span className={`num font-semibold ${r.marks[j] === 'AB' ? 'text-danger' : 'text-ink'}`}>{cell(r.marks[j])}</span>/{c.max}
                  </span>
                ))}
              </p>
            )}
          </li>
        ))}
      </ol>

      {/* Wider screens: the full table. */}
      <div className="hidden overflow-x-auto rounded-3xl bg-white ring-1 ring-ink/[0.06] sm:block">
        <table className="table-base">
          <thead>
            <tr>
              <th className="w-16">Rank</th>
              <th>Student</th>
              {detail &&
                snap.columns.map((c, j) => (
                <th key={c.label + j} className="text-right">
                  {c.label}
                  <span className="block text-[10px] font-normal normal-case text-ink-faint">/ {c.max}</span>
                </th>
              ))}
              <th className="text-right">%</th>
              <th className="text-right">Total</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={`${r.name}-${r.roll}-${i}`}>
                <td>
                  <RankMark rank={r.rank} size={28} />
                </td>
                <td>
                  <span className="flex items-center gap-2.5">
                    {anyPhoto && <Photo src={src(r.photo)} name={r.name} size={32} />}
                    <span className="min-w-0">
                      <span className="block font-medium text-ink">{r.name}</span>
                      {(r.roll || r.batch) && <span className="block text-[11px] text-ink-muted">{[r.roll && `Roll ${r.roll}`, r.batch].filter(Boolean).join(' · ')}</span>}
                    </span>
                  </span>
                </td>
                {detail &&
                  r.marks.map((m, j) => (
                  <td key={j} className={`num text-right ${m === 'AB' ? 'text-danger' : m === null ? 'text-ink-faint' : ''}`}>
                    {cell(m)}
                  </td>
                ))}
                <td className="num text-right text-ink-muted">{pct(r.percent)}</td>
                <td className="num whitespace-nowrap text-right text-[15px] font-bold">
                  {r.total}/{r.max}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {rows.length === 0 && <p className="py-6 text-center text-sm text-ink-muted">No student matches “{q}”.</p>}
      <p className="text-center text-[12px] text-ink-muted">AB = absent, counted as 0 · equal percentages share a rank</p>
    </div>
  );
}

/** The top three, second · first · third, the winner raised. */
function Podium({ rows, src }: { rows: Row[]; src: (key?: string) => string | undefined }) {
  const order = rows.length === 3 ? [rows[1], rows[0], rows[2]] : rows;
  return (
    <div className={`grid items-end gap-2 sm:gap-3 ${order.length === 3 ? 'grid-cols-3' : order.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
      {order.map((r, i) => {
        const first = r.rank === 1 && (order.length !== 3 || i === 1);
        return (
          <div
            key={`${r.name}-${r.roll}`}
            className={`flex flex-col items-center rounded-3xl bg-white px-2 text-center ring-1 ring-ink/[0.06] ${first ? 'pb-4 pt-5 shadow-soft' : 'pb-3.5 pt-4'}`}
          >
            {src(r.photo) ? (
              <span className="relative">
                <Photo src={src(r.photo)} name={r.name} size={first ? 64 : 52} />
                <span className="absolute -bottom-1.5 -right-2">
                  <Medal rank={r.rank as 1 | 2 | 3} size={first ? 30 : 26} />
                </span>
              </span>
            ) : (
              <Medal rank={r.rank as 1 | 2 | 3} size={first ? 46 : 38} />
            )}
            <p className="mt-2 line-clamp-2 min-h-[2.4em] text-[13px] font-semibold leading-tight text-ink sm:text-sm">{r.name}</p>
            <p className={`num mt-1 font-display font-extrabold ${first ? 'text-xl sm:text-2xl' : 'text-lg sm:text-xl'}`}>
              {r.total}/{r.max}
            </p>
            <p className="num text-[11px] text-ink-muted">{pct(r.percent)}</p>
          </div>
        );
      })}
    </div>
  );
}

/** A student's photo, or their initials when there's none (or it can't load). */
function Photo({ src, name, size }: { src?: string; name: string; size: number }) {
  const [broken, setBroken] = useState(false);
  const initials = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase())
    .join('');
  if (src && !broken) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- small private photo, cached by the browser
      <img src={src} alt="" loading="lazy" decoding="async" onError={() => setBroken(true)} className="shrink-0 rounded-full bg-cream-soft object-cover ring-1 ring-ink/10" style={{ width: size, height: size }} />
    );
  }
  return (
    <span className="flex shrink-0 items-center justify-center rounded-full bg-cream-soft text-[11px] font-semibold text-ink-soft ring-1 ring-ink/10" style={{ width: size, height: size }}>
      {initials}
    </span>
  );
}
