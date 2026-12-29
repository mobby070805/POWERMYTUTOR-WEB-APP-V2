import { Suspense } from 'react';
import { TeacherAttendance } from '@/components/portal/TeacherPages';

export default async function Page({ params }: { params: Promise<{ batchId: string }> }) {
  const { batchId } = await params;
  return (
    <Suspense>
      <TeacherAttendance batchId={decodeURIComponent(batchId)} />
    </Suspense>
  );
}
