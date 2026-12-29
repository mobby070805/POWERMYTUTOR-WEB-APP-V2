import type { Metadata } from 'next';
import { ExpensesView } from '@/components/views/ExpensesView';

export const metadata: Metadata = { title: 'Expenses & profit' };

export default function Page() {
  return <ExpensesView />;
}
