import type { Metadata } from 'next';
import { AdminView } from '@/components/admin/AdminView';

export const metadata: Metadata = { title: 'Customers', robots: { index: false } };

export default function Page() {
  return <AdminView />;
}
