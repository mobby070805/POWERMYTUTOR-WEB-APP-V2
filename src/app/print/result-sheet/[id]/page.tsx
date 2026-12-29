import type { Metadata } from 'next';
import { PrintResultSheet } from '@/components/print/PrintPages';

export const metadata: Metadata = { title: 'Result sheet' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PrintResultSheet id={decodeURIComponent(id)} />;
}
