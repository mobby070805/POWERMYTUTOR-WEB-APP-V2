'use client';

import { createContext, useContext } from 'react';
import type { Exam, Student } from '@/lib/types';

export interface UIActions {
  openStudentForm: (s?: Student | null) => void;
  openExamForm: (e?: Exam | null) => void;
  openSearch: () => void;
}

export const UIContext = createContext<UIActions>({
  openStudentForm: () => {},
  openExamForm: () => {},
  openSearch: () => {},
});

export function useUI() {
  return useContext(UIContext);
}
