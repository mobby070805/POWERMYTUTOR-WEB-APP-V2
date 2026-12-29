import type { Metadata } from 'next';
import { BatchesView } from '@/components/views/BatchesView';

export const metadata: Metadata = { title: 'Batches' };

export default function Page() {
  return <BatchesView />;
}
