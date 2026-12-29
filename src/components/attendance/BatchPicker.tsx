'use client';

import { Check, ChevronDown, Search } from 'lucide-react';
import { useState } from 'react';
import { ProgressBar, Segmented } from '@/components/ui/primitives';
import { formatTime, plural } from '@/lib/format';
import type { AttendanceSession, Batch } from '@/lib/types';

type PickerFilter = 'all' | 'todo' | 'done';

const SLOTS = [
  { label: 'Morning', test: (t: string) => t < '12:00' },
  { label: 'Afternoon', test: (t: string) => t >= '12:00' && t < '16:00' },
  { label: 'Evening', test: (t: string) => t >= '16:00' },
];

/**
 * The day's batches. Scales from 3 batches to 50: grouped by time of day, filterable and
 * searchable, scrolling inside its own panel. On phones it folds into one row showing the
 * current batch.
 */
export function BatchPicker({
  batches,
  selectedId,
  sessionOf,
  classNames,
  countOf,
  onSelect,
  scheduledCount,
  markedCount,
  canShowAll,
  showAll,
  onToggleAll,
}: {
  batches: Batch[];
  selectedId: string;
  sessionOf: (batchId: string) => AttendanceSession | undefined;
  classNames: Map<string, string>;
  countOf: (batchId: string) => number;
  onSelect: (batchId: string) => void;
  scheduledCount: number;
  markedCount: number;
  canShowAll: boolean;
  showAll: boolean;
  onToggleAll: () => void;
}) {
  const [filter, setFilter] = useState<PickerFilter>('all');
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const selected = batches.find((b) => b.id === selectedId);
  const term = q.trim().toLowerCase();
  const done = batches.filter((b) => sessionOf(b.id)).length;
  const nameOf = (b: Batch) => `${classNames.get(b.classId) ?? ''} · ${b.name}`;

  const visible = batches
    .filter((b) => (filter === 'all' ? true : filter === 'done' ? !!sessionOf(b.id) : !sessionOf(b.id)))
    .filter((b) => !term || nameOf(b).toLowerCase().includes(term))
    .sort((a, b) => a.startTime.localeCompare(b.startTime) || nameOf(a).localeCompare(nameOf(b)));

  const pick = (id: string) => {
    onSelect(id);
    setOpen(false);
  };

  let empty = 'No batch matches.';
  if (batches.length === 0) empty = 'No batch meets on this day.';
  else if (filter === 'done' && !term) empty = 'Nothing marked yet.';
  else if (filter === 'todo' && !term) empty = 'Every batch is marked.';

  return (
    <section className="card overflow-hidden">
      {/* Phone: one row with the current batch; tap to open the list. */}
      <button className="flex w-full items-center gap-3 p-3.5 text-left lg:hidden" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <span className="min-w-0 flex-1">
          <span className="num block text-[12px] text-ink-muted">
            Batch · {markedCount} of {scheduledCount} marked
          </span>
          <span className="block truncate text-[15px] font-semibold text-ink">{selected ? nameOf(selected) : 'Choose a batch'}</span>
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 text-ink-muted transition ${open ? 'rotate-180' : ''}`} strokeWidth={1.8} />
      </button>

      <div className={`${open ? 'block' : 'hidden'} border-t border-ink/[0.07] lg:block lg:border-t-0`}>
        <div className="space-y-3 p-3.5 sm:p-4">
          <div className="hidden lg:block">
            <div className="flex items-baseline justify-between">
              <h2 className="h2">Batches</h2>
              <span className="num text-[13px] text-ink-muted">
                <span className="font-semibold text-ink">{markedCount}</span>/{scheduledCount} marked
              </span>
            </div>
            <div className="mt-2">
              <ProgressBar value={markedCount} max={Math.max(scheduledCount, 1)} tone="green" />
            </div>
          </div>
          <Segmented
            id="att-filter"
            size="sm"
            value={filter}
            onChange={setFilter}
            options={[
              { value: 'all', label: `All ${batches.length}` },
              { value: 'todo', label: `To mark ${batches.length - done}` },
              { value: 'done', label: `Done ${done}` },
            ]}
          />
          {batches.length > 6 && (
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint" strokeWidth={1.8} />
              <input
                className="input h-9 rounded-full py-1 pl-9 text-[13px]"
                placeholder="Find a batch"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                aria-label="Find a batch"
              />
            </div>
          )}
        </div>

        <div className="max-h-[60vh] overflow-y-auto border-t border-ink/[0.07] lg:max-h-[min(520px,calc(100vh-280px))]">
          {visible.length === 0 && <p className="px-4 py-6 text-center text-[13px] text-ink-muted">{empty}</p>}
          {SLOTS.map((slot) => {
            const rows = visible.filter((b) => slot.test(b.startTime));
            if (!rows.length) return null;
            return (
              <div key={slot.label}>
                <div className="sticky top-0 z-[1] bg-cream-soft px-4 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-ink-muted">
                  {slot.label}
                </div>
                <ul>
                  {rows.map((b) => {
                    const s = sessionOf(b.id);
                    const on = b.id === selectedId;
                    return (
                      <li key={b.id}>
                        <button
                          onClick={() => pick(b.id)}
                          aria-current={on ? 'true' : undefined}
                          className={`flex w-full items-center gap-3 border-l-[3px] px-4 py-2.5 text-left transition-colors ${
                            on ? 'border-ink bg-ink/[0.04]' : 'border-transparent hover:bg-cream-soft/70'
                          }`}
                        >
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full ${
                              s ? 'bg-green text-white' : 'border-[1.5px] border-ink/25'
                            }`}
                            aria-label={s ? 'Marked' : 'Not marked'}
                          >
                            {s && <Check className="h-3 w-3" strokeWidth={3} />}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className={`block truncate text-[13.5px] text-ink ${on ? 'font-semibold' : 'font-medium'}`}>{nameOf(b)}</span>
                            <span className="num block truncate text-[12px] text-ink-muted">
                              {formatTime(b.startTime)} · {plural(countOf(b.id), 'student')}
                            </span>
                          </span>
                          {s && (
                            <span className={`num shrink-0 text-[12px] font-medium ${s.absentIds.length ? 'text-danger' : 'text-green'}`}>
                              {s.absentIds.length ? `${s.absentIds.length} absent` : 'All in'}
                            </span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </div>

        {canShowAll && (
          <div className="border-t border-ink/[0.07] px-4 py-2.5">
            <button className="text-[13px] font-medium text-ink-soft hover:text-ink hover:underline" onClick={onToggleAll}>
              {showAll ? 'Only batches scheduled today' : 'Extra class? Show all batches'}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
