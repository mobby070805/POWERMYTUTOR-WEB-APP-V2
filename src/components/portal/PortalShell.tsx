'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { LogOut } from 'lucide-react';
import { AppLogo } from '@/components/ui/AppLogo';
import { portalSignOut } from '@/lib/portalApi';

export interface PortalTab { href: string; label: string; icon: React.ComponentType<{ className?: string }> }

/** The frame of the teacher and parent web pages: academy name, who is signed in, the tabs, Sign out. */
export function PortalShell({ institute, who, tabs, extra, children }: { institute: string; who: string; tabs: PortalTab[]; extra?: React.ReactNode; children: React.ReactNode }) {
  const path = usePathname() ?? '';
  const root = tabs[0]?.href ?? '/';
  const nav = useRef<HTMLElement>(null);
  // On a phone the tabs scroll sideways: keep the open one in view.
  useEffect(() => {
    nav.current?.querySelector('[aria-current="page"]')?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [path]);
  return (
    <div className="min-h-screen bg-cream-soft">
      <header className="sticky top-0 z-20 border-b border-cream-line bg-white/90 backdrop-blur">
        <div className="mx-auto flex max-w-5xl items-center gap-3 px-4 py-3 sm:px-6">
          <AppLogo size={30} />
          <div className="min-w-0 flex-1">
            <div className="truncate font-display text-[15px] font-extrabold">{institute}</div>
            <div className="truncate text-[12px] text-ink-muted">{who}</div>
          </div>
          {extra}
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => portalSignOut()}>
            <LogOut className="h-4 w-4" /> <span className="hidden sm:inline">Sign out</span>
          </button>
        </div>
        <nav ref={nav} className="mx-auto flex max-w-5xl gap-1 overflow-x-auto px-3 pb-2 sm:px-5">
          {tabs.map((t) => {
            const on = t.href === root ? path === root : path === t.href || path.startsWith(`${t.href}/`);
            const Icon = t.icon;
            return (
              <Link key={t.href} href={t.href} aria-current={on ? 'page' : undefined} className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${on ? 'bg-brand text-white' : 'text-ink-muted hover:bg-cream-soft hover:text-ink'}`}>
                <Icon className="h-4 w-4" /> {t.label}
              </Link>
            );
          })}
        </nav>
      </header>
      <main className="mx-auto max-w-5xl px-4 py-6 sm:px-6">{children}</main>
    </div>
  );
}

export function PortalState({ error, children }: { error?: string; children?: React.ReactNode }) {
  if (children) return <>{children}</>;
  return <div className={`card card-pad text-sm ${error ? 'text-danger' : 'text-ink-muted'}`}>{error || 'Loading…'}</div>;
}

/** A white card with a list of rows inside (same look as the phone app's lists). */
export function ListCard({ children }: { children: React.ReactNode }) {
  return <div className="card divide-y divide-cream-line overflow-hidden">{children}</div>;
}

export function Section({ title, right, children }: { title: string; right?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="mt-6 first:mt-0">
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h2 className="font-display text-[17px] font-bold">{title}</h2>
        {right && <span className="text-[13px] text-ink-muted">{right}</span>}
      </div>
      {children}
    </section>
  );
}
