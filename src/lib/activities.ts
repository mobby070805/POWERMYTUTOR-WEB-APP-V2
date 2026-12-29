/**
 * The activities an academy can teach (same keys as the server and the phone app), grouped for the
 * Admin's setup page, and the words each one uses. Copy of the phone app's lib/activities.ts with
 * web icons.
 */
import {
  Activity,
  Baby,
  Brush,
  Building2,
  Calculator,
  CircleDot,
  CirclePlus,
  Crown,
  Dribbble,
  Footprints,
  GraduationCap,
  Hand,
  Leaf,
  Music,
  Swords,
  Trophy,
  Volleyball,
  Waves,
  Zap,
} from 'lucide-react';
import { words } from './region';

export type ActivityKey =
  | 'tuition' | 'abacus' | 'chess' | 'music' | 'dance' | 'karate' | 'silambam' | 'taekwondo'
  | 'swimming' | 'cricket' | 'football' | 'badminton' | 'skating' | 'art' | 'yoga' | 'other'
  | 'school' | 'volleyball' | 'basketball' | 'handball' | 'tennis' | 'judo';

type Icon = React.ComponentType<{ className?: string }>;

export const GROUPS: { title: string; items: { key: ActivityKey; label: string; icon: Icon }[] }[] = [
  { title: 'Study', items: [{ key: 'school', label: 'School', icon: Building2 }, { key: 'tuition', label: 'Tuition', icon: GraduationCap }, { key: 'abacus', label: 'Abacus', icon: Calculator }, { key: 'chess', label: 'Chess', icon: Crown }] },
  { title: 'Music & dance', items: [{ key: 'music', label: 'Music', icon: Music }, { key: 'dance', label: 'Dance', icon: Footprints }] },
  { title: 'Martial arts', items: [{ key: 'karate', label: 'Karate', icon: Hand }, { key: 'silambam', label: 'Silambam', icon: Swords }, { key: 'taekwondo', label: 'Taekwondo', icon: Zap }] },
  {
    title: 'Sports',
    items: [
      { key: 'swimming', label: 'Swimming', icon: Waves },
      { key: 'cricket', label: 'Cricket', icon: CircleDot },
      { key: 'football', label: 'Football', icon: Trophy },
      { key: 'badminton', label: 'Badminton', icon: Activity },
      { key: 'skating', label: 'Skating', icon: Zap },
      { key: 'volleyball', label: 'Volleyball', icon: Volleyball },
      { key: 'basketball', label: 'Basketball', icon: Dribbble },
      { key: 'handball', label: 'Handball', icon: Hand },
      { key: 'tennis', label: 'Tennis', icon: CircleDot },
      { key: 'judo', label: 'Judo', icon: Baby },
    ],
  },
  { title: 'Creative & wellness', items: [{ key: 'art', label: 'Art & craft', icon: Brush }, { key: 'yoga', label: 'Yoga / fitness', icon: Leaf }] },
  { title: 'Something else', items: [{ key: 'other', label: 'Other', icon: CirclePlus }] },
];

export const LABEL = Object.fromEntries(GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.label]))) as Record<ActivityKey, string>;
export const ICON = Object.fromEntries(GROUPS.flatMap((g) => g.items.map((i) => [i.key, i.icon]))) as Record<ActivityKey, Icon>;

const MARTIAL: ActivityKey[] = ['karate', 'taekwondo', 'judo'];
const SPORT: ActivityKey[] = ['swimming', 'cricket', 'football', 'badminton', 'skating', 'volleyball', 'basketball', 'handball', 'tennis'];

/** Words for one activity. */
export function wordsFor(key: string) {
  const k = key as ActivityKey;
  if (k === 'tuition' || k === 'school' || !key) return { marks: true, progress: words().marks, homework: 'Homework', level: 'Level' };
  if (MARTIAL.includes(k)) return { marks: false, progress: 'Belts', homework: 'Practice', level: 'Belt' };
  if (SPORT.includes(k)) return { marks: false, progress: 'Levels', homework: 'Drills', level: 'Level' };
  return { marks: false, progress: 'Progress', homework: 'Practice', level: k === 'music' ? 'Grade' : 'Level' };
}

export interface Level { id: string; name: string; skills: { id: string; name: string }[] }

export interface AcademyInfo {
  academy: { activities: ActivityKey[]; other: string; set: boolean };
  catalog: { key: ActivityKey; label: string; marks: boolean }[];
  batchActivity: Record<string, ActivityKey>;
  levels: Record<string, Level[]>;
}
