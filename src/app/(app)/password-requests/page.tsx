import type { Metadata } from 'next';
import { PasswordRequestsView } from '@/components/views/LoginsView';

export const metadata: Metadata = { title: 'Password requests' };

export default function Page() {
  return <PasswordRequestsView />;
}
