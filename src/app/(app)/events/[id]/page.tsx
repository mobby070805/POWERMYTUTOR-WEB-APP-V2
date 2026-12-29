import type { Metadata } from 'next';
import { EventDetailView } from '@/components/views/EventsView';

export const metadata: Metadata = { title: 'Event' };

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EventDetailView id={decodeURIComponent(id)} />;
}
