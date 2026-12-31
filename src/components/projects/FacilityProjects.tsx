'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getFacilityProjects } from '@/app/actions/project-workspace';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { FacilityProjectsView } from '@/lib/grants/projectWorkspace';
import { CreateProjectDialog } from './CreateProjectDialog';
import { ProjectsTable } from './ProjectsTable';

interface FacilityProjectsProps {
  facilityId: string;
  facilityName: string;
}

/** Projects tab on the facility page: this school's capital projects and the create-from-facility flow. */
export function FacilityProjects({ facilityId, facilityName }: FacilityProjectsProps) {
  const [view, setView] = useState<FacilityProjectsView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isCurrent = true;
    getFacilityProjects(facilityId).then((result) => {
      if (!isCurrent) return;
      if (result.ok) {
        setView(result.data);
        setError(null);
      } else {
        setError(result.error);
      }
    });
    return () => {
      isCurrent = false;
    };
  }, [facilityId]);

  return (
    <Card className="bg-card border-border">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="text-xl">Capital projects</CardTitle>
          <CardDescription>
            Modernization and construction projects for this school. Each project feeds a grant packet and
            a public page.
          </CardDescription>
        </div>
        {view?.can_create && (
          <CreateProjectDialog fixedFacility={{ id: facilityId, name: facilityName }} />
        )}
      </CardHeader>
      <CardContent>
        {error && (
          <p role="alert" className="text-sm text-destructive">
            Projects could not be loaded: {error}
          </p>
        )}
        {!error && !view && <p className="text-sm text-muted-foreground">Loading projects...</p>}
        {view && !view.district_assigned && (
          <p className="text-sm text-muted-foreground">
            This school is not assigned to a district yet, so it cannot have capital projects. A platform
            administrator can assign it.
          </p>
        )}
        {view?.district_assigned && view.projects.length === 0 && (
          <p className="text-sm text-muted-foreground">
            No capital projects for this school yet.
            {view.can_create
              ? ' Use New project to start one.'
              : ' A district admin or site manager can start one.'}
          </p>
        )}
        {view && view.projects.length > 0 && <ProjectsTable projects={view.projects} showFacility={false} />}
        {view?.district_assigned && (
          <p className="mt-4 text-sm text-muted-foreground">
            <Link href="/projects" className="text-primary underline-offset-4 hover:underline">
              See all projects
            </Link>
          </p>
        )}
      </CardContent>
    </Card>
  );
}
