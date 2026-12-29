import type { Metadata } from 'next';
import { AcademyView } from '@/components/views/AcademyView';

export const metadata: Metadata = { title: 'Academy setup' };

export default function Page() {
  return <AcademyView />;
}
