import { TeacherExamMarks } from '@/components/portal/TeacherPages';

export default async function Page({ params }: { params: Promise<{ examId: string }> }) {
  const { examId } = await params;
  return <TeacherExamMarks examId={decodeURIComponent(examId)} />;
}
