import Link from 'next/link';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { FUNDING_PATH_LABELS, PROJECT_TYPE_LABELS, formatCalendarDate } from '@/lib/grants/labels';
import type { CapitalProjectListItem } from '@/lib/grants/schemas';
import { ProjectStatusBadge } from './ProjectStatusBadge';
import { projectHref } from './sections';

interface ProjectsTableProps {
  projects: CapitalProjectListItem[];
  /** Hide the school column when every row belongs to the same school. */
  showFacility?: boolean;
}

export function ProjectsTable({ projects, showFacility = true }: ProjectsTableProps) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Project</TableHead>
          {showFacility && <TableHead>School</TableHead>}
          <TableHead>Type</TableHead>
          <TableHead>Funding path</TableHead>
          <TableHead>Status</TableHead>
          <TableHead>Target application</TableHead>
          <TableHead>Last updated</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {projects.map((project) => (
          <TableRow key={project.id}>
            <TableCell className="font-medium">
              <Link href={projectHref(project.id)} className="text-primary underline-offset-4 hover:underline">
                {project.name}
              </Link>
            </TableCell>
            {showFacility && (
              <TableCell>
                <Link
                  href={`/facility/${project.facility_id}`}
                  className="text-foreground underline-offset-4 hover:underline"
                >
                  {project.facility_name ?? 'School record'}
                </Link>
              </TableCell>
            )}
            <TableCell>{PROJECT_TYPE_LABELS[project.project_type] ?? project.project_type}</TableCell>
            <TableCell>{FUNDING_PATH_LABELS[project.funding_path] ?? project.funding_path}</TableCell>
            <TableCell>
              <ProjectStatusBadge status={project.status} />
            </TableCell>
            <TableCell>
              {formatCalendarDate(project.target_application_date) ?? (
                <span className="text-muted-foreground">Not set</span>
              )}
            </TableCell>
            <TableCell className="text-muted-foreground">{formatCalendarDate(project.updated_at)}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
