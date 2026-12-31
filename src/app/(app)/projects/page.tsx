import type { Metadata } from 'next';
import { listCapitalProjects } from '@/app/actions/capital-projects';
import { CreateProjectDialog } from '@/components/projects/CreateProjectDialog';
import { ProjectsTable } from '@/components/projects/ProjectsTable';
import { Card, CardContent } from '@/components/ui/card';
import { listProjectFacilityOptions } from '@/lib/grants/projectWorkspace';

export const metadata: Metadata = { title: 'Projects' };

export default async function ProjectsPage() {
  const [projectsResult, facilityOptions] = await Promise.all([
    listCapitalProjects(),
    listProjectFacilityOptions(),
  ]);
  const canCreate = facilityOptions.length > 0;

  return (
    <div className="container mx-auto space-y-6 px-4 py-8">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Projects</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Capital projects for your schools. Each one collects the need, scope, and evidence for a grant
            packet and a public page.
          </p>
        </div>
        {canCreate && <CreateProjectDialog facilities={facilityOptions} />}
      </div>

      <Card className="bg-card border-border">
        <CardContent className="p-0">
          {!projectsResult.ok && (
            <p role="alert" className="p-6 text-sm text-destructive">
              Projects could not be loaded: {projectsResult.error}
            </p>
          )}
          {projectsResult.ok && projectsResult.data.length === 0 && (
            <div className="p-6 text-sm text-muted-foreground">
              <p className="font-medium text-foreground">No capital projects yet</p>
              <p className="mt-1">
                {canCreate
                  ? 'Use New project to start one for a school, or open a school and use its Projects tab.'
                  : 'You can see projects once your district has one. Starting a project takes a district admin or site manager role, and the school must be assigned to a district.'}
              </p>
            </div>
          )}
          {projectsResult.ok && projectsResult.data.length > 0 && (
            <ProjectsTable projects={projectsResult.data} />
          )}
        </CardContent>
      </Card>
    </div>
  );
}
