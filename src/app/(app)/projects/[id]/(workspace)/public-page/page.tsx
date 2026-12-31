import { notFound } from 'next/navigation';
import { PublicPageSection } from '@/components/projects/public-page/PublicPageSection';
import { loadProjectContext } from '@/lib/grants/projectWorkspace';

interface PublicPageRouteProps {
  params: Promise<{ id: string }>;
}

// Phase 4 owns this route folder and src/components/projects/public-page/.
export default async function PublicPageRoute({ params }: PublicPageRouteProps) {
  const { id } = await params;
  const context = await loadProjectContext(id);
  if (!context) notFound();

  return <PublicPageSection context={context} />;
}
