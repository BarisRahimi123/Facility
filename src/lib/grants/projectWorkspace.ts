// Server-side loaders for the staff workspace at /projects/[id].
//
// `loadProjectContext` is the shared entry point for every workspace section
// (Need and Scope, Grant Packet, Public Page and Feedback). It is wrapped in
// React `cache`, so the layout and the section page share one read per request.
//
// All reads go through the service role after an explicit district check, the
// same pattern as src/app/actions/capital-projects.ts. Only live rows are read.

import { cache } from 'react';
import { getServiceRoleClient } from '@/lib/supabase/server';
import type { CapitalProject, CapitalProjectLink, ProjectLinkType } from '@/types/grants';
import type { CapitalProjectListItem } from './schemas';
import { getDistrictAccess, listWritableDistrictIds, requireGrantUser } from './access';
import {
  buildingItem,
  buildingSystemItem,
  loadExhibitSources,
  resolveProjectLinks,
  type ExhibitSourceItem,
  type ResolvedProjectLink,
} from './exhibitSources';
import {
  assembleFactsSnapshot,
  loadSnapshotSourceRows,
  type GrantFactsSnapshot,
  type SnapshotClient,
  type SnapshotRow,
} from './snapshot';

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export interface ProjectWorkspaceContext {
  project: CapitalProject;
  facility: { id: string; name: string };
  district: { id: string; name: string };
  /** district_admin, site_manager, or platform admin. */
  can_write: boolean;
  /** district_admin or platform admin. */
  can_manage_district: boolean;
}

/**
 * The project plus what the caller may do with it. Returns null when the id is
 * malformed, the project does not exist, or the caller cannot read its district,
 * so pages can answer all three with `notFound()`.
 */
export const loadProjectContext = cache(async (projectId: string): Promise<ProjectWorkspaceContext | null> => {
  if (!isUuid(projectId)) return null;

  const user = await requireGrantUser();
  const admin = getServiceRoleClient();

  const { data: project, error } = await admin
    .from('capital_projects')
    .select('*')
    .eq('id', projectId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!project) return null;

  const access = await getDistrictAccess(user.id, project.district_id);
  if (!access.can_read) return null;

  const [{ data: facility }, { data: district }] = await Promise.all([
    admin.from('facilities').select('id, name').eq('id', project.facility_id).maybeSingle(),
    admin.from('districts').select('id, name').eq('id', project.district_id).maybeSingle(),
  ]);

  return {
    project: project as CapitalProject,
    facility: { id: project.facility_id, name: facility?.name ?? '' },
    district: { id: project.district_id, name: district?.name ?? '' },
    can_write: access.can_write,
    can_manage_district: access.can_manage_district,
  };
});

export interface NeedScopeWorkspace {
  context: ProjectWorkspaceContext;
  /** Computed from live rows on every load. Not the stored packet snapshot. */
  facts: GrantFactsSnapshot;
  /** Full live `facilities` row, as the facility editor expects it. */
  facility_row: SnapshotRow;
  /** Full live `buildings` rows, as the building editor expects them. */
  building_rows: SnapshotRow[];
  links: ResolvedProjectLink[];
  /** Photos, documents, work orders, and renovation records that can be attached. */
  attachable: ExhibitSourceItem[];
  /** Source tables that could not be read. */
  unavailable: ProjectLinkType[];
}

export async function loadNeedScopeWorkspace(projectId: string): Promise<NeedScopeWorkspace | null> {
  const context = await loadProjectContext(projectId);
  if (!context) return null;

  const client = getServiceRoleClient() as unknown as SnapshotClient;
  const rows = await loadSnapshotSourceRows(client, projectId);
  const facts = assembleFactsSnapshot(rows);
  const facilityId = context.facility.id;

  const buildings = facts.buildings.map((building) => ({ id: building.id, name: building.name }));
  const buildingNames = new Map(buildings.map((building) => [building.id, building.name]));
  const facilityBuildingRows = rows.buildings.filter((row) => buildingNames.has(String(row.id)));

  const exhibitSources = await loadExhibitSources(client, facilityId, buildings);

  const sortedLinks = [...(rows.links as unknown as CapitalProjectLink[])].sort(
    (a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)
  );
  const links = resolveProjectLinks(sortedLinks, [
    ...facilityBuildingRows.map((row) => buildingItem(row, facilityId)),
    ...rows.systems
      .filter((row) => buildingNames.has(String(row.building_id)))
      .map((row) => buildingSystemItem(row, facilityId, buildingNames.get(String(row.building_id)) ?? null)),
    ...exhibitSources.items,
  ]);

  return {
    context,
    facts,
    facility_row: rows.facility,
    building_rows: facilityBuildingRows,
    links,
    attachable: exhibitSources.items,
    unavailable: exhibitSources.unavailable,
  };
}

export interface ProjectFacilityOption {
  id: string;
  name: string;
  district_name: string | null;
}

/** Schools the caller may start a capital project for: district-assigned, in a district they can write to. */
export async function listProjectFacilityOptions(): Promise<ProjectFacilityOption[]> {
  const user = await requireGrantUser();
  const districtIds = await listWritableDistrictIds(user.id);
  if (districtIds !== 'all' && districtIds.length === 0) return [];

  const admin = getServiceRoleClient();
  let query = admin
    .from('facilities')
    .select('id, name, district_id, districts(name)')
    .not('district_id', 'is', null)
    .order('name', { ascending: true });
  if (districtIds !== 'all') query = query.in('district_id', districtIds);

  const { data, error } = await query;
  if (error) throw new Error(error.message);

  return (data ?? []).map((row) => {
    const district = row.districts as { name: string | null } | { name: string | null }[] | null;
    const districtName = Array.isArray(district) ? district[0]?.name : district?.name;
    return { id: String(row.id), name: String(row.name ?? ''), district_name: districtName ?? null };
  });
}

export interface FacilityProjectsView {
  projects: CapitalProjectListItem[];
  /** False when the school has no district, so no project can be created for it. */
  district_assigned: boolean;
  can_create: boolean;
}

/** Projects of one school, for the Projects tab on the facility page. */
export async function loadFacilityProjects(facilityId: string): Promise<FacilityProjectsView> {
  if (!isUuid(facilityId)) throw new Error('School not found');

  const user = await requireGrantUser();
  const admin = getServiceRoleClient();

  const { data: facility, error: facilityError } = await admin
    .from('facilities')
    .select('id, name, district_id')
    .eq('id', facilityId)
    .maybeSingle();
  if (facilityError) throw new Error(facilityError.message);
  if (!facility) throw new Error('School not found');
  if (!facility.district_id) return { projects: [], district_assigned: false, can_create: false };

  const access = await getDistrictAccess(user.id, facility.district_id);
  if (!access.can_read) throw new Error('You do not have access to this district');

  const { data, error } = await admin
    .from('capital_projects')
    .select('*')
    .eq('facility_id', facilityId)
    .eq('district_id', facility.district_id)
    .order('updated_at', { ascending: false });
  if (error) throw new Error(error.message);

  return {
    projects: ((data ?? []) as CapitalProject[]).map((project) => ({
      ...project,
      facility_name: facility.name ?? null,
    })),
    district_assigned: true,
    can_create: access.can_write,
  };
}
