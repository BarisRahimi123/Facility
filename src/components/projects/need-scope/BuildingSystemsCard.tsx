'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { addCapitalProjectLink, removeCapitalProjectLink } from '@/app/actions/capital-projects';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { formatCalendarDate } from '@/lib/grants/labels';
import type { SnapshotSystemFacts } from '@/lib/grants/snapshot';
import { ExhibitRoles, ProjectLinkTypes } from '@/types/grants';

export interface SystemChoice {
  facts: SnapshotSystemFacts;
  /** Id of the `condition_evidence` link when the system is attached. */
  link_id: string | null;
}

export interface SystemGroup {
  building_id: string;
  building_name: string;
  in_scope: boolean;
  systems: SystemChoice[];
}

interface BuildingSystemsCardProps {
  projectId: string;
  facilityId: string;
  /** In-scope buildings, plus any other building that still has a system attached. */
  groups: SystemGroup[];
  canWrite: boolean;
}

function systemDetail(system: SnapshotSystemFacts): string {
  const installed = formatCalendarDate(system.installation_date);
  return [
    system.name ? system.system_type : null,
    system.condition ? `Condition: ${system.condition}` : 'Condition not recorded',
    installed ? `Installed ${installed}` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** Building-system picker: attaches live `building_systems` rows as condition evidence. */
export function BuildingSystemsCard({ projectId, facilityId, groups, canWrite }: BuildingSystemsCardProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [pendingId, setPendingId] = useState<string | null>(null);
  const isBusy = isRefreshing || pendingId !== null;

  async function toggleSystem(system: SystemChoice, isAttached: boolean) {
    setPendingId(system.facts.id);
    const result = isAttached
      ? await addCapitalProjectLink(projectId, {
          link_type: ProjectLinkTypes.BUILDING_SYSTEM,
          linked_id: system.facts.id,
          exhibit_role: ExhibitRoles.CONDITION_EVIDENCE,
        })
      : system.link_id
        ? await removeCapitalProjectLink(system.link_id)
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
        <CardTitle className="text-xl">Building systems</CardTitle>
        <CardDescription>
          Pick the systems this project repairs or replaces. Their recorded condition becomes evidence of
          need.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {groups.length === 0 && (
          <p className="text-sm text-muted-foreground">
            Put a building in scope to see its systems here.
          </p>
        )}
        {groups.map((group) => (
          <section key={group.building_id} aria-labelledby={`systems-${group.building_id}`}>
            <h3 id={`systems-${group.building_id}`} className="text-sm font-semibold text-foreground">
              {group.building_name}
              {!group.in_scope && (
                <span className="ml-2 font-normal text-muted-foreground">Not in scope</span>
              )}
            </h3>
            {group.systems.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">
                No systems are recorded for this building.{' '}
                <Link
                  href={`/facility/${facilityId}/buildings/${group.building_id}`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  Open the building to add one
                </Link>
              </p>
            ) : (
              <ul className="mt-2 divide-y divide-border rounded-md border border-border">
                {group.systems.map((system) => {
                  const checkboxId = `system-${system.facts.id}`;
                  return (
                    <li key={system.facts.id} className="flex items-start gap-3 px-3 py-2.5">
                      <Checkbox
                        id={checkboxId}
                        checked={system.link_id !== null}
                        onCheckedChange={(checked) => toggleSystem(system, checked === true)}
                        disabled={!canWrite || isBusy}
                        className="mt-0.5"
                      />
                      <label htmlFor={checkboxId} className="min-w-0 flex-1 cursor-pointer text-sm">
                        <span className="font-medium text-foreground">
                          {system.facts.name ?? system.facts.system_type ?? 'Building system'}
                        </span>
                        <span className="block text-muted-foreground">{systemDetail(system.facts)}</span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        ))}
      </CardContent>
    </Card>
  );
}
