import type { Metadata } from 'next';
import { ParentPortal } from '@/components/parent/ParentPortal';

export const metadata: Metadata = { title: 'Parent portal' };

export default function Page() {
  return <ParentPortal />;
}
