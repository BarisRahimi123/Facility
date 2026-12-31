import { notFound } from 'next/navigation';
import { GrantPacketSection } from '@/components/projects/packet/GrantPacketSection';
import { loadProjectContext } from '@/lib/grants/projectWorkspace';

interface GrantPacketPageProps {
  params: Promise<{ id: string }>;
}

// Phase 3 owns this route folder and src/components/projects/packet/.
export default async function GrantPacketPage({ params }: GrantPacketPageProps) {
  const { id } = await params;
  const context = await loadProjectContext(id);
  if (!context) notFound();

  return <GrantPacketSection context={context} />;
}
