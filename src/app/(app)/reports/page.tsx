import type { Metadata } from 'next';
import { Reports } from '@/components/views/ByAcademy';

export const metadata: Metadata = { title: 'Reports' };

export default function Page() {
  return <Reports />;
}
