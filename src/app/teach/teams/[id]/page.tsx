import { TeamDetailView, TeamsCoachMode } from '@/components/views/TeamsView';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <TeamsCoachMode>
      <TeamDetailView id={decodeURIComponent(id)} />
    </TeamsCoachMode>
  );
}
