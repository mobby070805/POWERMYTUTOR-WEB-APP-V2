'use client';

import Link from 'next/link';
import { Check, ChevronDown, Plus, Users } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useToast } from '@/components/ui/Toast';
import { portalApi } from '@/lib/portalApi';
import { ListCard, Section } from './PortalShell';

/**
 * A parent with two or more children: each child is signed in once on this browser, then the parent
 * switches between them without signing out (the same as the phone app's "Your children").
 */
interface Child { login: string; name: string; institute: string }
interface Kids { current: Child; others: Child[] }

export const ADD_CHILD = '/app-login?add=child';

function useChildren() {
  const toast = useToast();
  const [kids, setKids] = useState<Kids | null>(null);
  const [busy, setBusy] = useState('');
  useEffect(() => {
    portalApi<Kids>('/api/app/auth/children').then(setKids).catch(() => undefined);
  }, []);
  async function switchTo(login: string) {
    setBusy(login);
    try {
      await portalApi('/api/app/auth/children', { body: { login } });
      // Everything on screen belongs to the old child: load the pages fresh.
      window.location.replace('/family');
    } catch (e) {
      toast((e as Error).message, 'error');
      setBusy('');
    }
  }
  return { kids, busy, switchTo };
}

/** In the header: "Children ▾" with the other children and "Add another child". */
export function ChildSwitcher() {
  const { kids, busy, switchTo } = useChildren();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);
  if (!kids) return null;
  const all = [kids.current, ...kids.others];
  return (
    <div className="relative" ref={box}>
      <button type="button" className="btn btn-ghost btn-sm" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        <Users className="h-4 w-4" /> <span className="hidden sm:inline">{all.length > 1 ? `Children (${all.length})` : 'Children'}</span> <ChevronDown className="h-3.5 w-3.5" />
      </button>
      {open && (
        <div className="absolute right-0 top-full z-30 mt-1 w-64 overflow-hidden rounded-xl border border-cream-line bg-white shadow-lg">
          <div className="px-4 pb-1 pt-3 text-[12px] font-medium text-ink-muted">Your children</div>
          {all.map((k, i) => (
            <button
              key={`${k.institute}:${k.login}`}
              type="button"
              disabled={i === 0 || !!busy}
              onClick={() => switchTo(k.login)}
              className="flex w-full items-center gap-2 px-4 py-2 text-left text-sm hover:bg-cream-soft disabled:cursor-default disabled:hover:bg-white"
            >
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{k.name}</span>
                <span className="block truncate text-[12px] text-ink-muted">{k.login} · {k.institute}</span>
              </span>
              {i === 0 ? <Check className="h-4 w-4 text-brand" /> : busy === k.login ? <span className="text-[12px] text-ink-muted">…</span> : null}
            </button>
          ))}
          <Link href={ADD_CHILD} className="flex items-center gap-2 border-t border-cream-line px-4 py-2.5 text-sm font-semibold text-brand hover:bg-cream-soft">
            <Plus className="h-4 w-4" /> Add another child
          </Link>
        </div>
      )}
    </div>
  );
}

/** On More: the children signed in on this browser, with Switch and "Add another child". */
export function ChildrenSection() {
  const { kids, busy, switchTo } = useChildren();
  if (!kids) return null;
  return (
    <Section title="Your children">
      <ListCard>
        {[kids.current, ...kids.others].map((k, i) => (
          <div key={`${k.institute}:${k.login}`} className="flex items-center gap-3 px-5 py-3">
            <div className="min-w-0 flex-1">
              <div className="truncate text-sm font-medium">{k.name}</div>
              <div className="truncate text-[13px] text-ink-muted">{k.login} · {k.institute}</div>
            </div>
            {i === 0 ? (
              <span className="text-[13px] font-medium text-brand">Showing now</span>
            ) : (
              <button type="button" className="btn btn-ghost btn-sm" disabled={!!busy} onClick={() => switchTo(k.login)}>{busy === k.login ? 'Switching…' : 'Switch'}</button>
            )}
          </div>
        ))}
        <Link href={ADD_CHILD} className="flex items-center gap-2 px-5 py-3 text-sm font-semibold text-brand hover:bg-cream-soft">
          <Plus className="h-4 w-4" /> Add another child
        </Link>
      </ListCard>
    </Section>
  );
}
