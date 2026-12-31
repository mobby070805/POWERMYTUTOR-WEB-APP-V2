'use client';

import { Bell, Building2, CalendarCheck, CalendarRange, Check, ChevronDown, ClipboardPen, GraduationCap, Menu, Plus, Search, UserPlus } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { Dropdown, MenuItem, MenuLabel } from '@/components/ui/Dropdown';
import { useToast } from '@/components/ui/Toast';
import { formatShortDate } from '@/lib/format';
import { useAccount, useStore } from '@/lib/store';
import { useAcademyMode } from '@/lib/appApi';
import { BrandMark } from './Sidebar';
import { useUI } from './ui-context';

export function Topbar({ onMenu }: { onMenu: () => void }) {
  const router = useRouter();
  const toast = useToast();
  const account = useAccount();
  const { openSearch, openStudentForm, openExamForm } = useUI();
  const mode = useAcademyMode();
  const marks = !mode || mode.marks;
  const { center, centers, switchCenter, addCenter, setActiveYear, notices, unreadNotices, data, markNoticesRead } = useStore();
  const [newCenter, setNewCenter] = useState('');
  const read = new Set(data.readNotificationIds);

  return (
    <header className="no-print sticky top-0 z-40 border-b border-ink/10 bg-white/90 backdrop-blur">
      <div className="flex h-16 items-center gap-1 px-2 sm:gap-2 sm:px-6">
        <button className="icon-btn lg:hidden" onClick={onMenu} aria-label="Open menu">
          <Menu className="h-5 w-5" strokeWidth={1.8} />
        </button>
        <div className="hidden sm:block lg:hidden">
          <BrandMark compact />
        </div>

        <button
          onClick={openSearch}
          className="ml-1 hidden h-10 min-w-0 max-w-md flex-1 items-center gap-2.5 rounded-full border border-ink/10 bg-cream-soft/60 px-4 text-left text-[13px] text-ink-faint transition hover:border-ink/20 sm:flex"
        >
          <Search className="h-4 w-4" strokeWidth={1.8} />
          <span className="flex-1 truncate">{marks ? 'Search students, exams, batches…' : 'Search students, batches…'}</span>
          <kbd className="rounded-md border border-ink/10 bg-white px-1.5 py-0.5 text-[11px] text-ink-muted">Ctrl K</kbd>
        </button>

        <div className="ml-auto flex items-center gap-1 sm:gap-2">
          <button className="icon-btn sm:hidden" onClick={openSearch} aria-label="Search">
            <Search className="h-[18px] w-[18px]" strokeWidth={1.8} />
          </button>

          {/* Academic year */}
          <Dropdown
            width="w-56"
            trigger={(open, toggle) => (
              <button
                onClick={toggle}
                className={`hidden h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[13px] font-medium transition md:inline-flex ${
                  open ? 'border-ink/30' : 'border-ink/10 hover:border-ink/25'
                }`}
              >
                <CalendarRange className="h-4 w-4 text-ink-muted" strokeWidth={1.8} />
                {center.activeYear}
                <ChevronDown className="h-3.5 w-3.5 text-ink-muted" />
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuLabel>Academic year</MenuLabel>
                {center.academicYears.map((y) => (
                  <MenuItem
                    key={y}
                    active={y === center.activeYear}
                    onClick={() => {
                      setActiveYear(y);
                      close();
                    }}
                  >
                    <span className="flex items-center justify-between">
                      {y}
                      {y === center.activeYear && <Check className="h-4 w-4 text-green" strokeWidth={2.2} />}
                    </span>
                  </MenuItem>
                ))}
                <div className="mt-1 border-t border-ink/[0.07] pt-1">
                  <MenuItem
                    icon={Plus}
                    onClick={() => {
                      close();
                      router.push('/academic-years');
                    }}
                  >
                    Manage years
                  </MenuItem>
                </div>
              </>
            )}
          </Dropdown>

          {/* Center switcher */}
          <Dropdown
            width="w-72"
            trigger={(open, toggle) => (
              <button
                onClick={toggle}
                className={`inline-flex h-9 max-w-[150px] items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium transition sm:max-w-[220px] ${
                  open ? 'border-ink/30' : 'border-ink/10 hover:border-ink/25'
                }`}
              >
                <Building2 className="h-4 w-4 shrink-0 text-ink-muted" strokeWidth={1.8} />
                <span className="truncate">{center.name}</span>
                <ChevronDown className="h-3.5 w-3.5 shrink-0 text-ink-muted" />
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuLabel>Your centers</MenuLabel>
                {centers.map((c) => (
                  <MenuItem
                    key={c.id}
                    active={c.id === center.id}
                    onClick={() => {
                      if (c.id !== center.id) {
                        switchCenter(c.id);
                        toast(`Switched to ${c.name}`, 'info');
                        // Records from the old center don't exist here, so start from its dashboard.
                        router.push('/dashboard');
                      }
                      close();
                    }}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate">{c.name}</span>
                        <span className="block truncate text-[11px] font-normal text-ink-muted">{c.city || 'No city set'}</span>
                      </span>
                      {c.id === center.id && <Check className="h-4 w-4 shrink-0 text-green" strokeWidth={2.2} />}
                    </span>
                  </MenuItem>
                ))}
                <form
                  className="mt-1 flex gap-2 border-t border-ink/[0.07] px-3 pb-1.5 pt-2.5"
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!newCenter.trim()) return;
                    // Each branch beyond the plan's is a paid add-on: send them to add one first.
                    const allowed = account?.billing.limits.branches;
                    if (allowed != null && centers.length >= allowed) {
                      toast(`Your plan includes ${allowed} branch${allowed === 1 ? '' : 'es'}. Add one in Billing first.`, 'info');
                      close();
                      router.push('/settings#billing');
                      return;
                    }
                    addCenter(newCenter.trim());
                    toast(`${newCenter.trim()} created`);
                    setNewCenter('');
                    close();
                    router.push('/dashboard');
                  }}
                >
                  <input
                    className="input h-8 py-1 text-[13px]"
                    placeholder="New center name"
                    value={newCenter}
                    onChange={(e) => setNewCenter(e.target.value)}
                  />
                  <button className="btn-ink btn-sm" type="submit">
                    Add
                  </button>
                </form>
              </>
            )}
          </Dropdown>

          {/* Notifications */}
          <Dropdown
            width="w-80 sm:w-96"
            trigger={(_, toggle) => (
              <button className="icon-btn relative" onClick={toggle} aria-label={`Notifications, ${unreadNotices} unread`}>
                <Bell className="h-[18px] w-[18px]" strokeWidth={1.8} />
                {unreadNotices > 0 && (
                  <span className="num absolute right-0.5 top-0.5 flex h-4 min-w-4 items-center justify-center rounded-full bg-brand px-1 text-[10px] font-bold text-white">
                    {unreadNotices}
                  </span>
                )}
              </button>
            )}
          >
            {(close) => (
              <>
                <div className="flex items-center justify-between px-3.5 pb-2 pt-1">
                  <span className="text-[13px] font-semibold text-ink">Needs your attention</span>
                  {unreadNotices > 0 && (
                    <button className="text-[12px] font-medium text-ink-muted hover:text-ink" onClick={() => markNoticesRead(notices.map((n) => n.id))}>
                      Mark all read
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto border-t border-ink/[0.07]">
                  {notices.length === 0 && <div className="px-4 py-8 text-center text-[13px] text-ink-muted">You’re all caught up.</div>}
                  {notices.map((n) => (
                    <Link
                      key={n.id}
                      href={n.href}
                      onClick={() => {
                        markNoticesRead([n.id]);
                        close();
                      }}
                      className="flex gap-3 border-b border-ink/[0.05] px-3.5 py-2.5 hover:bg-cream-soft"
                    >
                      <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${read.has(n.id) ? 'bg-transparent' : 'bg-brand'}`} />
                      <span className="min-w-0 flex-1">
                        <span className="flex items-center justify-between gap-2">
                          <span className="text-[13px] font-semibold text-ink">{n.title}</span>
                          <span className="shrink-0 text-[11px] text-ink-faint">{formatShortDate(n.date)}</span>
                        </span>
                        <span className="block text-[12px] leading-snug text-ink-muted">{n.message}</span>
                      </span>
                    </Link>
                  ))}
                </div>
              </>
            )}
          </Dropdown>

          {/* Quick create */}
          <Dropdown
            width="w-52"
            trigger={(_, toggle) => (
              <button onClick={toggle} className="btn-primary btn-sm h-9 px-3 sm:px-4" aria-label="Create new">
                <Plus className="h-4 w-4" strokeWidth={2.2} />
                <span className="hidden sm:inline">New</span>
              </button>
            )}
          >
            {(close) => (
              <>
                <MenuItem icon={UserPlus} onClick={() => (close(), openStudentForm())}>
                  Student
                </MenuItem>
                {marks ? (
                  <>
                    <MenuItem icon={GraduationCap} onClick={() => (close(), openExamForm())}>
                      Exam
                    </MenuItem>
                    <MenuItem icon={ClipboardPen} onClick={() => (close(), router.push('/marks'))}>
                      Marks entry
                    </MenuItem>
                  </>
                ) : (
                  <MenuItem icon={CalendarCheck} onClick={() => (close(), router.push('/attendance'))}>
                    Attendance
                  </MenuItem>
                )}
              </>
            )}
          </Dropdown>
        </div>
      </div>
    </header>
  );
}
