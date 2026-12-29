import type { Metadata } from 'next';
import { StudentProfileView } from '@/components/views/StudentProfileView';

export const metadata: Metadata = { title: 'Student' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <StudentProfileView id={decodeURIComponent(id)} />;
}
