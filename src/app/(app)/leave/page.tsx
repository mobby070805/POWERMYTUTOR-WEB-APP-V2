import type { Metadata } from 'next';
import { LeaveView } from '@/components/views/LeaveView';

export const metadata: Metadata = { title: 'Leave requests' };

export default function Page() {
  return <LeaveView />;
}
