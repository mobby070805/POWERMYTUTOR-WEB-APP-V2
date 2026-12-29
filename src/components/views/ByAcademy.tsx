'use client';
import { useAcademyMode } from '@/lib/appApi';
import { ActivityDashboard } from './ActivityDashboard';
import { ActivityReports } from './ActivityReports';
import { DashboardView } from './DashboardView';
import { ReportsView } from './ReportsView';

/** Marks academies (tuition, school) get the marks dashboard; sports, martial arts, dance… get attendance and levels. */
export function Dashboard() {
  const mode = useAcademyMode();
  return mode && !mode.marks ? <ActivityDashboard /> : <DashboardView />;
}

export function Reports() {
  const mode = useAcademyMode();
  return mode && !mode.marks ? <ActivityReports /> : <ReportsView />;
}
