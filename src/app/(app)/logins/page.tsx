import type { Metadata } from 'next';
import { LoginsView } from '@/components/views/LoginsView';

export const metadata: Metadata = { title: 'App logins' };

export default function Page() {
  return <LoginsView />;
}
