'use client';

import { AnimatePresence, motion } from 'framer-motion';
import { X } from 'lucide-react';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { ExamForm } from '@/components/forms/ExamForm';
import { StudentForm } from '@/components/forms/StudentForm';
import type { Exam, Student } from '@/lib/types';
import { CommandMenu } from './CommandMenu';
import { BottomNav, Sidebar } from './Sidebar';
import { Topbar } from './Topbar';
import { TrialBanner } from '@/components/billing/TrialBanner';
import { UIContext } from './ui-context';
import { useWebRegion } from '@/lib/appApi';

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  // The academy's country: dollars / AED, US dates and grades… on every page.
  const regionVersion = useWebRegion();
  const [drawer, setDrawer] = useState(false);
  const [search, setSearch] = useState(false);
  const [studentForm, setStudentForm] = useState<{ open: boolean; student: Student | null }>({ open: false, student: null });
  const [examForm, setExamForm] = useState<{ open: boolean; exam: Exam | null }>({ open: false, exam: null });

  useEffect(() => setDrawer(false), [pathname]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearch((s) => !s);
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);

  const closeStudent = useCallback(() => setStudentForm((s) => ({ ...s, open: false })), []);
  const closeExam = useCallback(() => setExamForm((s) => ({ ...s, open: false })), []);
  const closeSearch = useCallback(() => setSearch(false), []);

  const ui = useMemo(
    () => ({
      openStudentForm: (s?: Student | null) => setStudentForm({ open: true, student: s ?? null }),
      openExamForm: (e?: Exam | null) => setExamForm({ open: true, exam: e ?? null }),
      openSearch: () => setSearch(true),
    }),
    [],
  );

  return (
    <UIContext.Provider value={ui}>
      <div className="flex min-h-screen">
        <div className="no-print sticky top-0 hidden h-screen shrink-0 lg:block">
          <Sidebar />
        </div>

        <AnimatePresence>
          {drawer && (
            <div className="no-print fixed inset-0 z-[60] lg:hidden">
              <motion.div
                className="absolute inset-0 bg-ink/40"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setDrawer(false)}
              />
              <motion.div
                className="absolute inset-y-0 left-0 shadow-lift"
                initial={{ x: -260 }}
                animate={{ x: 0 }}
                exit={{ x: -260 }}
                transition={{ type: 'tween', duration: 0.22 }}
              >
                <Sidebar onNavigate={() => setDrawer(false)} />
                <button className="icon-btn absolute right-3 top-3.5 bg-white" onClick={() => setDrawer(false)} aria-label="Close menu">
                  <X className="h-5 w-5" strokeWidth={1.8} />
                </button>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        <div className="flex min-w-0 flex-1 flex-col">
          <Topbar onMenu={() => setDrawer(true)} />
          <TrialBanner />
          <main key={regionVersion} className="mx-auto w-full max-w-content flex-1 px-4 pb-28 pt-5 sm:px-8 sm:pt-8 lg:pb-16">{children}</main>
        </div>
      </div>

      <BottomNav onMore={() => setDrawer(true)} />
      <CommandMenu open={search} onClose={closeSearch} />
      <StudentForm
        open={studentForm.open}
        student={studentForm.student}
        onClose={closeStudent}
        onSaved={(s) => {
          if (!studentForm.student) router.push(`/students/${s.id}`);
        }}
      />
      <ExamForm
        open={examForm.open}
        exam={examForm.exam}
        onClose={closeExam}
        onSaved={(e) => {
          if (!examForm.exam) router.push(`/exams/${e.id}`);
        }}
      />
    </UIContext.Provider>
  );
}
