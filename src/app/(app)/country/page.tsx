import type { Metadata } from 'next';
import { RegionView } from '@/components/views/RegionView';

export const metadata: Metadata = { title: 'Country & payments' };

export default function Page() {
  return <RegionView />;
}
