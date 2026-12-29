import type { Metadata } from 'next';
import { LateFeeView } from '@/components/views/LateFeeView';

export const metadata: Metadata = { title: 'Late fee' };

export default function Page() {
  return <LateFeeView />;
}
