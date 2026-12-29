import type { Metadata } from 'next';
import { TeacherLayout } from '@/components/portal/TeacherPages';

export const metadata: Metadata = { title: 'Teacher' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <TeacherLayout>{children}</TeacherLayout>;
}
