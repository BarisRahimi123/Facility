import type { ReactNode } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronRight } from 'lucide-react';
import { ProjectStatusBadge } from '@/components/projects/ProjectStatusBadge';
import { ProjectSectionNav } from '@/components/projects/workspace/ProjectSectionNav';
import { FUNDING_PATH_LABELS, PROJECT_TYPE_LABELS } from '@/lib/grants/labels';
import { loadProjectContext } from '@/lib/grants/projectWorkspace';

interface ProjectWorkspaceLayoutProps {
  children: ReactNode;
  params: Promise<{ id: string }>;
}

// Shared chrome for the three workspace sections. Routes outside this route
// group, such as a print view, do not get the header or the section nav.
export default async function ProjectWorkspaceLayout({ children, params }: ProjectWorkspaceLayoutProps) {
  const { id } = await params;
  const context = await loadProjectContext(id);
  if (!context) notFound();

  const { project, facility, district } = context;

  return (
    <div className="container mx-auto space-y-6 px-4 py-8">
      <header className="space-y-3">
        <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-muted-foreground">
          <Link href="/projects" className="underline-offset-4 hover:text-foreground hover:underline">
            Projects
          </Link>
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
          <span className="text-foreground">{project.name}</span>
        </nav>

        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-bold text-foreground">{project.name}</h1>
          <ProjectStatusBadge status={project.status} />
        </div>

        <p className="text-sm text-muted-foreground">
          <Link
            href={`/facility/${facility.id}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {facility.name || 'School record'}
          </Link>
          {district.name ? ` · ${district.name}` : ''}
          {` · ${PROJECT_TYPE_LABELS[project.project_type] ?? project.project_type}`}
          {` · ${FUNDING_PATH_LABELS[project.funding_path] ?? project.funding_path}`}
        </p>

        {!context.can_write && (
          <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            You can view this project. Changing it takes a district admin or site manager role.
          </p>
        )}
      </header>

      <ProjectSectionNav projectId={project.id} />

      {children}
    </div>
  );
}
