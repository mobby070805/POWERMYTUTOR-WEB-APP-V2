import type { Metadata } from 'next';
import { PrintReportCard } from '@/components/print/PrintPages';

export const metadata: Metadata = { title: 'Report card' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PrintReportCard id={decodeURIComponent(id)} />;
}
