import type { Metadata } from 'next';
import { PrintInvoice } from '@/components/print/InvoiceDoc';

export const metadata: Metadata = { title: 'Invoice' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PrintInvoice id={decodeURIComponent(id)} />;
}
