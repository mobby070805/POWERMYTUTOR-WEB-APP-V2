import { FamilyHomeworkDetail } from '@/components/portal/FamilyPages';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <FamilyHomeworkDetail id={decodeURIComponent(id)} />;
}
