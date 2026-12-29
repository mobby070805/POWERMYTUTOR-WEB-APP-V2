import type { Metadata } from 'next';
import { FamilyLayout } from '@/components/portal/FamilyPages';

export const metadata: Metadata = { title: 'Parent' };

export default function Layout({ children }: { children: React.ReactNode }) {
  return <FamilyLayout>{children}</FamilyLayout>;
}
