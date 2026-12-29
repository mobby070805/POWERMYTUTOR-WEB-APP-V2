import type { Metadata } from 'next';
import { SalaryView } from '@/components/views/StaffView';

export const metadata: Metadata = { title: 'Teacher salary' };

export default async function Page({ params }: { params: Promise<{ teacherId: string }> }) {
  const { teacherId } = await params;
  return <SalaryView teacherId={decodeURIComponent(teacherId)} />;
}
