'use client';

import { Info } from 'lucide-react';
import { useEffect, useId, useRef, useState } from 'react';

/** A small (i) button that explains a term. Opens on hover or tap; closes on tap outside or Escape. */
export function InfoTip({ children, label = 'What is this?', align = 'left' }: { children: React.ReactNode; label?: string; align?: 'left' | 'right' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  const id = useId();

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <span ref={ref} className="relative inline-flex align-middle" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className="inline-flex h-5 w-5 items-center justify-center rounded-full text-ink-faint transition-colors hover:text-ink focus-visible:text-ink"
        aria-label={label}
        aria-expanded={open}
        aria-describedby={open ? id : undefined}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          // Hover may have opened it already; a click should never close it straight away.
          setOpen(true);
        }}
      >
        <Info className="h-4 w-4" strokeWidth={1.8} />
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className={`absolute top-full z-[80] mt-1.5 w-[min(280px,calc(100vw-32px))] rounded-2xl bg-ink px-3.5 py-3 text-left font-sans text-[12.5px] font-normal normal-case leading-relaxed tracking-normal text-white/85 shadow-lift ${
            align === 'right' ? 'right-0' : '-left-2'
          }`}
        >
          {children}
        </span>
      )}
    </span>
  );
}
