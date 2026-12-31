'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { addCapitalProjectLink, removeCapitalProjectLink } from '@/app/actions/capital-projects';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CONSTRUCTION_TYPE_LABELS, formatCalendarDate } from '@/lib/grants/labels';
import type { SnapshotBuildingFacts, SnapshotRow } from '@/lib/grants/snapshot';
import { ExhibitRoles, ProjectLinkTypes } from '@/types/grants';
import { DataGapLink } from '../gaps/DataGapLink';
import { DataGapKinds } from '../gaps/dataGapKinds';

export interface ScopeBuilding {
  facts: SnapshotBuildingFacts;
  /** Id of the `scope` link when the building is in scope. */
  scope_link_id: string | null;
  /** Live `buildings` row for the editor. Null when the viewer cannot edit. */
  row: SnapshotRow | null;
}

interface ScopeBuildingsCardProps {
  projectId: string;
  facilityId: string;
  facilityName: string;
  buildings: ScopeBuilding[];
  canWrite: boolean;
}

const numberFormat = new Intl.NumberFormat('en-US');

/** Building picker: every live building of the school, with a switch for whether the project covers it. */
export function ScopeBuildingsCard({
  projectId,
  facilityId,
  facilityName,
  buildings,
  canWrite,
}: ScopeBuildingsCardProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const isBusy = isRefreshing || pendingId !== null;
  const inScopeCount = buildings.filter((building) => building.scope_link_id).length;

  async function toggleScope(building: ScopeBuilding, isInScope: boolean) {
    setPendingId(building.facts.id);
    const result = isInScope
      ? await addCapitalProjectLink(projectId, {
          link_type: ProjectLinkTypes.BUILDING,
          linked_id: building.facts.id,
          exhibit_role: ExhibitRoles.SCOPE,
        })
      : building.scope_link_id
        ? await removeCapitalProjectLink(building.scope_link_id)
        : null;
    setPendingId(null);

    if (result && !result.ok) {
      toast.error(result.error);
      return;
    }
    startRefresh(() => router.refresh());
  }

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-xl">Buildings in scope</CardTitle>
        <CardDescription>
          {buildings.length === 0
            ? `Buildings recorded for ${facilityName} appear here.`
            : `${inScopeCount} of ${buildings.length} buildings at ${facilityName} are in this project.`}
        </CardDescription>
      </CardHeader>
      <CardContent>
        {buildings.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This school has no buildings on record, so there is nothing to put in scope.{' '}
            <Link
              href={`/facility/${facilityId}/buildings/new`}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Add a building
            </Link>
          </p>
        ) : (
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead className="w-24">In scope</TableHead>
                <TableHead>Building</TableHead>
                <TableHead>Construction type</TableHead>
                <TableHead>Year built</TableHead>
                <TableHead>Last modernization</TableHead>
                <TableHead className="text-right">Square feet</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {buildings.map((building) => {
                const { facts } = building;
                const isInScope = building.scope_link_id !== null;
                const yearBuilt = facts.year_built ?? formatCalendarDate(facts.construction_date);
                return (
                  <TableRow key={facts.id}>
                    <TableCell>
                      <Checkbox
                        checked={isInScope}
                        onCheckedChange={(checked) => toggleScope(building, checked === true)}
                        disabled={!canWrite || isBusy}
                        aria-label={`${facts.name} is in scope`}
                      />
                    </TableCell>
                    <TableCell>
                      <Link
                        href={`/facility/${facilityId}/buildings/${facts.id}`}
                        className="font-medium text-foreground underline-offset-4 hover:underline"
                      >
                        {facts.name}
                      </Link>
                      {facts.building_number && (
                        <span className="ml-2 text-muted-foreground">No. {facts.building_number}</span>
                      )}
                    </TableCell>
                    <TableCell>
                      {facts.construction_type ? (
                        CONSTRUCTION_TYPE_LABELS[facts.construction_type]
                      ) : (
                        <MissingValue>
                          <DataGapLink
                            kind={DataGapKinds.BUILDING}
                            row={building.row}
                            label="Add construction type"
                            recordName={facts.name}
                            focusGrantData
                          />
                        </MissingValue>
                      )}
                    </TableCell>
                    <TableCell>
                      {yearBuilt ?? (
                        <MissingValue>
                          <DataGapLink
                            kind={DataGapKinds.BUILDING}
                            row={building.row}
                            label="Add year built"
                            recordName={facts.name}
                          />
                        </MissingValue>
                      )}
                    </TableCell>
                    <TableCell>
                      {formatCalendarDate(facts.last_modernization_date) ?? (
                        <span className="text-muted-foreground">None recorded</span>
                      )}
                    </TableCell>
                    <TableCell className="text-right">
                      {facts.square_footage === null ? (
                        <span className="text-muted-foreground">Not recorded</span>
                      ) : (
                        numberFormat.format(facts.square_footage)
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </CardContent>
    </Card>
  );
}

function MissingValue({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex flex-wrap items-center gap-x-2">
      <span className="text-muted-foreground">Not recorded</span>
      {children}
    </span>
  );
}
