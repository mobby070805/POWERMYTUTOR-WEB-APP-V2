import type { Metadata } from 'next';
import { AcademyLevelsView } from '@/components/views/AcademyView';

export const metadata: Metadata = { title: 'Level list' };

export default async function Page({ params }: { params: Promise<{ activity: string }> }) {
  const { activity } = await params;
  return <AcademyLevelsView activity={decodeURIComponent(activity)} />;
}
