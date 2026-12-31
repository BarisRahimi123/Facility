import type { NeedScopeWorkspace } from '@/lib/grants/projectWorkspace';
import { ExhibitRoles, ProjectLinkTypes } from '@/types/grants';
import { BuildingSystemsCard, type SystemGroup } from './BuildingSystemsCard';
import { ExhibitsCard } from './ExhibitsCard';
import { ProjectDetailsForm } from './ProjectDetailsForm';
import { SchoolFactsCard } from './SchoolFactsCard';
import { ScopeBuildingsCard, type ScopeBuilding } from './ScopeBuildingsCard';

interface NeedScopeSectionProps {
  workspace: NeedScopeWorkspace;
}

/** Need and Scope: project details, the school's live facts, the building and system pickers, and exhibits. */
export function NeedScopeSection({ workspace }: NeedScopeSectionProps) {
  const { context, facts, links } = workspace;
  const { project, facility, can_write: canWrite } = context;

  const scopeLinkIds = new Map<string, string>();
  const systemLinkIds = new Map<string, string>();
  for (const { link } of links) {
    if (link.link_type === ProjectLinkTypes.BUILDING && link.exhibit_role === ExhibitRoles.SCOPE) {
      scopeLinkIds.set(link.linked_id, link.id);
    }
    if (link.link_type === ProjectLinkTypes.BUILDING_SYSTEM) systemLinkIds.set(link.linked_id, link.id);
  }

  const buildingRows = new Map(workspace.building_rows.map((row) => [String(row.id), row]));
  const buildings: ScopeBuilding[] = facts.buildings.map((building) => ({
    facts: building,
    scope_link_id: scopeLinkIds.get(building.id) ?? null,
    // The editor row is only sent to people who can use it.
    row: canWrite ? (buildingRows.get(building.id) ?? null) : null,
  }));

  const systemGroups: SystemGroup[] = facts.buildings
    .map((building) => ({
      building_id: building.id,
      building_name: building.name,
      in_scope: scopeLinkIds.has(building.id),
      systems: building.systems.map((system) => ({
        facts: system,
        link_id: systemLinkIds.get(system.id) ?? null,
      })),
    }))
    .filter((group) => group.in_scope || group.systems.some((system) => system.link_id !== null));

  const exhibits = links.filter(
    ({ link }) =>
      link.link_type !== ProjectLinkTypes.BUILDING && link.link_type !== ProjectLinkTypes.BUILDING_SYSTEM
  );

  return (
    <div className="space-y-6">
      <ProjectDetailsForm
        project={project}
        canWrite={canWrite}
        districtUsesPla={facts.district.uses_pla_default}
      />
      <SchoolFactsCard facility={facts.facility} facilityRow={canWrite ? workspace.facility_row : null} />
      <ScopeBuildingsCard
        projectId={project.id}
        facilityId={facility.id}
        facilityName={facility.name}
        buildings={buildings}
        canWrite={canWrite}
      />
      <BuildingSystemsCard
        projectId={project.id}
        facilityId={facility.id}
        groups={systemGroups}
        canWrite={canWrite}
      />
      <ExhibitsCard
        projectId={project.id}
        facilityId={facility.id}
        exhibits={exhibits}
        attachable={workspace.attachable}
        unavailable={workspace.unavailable}
        canWrite={canWrite}
      />
    </div>
  );
}
