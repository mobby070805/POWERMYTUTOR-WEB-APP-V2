import type { Metadata } from 'next';
import { OnlineClassesView } from '@/components/views/OnlineClassesView';

export const metadata: Metadata = { title: 'Online classes' };

export default function Page() {
  return <OnlineClassesView />;
}
