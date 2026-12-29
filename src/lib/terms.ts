/**
 * Words that change by country. India says "Class VIII", the US "Grade 8", the UK "Year 9" —
 * each center picks its own, and every screen reads it from here.
 */
import { useStore } from './store';

const ROMAN = ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII', 'XIII'];

export interface LevelSystem {
  id: string;
  label: string;
  plural: string;
  /** Where this naming is common. */
  where: string;
  /** Name of level n, e.g. 8 → "Class VIII". */
  nameFor: (n: number) => string;
  max: number;
}

export const LEVEL_SYSTEMS: LevelSystem[] = [
  { id: 'class-roman', label: 'Class', plural: 'Classes', where: 'India — Class I to XII', nameFor: (n) => `Class ${ROMAN[n] ?? n}`, max: 12 },
  { id: 'class-number', label: 'Class', plural: 'Classes', where: 'India — Class 1 to 12', nameFor: (n) => `Class ${n}`, max: 12 },
  { id: 'standard', label: 'Standard', plural: 'Standards', where: 'India — Std 1 to 12', nameFor: (n) => `Std ${n}`, max: 12 },
  { id: 'grade', label: 'Grade', plural: 'Grades', where: 'USA, Canada, UAE, Singapore — Grade 1 to 12', nameFor: (n) => `Grade ${n}`, max: 12 },
  { id: 'year', label: 'Year', plural: 'Years', where: 'UK, Australia, New Zealand — Year 1 to 13', nameFor: (n) => `Year ${n}`, max: 13 },
  { id: 'form', label: 'Form', plural: 'Forms', where: 'Malaysia, Kenya — Form 1 to 6', nameFor: (n) => `Form ${n}`, max: 6 },
];

export interface Terms {
  /** "Class", "Grade"… */
  Level: string;
  /** "Classes", "Grades"… */
  Levels: string;
  level: string;
  levels: string;
}

export function termsFor(label: string | undefined, plural: string | undefined): Terms {
  const Level = label?.trim() || 'Class';
  const Levels = plural?.trim() || `${Level}s`;
  return { Level, Levels, level: Level.toLowerCase(), levels: Levels.toLowerCase() };
}

export function useTerms(): Terms {
  const { center } = useStore();
  return termsFor(center.levelLabel, center.levelLabelPlural);
}
