import type { Metadata } from 'next';
import { StaffView } from '@/components/views/StaffView';

export const metadata: Metadata = { title: 'Teachers: attendance & salary' };

export default function Page() {
  return <StaffView />;
}
