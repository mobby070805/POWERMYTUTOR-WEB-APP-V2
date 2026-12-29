import type { Metadata } from 'next';
import { Suspense } from 'react';
import { AttendanceView } from '@/components/views/AttendanceView';

export const metadata: Metadata = { title: 'Attendance' };

export default function Page() {
  return (
    <Suspense>
      <AttendanceView />
    </Suspense>
  );
}
