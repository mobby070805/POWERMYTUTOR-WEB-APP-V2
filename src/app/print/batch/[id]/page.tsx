import type { Metadata } from 'next';
import { PrintBatch } from '@/components/print/PrintPages';

export const metadata: Metadata = { title: 'Batch report cards' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PrintBatch id={decodeURIComponent(id)} />;
}
