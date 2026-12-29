import type { Metadata, Viewport } from 'next';
import { TeacherApp } from '@/components/teacher/TeacherApp';

export const metadata: Metadata = { title: 'Teacher app' };
export const viewport: Viewport = { themeColor: '#FFFFFF', width: 'device-width', initialScale: 1, maximumScale: 1 };

export default function Page() {
  return <TeacherApp />;
}
