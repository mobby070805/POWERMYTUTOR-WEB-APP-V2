'use client';

import { Award, CalendarCheck, ClipboardPen, GraduationCap, LayoutDashboard, Menu, Users } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { hasResults, needsMarks } from '@/lib/analytics';
import { words } from '@/lib/region';
import { APP_NAME, NAV_DAILY, NAV_MAIN, NAV_MONEY, NAV_SETUP, navIcon, navLabel, shownFor, shownForMode, type NavItem } from '@/lib/nav';
import { useAccount, useStore } from '@/lib/store';
import { useTerms } from '@/lib/terms';
import { AppLogo } from '@/components/ui/AppLogo';
import { useAcademyMode, useIsSchool } from '@/lib/appApi';

export function BrandMark({ compact }: { compact?: boolean }) {
  return (
    <Link href="/dashboard" className="flex items-center gap-2.5" aria-label={`${APP_NAME} home`}>
      <AppLogo size={32} />
      {!compact && (
        <span className="font-display text-[15px] font-extrabold tracking-tight text-ink">
          {APP_NAME}
        </span>
      )}
    </Link>
  );
}

function isActive(pathname: string, href: string) {
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({ item, badge, onNavigate }: { item: NavItem; badge?: number; onNavigate?: () => void }) {
  const pathname = usePathname();
  const active = isActive(pathname, item.href);
  const Icon = navIcon(item);
  return (
    <Link
      href={item.href}
      onClick={onNavigate}
      className={`group flex items-center gap-3 rounded-full px-3.5 py-2 text-[13.5px] font-medium transition-colors ${
        active ? 'bg-brand/10 font-semibold text-brand' : 'text-ink-soft hover:bg-ink/[0.05] hover:text-ink'
      }`}
      aria-current={active ? 'page' : undefined}
    >
      <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-brand' : 'text-ink-muted group-hover:text-ink'}`} strokeWidth={1.7} />
      <span className="flex-1 truncate">{item.label}</span>
      {!!badge && (
        <span
          className="num min-w-[20px] rounded-full bg-brand px-1.5 text-center text-[11px] font-semibold text-white"
          aria-label={`${badge} need marks`}
        >
          {badge}
        </span>
      )}
    </Link>
  );
}

export function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const { center, exams, statusOf, students } = useStore();
  const account = useAccount();
  const terms = useTerms();
  const isSchool = useIsSchool();
  const mode = useAcademyMode();
  const pending = exams.filter((e) => needsMarks(statusOf(e.id))).length;
  const done = exams.filter((e) => hasResults(statusOf(e.id))).length;
  const marks = !mode || mode.marks;

  return (
    <aside className="flex h-full w-[248px] flex-col border-r border-ink/10 bg-white">
      <div className="flex h-16 shrink-0 items-center px-5">
        <BrandMark />
      </div>
      <nav className="flex-1 space-y-6 overflow-y-auto px-3 pb-4 pt-2" aria-label="Main">
        <div className="space-y-0.5">
          {NAV_MAIN.filter(shownForMode(mode)).map((item) => (
            <NavLink
              key={item.href}
              item={{ ...item, label: item.href === '/progress' ? mode?.progressWord ?? item.label : navLabel(item, terms.Levels) }}
              badge={item.href === '/marks' ? pending : undefined}
              onNavigate={onNavigate}
            />
          ))}
        </div>
        <div>
          <div className="px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Daily work</div>
          <div className="space-y-0.5">
            {NAV_DAILY.filter(shownFor(isSchool)).filter(shownForMode(mode)).map((item) => (
              <NavLink key={item.href} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
        <div>
          <div className="px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Money &amp; staff</div>
          <div className="space-y-0.5">
            {NAV_MONEY.filter(shownFor(isSchool)).filter(shownForMode(mode)).map((item) => (
              <NavLink key={item.href} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
        <div>
          <div className="px-3.5 pb-1.5 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-muted">Setup</div>
          <div className="space-y-0.5">
            {NAV_SETUP.filter(shownFor(isSchool)).filter(shownForMode(mode)).map((item) => (
              <NavLink key={item.href} item={item} onNavigate={onNavigate} />
            ))}
          </div>
        </div>
      </nav>
      <div className="m-3 rounded-2xl border border-ink/10 bg-cream-soft/70 p-3.5">
        <div className="truncate text-[13px] font-semibold text-ink">{center.name}</div>
        {marks ? (
          <>
            <div className="mt-0.5 text-[12px] text-ink-muted">
              {done} of {exams.length} exams have results
            </div>
            <div className="mt-2 h-1 overflow-hidden rounded-full bg-ink/10">
              <div className="h-full rounded-full bg-green" style={{ width: `${exams.length ? (done / exams.length) * 100 : 0}%` }} />
            </div>
          </>
        ) : (
          <div className="mt-0.5 text-[12px] text-ink-muted">{students.filter((s) => s.status === 'active').length} active students</div>
        )}
        {account && (
          <div className="mt-3 border-t border-ink/10 pt-2.5">
            <div className="truncate text-[12px] text-ink-muted" title={account.user.email}>
              {account.user.email}
            </div>
            <div className="mt-1.5 flex items-center gap-3 text-[12px] font-semibold">
              <button className="text-ink hover:underline" onClick={() => account.signOut()}>
                Sign out
              </button>
              {account.user.admin && (
                <Link href="/admin" onClick={onNavigate} className="text-ink-muted hover:text-ink hover:underline">
                  Admin
                </Link>
              )}
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}

const TABS: NavItem[] = [
  { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { href: '/students', label: 'Students', icon: Users },
  { href: '/marks', label: 'Marks', icon: ClipboardPen },
  { href: '/exams', label: 'Exams', icon: GraduationCap },
];

/** Academies without marks (football, karate, dance…): attendance and levels instead. */
const LEVEL_TABS: NavItem[] = [
  { href: '/dashboard', label: 'Home', icon: LayoutDashboard },
  { href: '/students', label: 'Students', icon: Users },
  { href: '/attendance', label: 'Attendance', icon: CalendarCheck },
  { href: '/progress', label: 'Progress', icon: Award },
];

/** Phone-only tab bar for the four things staff do most; everything else is under "More". */
export function BottomNav({ onMore }: { onMore: () => void }) {
  const pathname = usePathname();
  const { exams, statusOf } = useStore();
  const pending = exams.filter((e) => needsMarks(statusOf(e.id))).length;
  const mode = useAcademyMode();
  const tabs = mode && !mode.marks ? LEVEL_TABS.map((t) => (t.href === '/progress' ? { ...t, label: mode.progressWord } : t)) : TABS;
  const inTabs = tabs.some((t) => isActive(pathname, t.href));

  return (
    <nav
      className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-ink/10 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden"
      aria-label="Quick"
    >
      <div className="mx-auto grid h-16 max-w-md grid-cols-5">
        {tabs.map((t) => {
          const active = isActive(pathname, t.href);
          const Icon = t.icon;
          return (
            <Link
              key={t.href}
              href={t.href}
              className={`relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${active ? 'text-ink' : 'text-ink-muted'}`}
              aria-current={active ? 'page' : undefined}
            >
              <span className={`flex h-7 w-12 items-center justify-center rounded-full transition-colors ${active ? 'bg-brand/10 text-brand' : ''}`}>
                <Icon className="h-[18px] w-[18px]" strokeWidth={1.8} />
              </span>
              {t.href === '/marks' ? words().marks : t.label}
              {t.href === '/marks' && pending > 0 && (
                <span className="num absolute right-[18%] top-1.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">
                  {pending}
                </span>
              )}
            </Link>
          );
        })}
        <button
          onClick={onMore}
          className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium ${inTabs ? 'text-ink-muted' : 'text-ink'}`}
        >
          <span className={`flex h-7 w-12 items-center justify-center rounded-full ${inTabs ? '' : 'bg-brand/10 text-brand'}`}>
            <Menu className="h-[18px] w-[18px]" strokeWidth={1.8} />
          </span>
          More
        </button>
      </div>
    </nav>
  );
}
