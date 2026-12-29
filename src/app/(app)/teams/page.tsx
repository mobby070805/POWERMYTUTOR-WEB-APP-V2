import type { Metadata } from 'next';
import { TeamsView } from '@/components/views/TeamsView';

export const metadata: Metadata = { title: 'Sports teams' };

export default function Page() {
  return <TeamsView />;
}
