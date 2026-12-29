import type { Metadata } from 'next';
import { AcademicYearsView } from '@/components/views/SetupViews';

export const metadata: Metadata = { title: 'Academic years' };

export default function Page() {
  return <AcademicYearsView />;
}
