'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { CornerDownLeft, GraduationCap, Layers, Search, Users } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState } from 'react';
import { formatShortDate } from '@/lib/format';
import { NAV_DAILY, NAV_MAIN, NAV_MONEY, NAV_SETUP, navLabel, shownForMode } from '@/lib/nav';
import { useAcademyMode } from '@/lib/appApi';
import { useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';

interface Hit {
  id: string;
  group: string;
  label: string;
  sub?: string;
  href: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export function CommandMenu({ open, onClose }: { open: boolean; onClose: () => void }) {
  const router = useRouter();
  const { students, allExams, batches, classNames, batchById } = useStore();
  const terms = useTerms();
  const [q, setQ] = useState('');
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (open) {
      setQ('');
      setActive(0);
      setTimeout(() => inputRef.current?.focus(), 30);
    }
  }, [open]);

  const mode = useAcademyMode();
  const hits = useMemo<Hit[]>(() => {
    const term = q.trim().toLowerCase();
    const pages: Hit[] = [...NAV_MAIN, ...NAV_DAILY, ...NAV_MONEY, ...NAV_SETUP].filter(shownForMode(mode)).map((n) => ({
      id: n.href,
      group: 'Go to',
      label: n.href === '/progress' ? mode?.progressWord ?? n.label : navLabel(n, terms.Levels),
      href: n.href,
      icon: n.icon,
    }));
    if (!term) return pages.slice(0, 7);
    const match = (...xs: (string | undefined)[]) => xs.some((x) => x?.toLowerCase().includes(term));
    const s: Hit[] = students
      .filter((x) => match(x.name, x.code, x.parentName, x.parentPhone))
      .slice(0, 6)
      .map((x) => ({
        id: x.id,
        group: 'Students',
        label: x.name,
        sub: `${x.code} · ${classNames.get(x.classId) ?? ''} ${batchById.get(x.batchId)?.name ?? ''}`,
        href: `/students/${x.id}`,
        icon: Users,
      }));
    const e: Hit[] = allExams
      .filter((x) => match(x.name, x.syllabus))
      .slice(0, 5)
      .map((x) => ({
        id: x.id,
        group: 'Exams',
        label: x.name,
        sub: `${classNames.get(x.classId) ?? ''} · ${formatShortDate(x.date)}`,
        href: `/exams/${x.id}`,
        icon: GraduationCap,
      }));
    const b: Hit[] = batches
      .filter((x) => match(x.name, classNames.get(x.classId)))
      .slice(0, 4)
      .map((x) => ({
        id: x.id,
        group: 'Batches',
        label: `${classNames.get(x.classId) ?? ''} · ${x.name}`,
        sub: x.room,
        href: `/batches#${x.id}`,
        icon: Layers,
      }));
    return [...s, ...e, ...b, ...pages.filter((p) => match(p.label))];
  }, [q, students, allExams, batches, classNames, batchById, terms.Levels, mode]);

  function go(h: Hit) {
    onClose();
    router.push(h.href);
  }

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActive((a) => Math.min(hits.length - 1, a + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActive((a) => Math.max(0, a - 1));
    } else if (e.key === 'Enter' && hits[active]) {
      go(hits[active]);
    } else if (e.key === 'Escape') {
      onClose();
    }
  }

  let lastGroup = '';
  return (
    <AnimatePresence>
      {open && (
        <div className="no-print fixed inset-0 z-[75] flex items-start justify-center px-4 pt-[12vh]">
          <motion.div
            className="absolute inset-0 bg-ink/40"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
          />
          <motion.div
            initial={{ opacity: 0, y: -8, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -8, scale: 0.98 }}
            transition={{ duration: 0.15 }}
            className="relative w-full max-w-xl overflow-hidden rounded-3xl border border-ink/10 bg-white shadow-lift"
          >
            <div className="flex items-center gap-3 border-b border-ink/[0.07] px-4">
              <Search className="h-[18px] w-[18px] text-ink-muted" strokeWidth={1.8} />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setActive(0);
                }}
                onKeyDown={onKey}
                placeholder="Search students, exams, batches or pages"
                className="h-14 flex-1 bg-transparent text-[15px] text-ink placeholder:text-ink-faint focus:outline-none"
              />
              <kbd className="hidden rounded-md border border-ink/10 px-1.5 py-0.5 text-[11px] text-ink-muted sm:block">Esc</kbd>
            </div>
            <div className="max-h-[52vh] overflow-y-auto py-2">
              {hits.length === 0 && <div className="px-5 py-10 text-center text-sm text-ink-muted">No matches for “{q}”.</div>}
              {hits.map((h, i) => {
                const showGroup = h.group !== lastGroup;
                lastGroup = h.group;
                const Icon = h.icon;
                return (
                  <div key={`${h.group}-${h.id}`}>
                    {showGroup && <div className="px-5 pb-1 pt-2 text-[11px] font-medium text-ink-faint">{h.group}</div>}
                    <button
                      onMouseEnter={() => setActive(i)}
                      onClick={() => go(h)}
                      className={`mx-2 flex w-[calc(100%-1rem)] items-center gap-3 rounded-xl px-3 py-2 text-left ${
                        i === active ? 'bg-cream-soft' : ''
                      }`}
                    >
                      <Icon className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.8} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium text-ink">{h.label}</span>
                        {h.sub && <span className="block truncate text-[12px] text-ink-muted">{h.sub}</span>}
                      </span>
                      {i === active && <CornerDownLeft className="h-3.5 w-3.5 text-ink-faint" />}
                    </button>
                  </div>
                );
              })}
            </div>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
