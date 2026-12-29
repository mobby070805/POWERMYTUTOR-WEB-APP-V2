import {
  Award,
  Bell,
  BellRing,
  CircleUserRound,
  Receipt,
  UsersRound,
  CalendarX2,
  KeyRound,
  LockKeyhole,
  Activity,
  Megaphone,
  PartyPopper,
  Video,
  Sparkles,
  Medal,
  BookOpen,
  CalendarCheck,
  CalendarRange,
  Clock,
  ClipboardPen,
  FileText,
  Globe,
  GraduationCap,
  IndianRupee,
  DollarSign,
  Banknote,
  Lightbulb,
  LayoutDashboard,
  Layers,
  LineChart,
  Trophy,
  TrendingUp,
  Wallet,
  Settings,
  UserRound,
  Users,
} from 'lucide-react';
import { region, words } from './region';

export const APP_NAME = 'Power My Tutor';

export interface NavItem {
  href: string;
  label: string;
  icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
}

export const NAV_MAIN: NavItem[] = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/students', label: 'Students', icon: Users },
  { href: '/batches', label: 'Classes & batches', icon: Layers },
  { href: '/exams', label: 'Exams', icon: GraduationCap },
  { href: '/marks', label: 'Marks entry', icon: ClipboardPen },
  { href: '/results', label: 'Results', icon: Trophy },
  { href: '/attendance', label: 'Attendance', icon: CalendarCheck },
  { href: '/progress', label: 'Progress', icon: Award },
  { href: '/fees', label: 'Fees', icon: IndianRupee },
  { href: '/performance', label: 'Performance', icon: LineChart },
  { href: '/insights', label: 'Insights', icon: Lightbulb },
  { href: '/reports', label: 'Reports', icon: FileText },
];

/** The batches page is named after what the center calls its levels (Classes, Grades, Years…). */
/** The fees icon follows the academy's money: ₹ in India, $ for dollars, a note elsewhere. */
export function navIcon(item: NavItem) {
  if (item.href !== '/fees') return item.icon;
  const r = region();
  return r.india ? IndianRupee : r.symbol.includes('$') ? DollarSign : Banknote;
}

export function navLabel(item: NavItem, levels: string) {
  // US words: "Tuition" for fees, "Grades" for marks.
  if (item.href === '/fees') return words().fees;
  if (item.href === '/marks') return words().marks;
  return item.href === '/batches' ? `${levels} & batches` : item.label;
}

/** Features shared with the phone app (same data as the app). */
export const NAV_MONEY: NavItem[] = [
  { href: '/school-fees', label: 'School fees', icon: Receipt },
  { href: '/fee-reminders', label: 'Remind all unpaid', icon: BellRing },
  { href: '/staff', label: 'Teacher pay & check-in', icon: Wallet },
  { href: '/expenses', label: 'Expenses & profit', icon: TrendingUp },
  { href: '/late-fee', label: 'Late fee', icon: Clock },
  { href: '/country', label: 'Country & payments', icon: Globe },
];

/** Daily work shared with the phone app. */
export const NAV_DAILY: NavItem[] = [
  { href: '/notifications', label: 'Notifications', icon: Bell },
  { href: '/notices', label: 'Notices', icon: Megaphone },
  { href: '/events', label: 'Events', icon: PartyPopper },
  { href: '/leave', label: 'Leave requests', icon: CalendarX2 },
  { href: '/online-classes', label: 'Online classes', icon: Video },
  { href: '/teams', label: 'Sports teams', icon: Medal },
];

/** Shown only to schools (same as the phone app). */
export const SCHOOL_ONLY = new Set(['/teams', '/school-fees', '/section-teachers']);

/** Only for academies that give marks (tuition, school). Sports, martial arts, dance… use levels instead. */
export const MARKS_ONLY = new Set(['/exams', '/marks', '/results', '/performance', '/insights', '/subjects', '/academic-years']);

/** Shown for this academy's kind: marks pages, level pages, or both. */
export const shownForMode = (mode: { marks: boolean; levels: boolean } | null) => (item: NavItem) => {
  if (item.href === '/progress') return Boolean(mode?.levels);
  return !MARKS_ONLY.has(item.href) || !mode || mode.marks;
};

/** Hidden for schools: they remind from School fees (term bills). */
export const NOT_SCHOOL = new Set(['/fee-reminders']);

/** Shown or hidden for this academy (school or not). */
export const shownFor = (isSchool: boolean) => (item: NavItem) => (isSchool ? !NOT_SCHOOL.has(item.href) : !SCHOOL_ONLY.has(item.href));

export const NAV_SETUP: NavItem[] = [
  { href: '/academy', label: 'Academy setup', icon: Sparkles },
  { href: '/subjects', label: 'Subjects', icon: BookOpen },
  { href: '/teachers', label: 'Teachers', icon: UserRound },
  { href: '/section-teachers', label: 'Section teachers', icon: UsersRound },
  { href: '/logins', label: 'App logins', icon: KeyRound },
  { href: '/password-requests', label: 'Password requests', icon: LockKeyhole },
  { href: '/teacher-activity', label: 'Teacher activity', icon: Activity },
  { href: '/academic-years', label: 'Academic years', icon: CalendarRange },
  { href: '/account', label: 'Your account', icon: CircleUserRound },
  { href: '/settings', label: 'Settings', icon: Settings },
];
