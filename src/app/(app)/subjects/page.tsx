import type { Metadata } from 'next';
import { SubjectsView } from '@/components/views/SetupViews';

export const metadata: Metadata = { title: 'Subjects' };

export default function Page() {
  return <SubjectsView />;
}
