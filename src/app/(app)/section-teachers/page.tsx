import type { Metadata } from 'next';
import { SectionTeachersView } from '@/components/views/SectionTeachersView';

export const metadata: Metadata = { title: 'Section teachers' };

export default function Page() {
  return <SectionTeachersView />;
}
