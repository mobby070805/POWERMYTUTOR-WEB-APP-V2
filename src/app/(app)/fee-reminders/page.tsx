import type { Metadata } from 'next';
import { FeeRemindersView } from '@/components/views/FeeRemindersView';

export const metadata: Metadata = { title: 'Remind all unpaid' };

export default function Page() {
  return <FeeRemindersView />;
}
