import { notFound } from 'next/navigation';
import { NeedScopeSection } from '@/components/projects/need-scope/NeedScopeSection';
import { loadNeedScopeWorkspace } from '@/lib/grants/projectWorkspace';

interface NeedScopePageProps {
  params: Promise<{ id: string }>;
}

export default async function NeedScopePage({ params }: NeedScopePageProps) {
  const { id } = await params;
  const workspace = await loadNeedScopeWorkspace(id);
  if (!workspace) notFound();

  return <NeedScopeSection workspace={workspace} />;
}
