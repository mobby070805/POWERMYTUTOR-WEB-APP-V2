import type { Metadata } from 'next';
import { TeacherActivityView } from '@/components/views/LoginsView';

export const metadata: Metadata = { title: 'Teacher activity' };

export default function Page() {
  return <TeacherActivityView />;
}
