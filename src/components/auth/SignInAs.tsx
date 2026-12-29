'use client';

import Link from 'next/link';
import { GraduationCap, ShieldCheck, Users } from 'lucide-react';

export type SignInDoor = 'teacher' | 'family' | 'owner';

/**
 * The three ways to sign in, as in the phone app: Teacher, Parent / student, Admin. Shown at the top of
 * both sign-in pages (/app-login for teachers and parents, /login for the Admin), so it feels like one page.
 */
export function SignInAs({ current, onPick }: { current: SignInDoor; onPick?: (d: 'teacher' | 'family') => void }) {
  const doors: { key: SignInDoor; label: string; icon: React.ComponentType<{ className?: string }>; href: string }[] = [
    { key: 'teacher', label: 'Teacher', icon: GraduationCap, href: '/app-login?as=teacher' },
    { key: 'family', label: 'Parent / student', icon: Users, href: '/app-login?as=family' },
    { key: 'owner', label: 'Admin', icon: ShieldCheck, href: '/login' },
  ];
  return (
    <div className="mb-5">
      <p className="mb-2 text-center text-[13px] text-ink-muted">Choose how you’d like to sign in</p>
      <div className="grid grid-cols-3 gap-1 rounded-2xl bg-cream-soft p-1">
        {doors.map((d) => {
          const on = d.key === current;
          const Icon = d.icon;
          const cls = `flex flex-col items-center gap-1 rounded-xl px-1 py-2.5 text-center text-[13px] font-semibold transition ${on ? 'bg-white text-ink shadow-soft' : 'text-ink-muted hover:text-ink'}`;
          const inner = <><Icon className={`h-5 w-5 ${on ? 'text-brand' : ''}`} />{d.label}</>;
          // Teacher ⇄ parent switch in place; the Admin sign-in is its own page.
          if (onPick && d.key !== 'owner') return <button key={d.key} type="button" aria-pressed={on} className={cls} onClick={() => onPick(d.key as 'teacher' | 'family')}>{inner}</button>;
          return <Link key={d.key} href={d.href} aria-current={on ? 'page' : undefined} className={cls}>{inner}</Link>;
        })}
      </div>
    </div>
  );
}
