import type { Metadata } from 'next';
import { NoticesView } from '@/components/views/NoticesView';

export const metadata: Metadata = { title: 'Notices' };

export default function Page() {
  return <NoticesView />;
}
