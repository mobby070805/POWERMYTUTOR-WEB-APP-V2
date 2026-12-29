import type { Metadata } from 'next';
import { Dashboard } from '@/components/views/ByAcademy';

export const metadata: Metadata = { title: 'Dashboard' };

export default function Page() {
  return <Dashboard />;
}
