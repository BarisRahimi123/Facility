// Facts snapshot for a grant packet.
//
// Reads live rows only, through the Supabase client the caller passes in.
// Nothing here imports mock data or accepts in-memory renovation records.
// Everything is reached through the project's own facility, so a link row that
// points at another district's building is ignored rather than followed.

import type { SupabaseClient } from '@supabase/supabase-js';
import {
  ExhibitRoles,
  ProjectLinkTypes,
  type CapitalProjectStatus,
  type CapitalProjectType,
  type ClassroomLoadingBreakdown,
  type ConstructionType,
  type DsaCloseoutStatus,
  type FitRating,
  type FundingPath,
} from '@/types/grants';
import {
  computeBuildingModEligibility,
  computeMasterPlanBanner,
  computeProp2MatchShare,
  pacificDate,
  type BuildingModEligibilityResult,
  type MasterPlanBannerResult,
  type Prop2MatchResult,
} from './eligibility';

export const FACTS_SNAPSHOT_VERSION = 1;

/** Tables the snapshot is allowed to read. */
export const SNAPSHOT_SOURCE_TABLES = [
  'capital_projects',
  'districts',
  'facilities',
  'buildings',
  'building_systems',
  'capital_project_links',
] as const;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type SnapshotClient = Pick<SupabaseClient<any, any, any>, 'from'>;

export interface SnapshotRow {
  [column: string]: unknown;
}

export interface SnapshotSourceRows {
  project: SnapshotRow;
  district: SnapshotRow;
  facility: SnapshotRow;
  buildings: SnapshotRow[];
  systems: SnapshotRow[];
  links: SnapshotRow[];
}

export interface SnapshotProjectFacts {
  id: string;
  name: string;
  project_type: CapitalProjectType;
  status: CapitalProjectStatus;
  funding_path: FundingPath;
  need_statement: string | null;
  scope_summary: string | null;
  estimated_total_cost: number | null;
  local_match_amount: number | null;
  local_match_source: string | null;
  financial_hardship: boolean;
  /** Project value, else the district default. */
  uses_pla: boolean;
  uses_pla_source: 'project' | 'district_default';
  target_application_date: string | null;
}

export interface SnapshotDistrictFacts {
  id: string;
  name: string;
  cds_district_code: string | null;
  county: string | null;
  assessed_value: number | null;
  assessed_value_verified_at: string | null;
  assessed_value_source: string | null;
  gross_bonding_capacity: number | null;
  lcff_upp_pct: number | null;
  total_enrollment: number | null;
  uses_pla_default: boolean;
}

export interface SnapshotFacilityFacts {
  id: string;
  name: string;
  address: string | null;
  facility_type: string | null;
  cds_school_code: string | null;
  grade_span: string | null;
  enrollment: number | null;
  /** `facilities.square_footage`, else `facilities.total_square_footage`. */
  square_footage: number | null;
  year_built: string | null;
  pupil_capacity: number | null;
  enrollment_5yr_projection: number | null;
  has_cafeteria_mpr: boolean | null;
  has_library: boolean | null;
  has_gymnasium: boolean | null;
  on_military_installation: boolean;
  fit_score: number | null;
  fit_inspection_date: string | null;
  fit_rating: FitRating | null;
  lcap_priority1_narrative: string | null;
  deferred_maintenance_certified_at: string | null;
}

export interface SnapshotSystemFacts {
  id: string;
  building_id: string;
  system_type: string | null;
  name: string | null;
  condition: string | null;
  status: string | null;
  installation_date: string | null;
  last_maintenance_date: string | null;
}

export interface SnapshotBuildingFacts {
  id: string;
  name: string;
  building_number: string | null;
  building_code: string | null;
  building_type: string | null;
  /** Linked to the project with exhibit role `scope`. */
  in_scope: boolean;
  construction_type: ConstructionType | null;
  is_instructional: boolean | null;
  year_built: number | null;
  construction_date: string | null;
  last_modernization_date: string | null;
  last_modernization_opsc_app: string | null;
  /** `buildings.gross_sq_ft`, else `buildings.square_footage`. */
  square_footage: number | null;
  dsa_application_numbers: string[];
  dsa_closeout_status: DsaCloseoutStatus | null;
  dsa_certification_date: string | null;
  loaded_classroom_count: number | null;
  classroom_loading_breakdown: ClassroomLoadingBreakdown | null;
  eligibility: BuildingModEligibilityResult;
  systems: SnapshotSystemFacts[];
}

export type SnapshotGapScope = 'district' | 'facility' | 'building';

/** A missing source value. The UI turns each one into a link to the real editor. */
export interface SnapshotGap {
  scope: SnapshotGapScope;
  /** Id of the district, facility, or building row to edit. */
  record_id: string;
  record_name: string;
  field: string;
  label: string;
}

export interface GrantFactsSnapshot {
  version: typeof FACTS_SNAPSHOT_VERSION;
  captured_at: string;
  /** California calendar date the eligibility hints were computed for. */
  as_of_date: string;
  project: SnapshotProjectFacts;
  district: SnapshotDistrictFacts;
  facility: SnapshotFacilityFacts;
  buildings: SnapshotBuildingFacts[];
  prop2_match: Prop2MatchResult;
  master_plan: MasterPlanBannerResult;
  gaps: SnapshotGap[];
}

function text(value: unknown): string | null {
  if (typeof value === 'string') return value.trim() === '' ? null : value;
  if (typeof value === 'number') return String(value);
  return null;
}

// PostgREST can return NUMERIC columns as strings.
function numeric(value: unknown): number | null {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function flag(value: unknown): boolean | null {
  return typeof value === 'boolean' ? value : null;
}

function textList(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function jsonObject<T>(value: unknown): T | null {
  return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as T) : null;
}

function systemFacts(row: SnapshotRow): SnapshotSystemFacts {
  return {
    id: String(row.id),
    building_id: String(row.building_id),
    system_type: text(row.system_type),
    name: text(row.name),
    condition: text(row.condition),
    status: text(row.status),
    installation_date: text(row.installation_date),
    last_maintenance_date: text(row.last_maintenance_date),
  };
}

function collectGaps(
  district: SnapshotDistrictFacts,
  facility: SnapshotFacilityFacts,
  buildings: SnapshotBuildingFacts[]
): SnapshotGap[] {
  const gaps: SnapshotGap[] = [];

  const districtChecks: [keyof SnapshotDistrictFacts, string][] = [
    ['gross_bonding_capacity', 'Gross bonding capacity'],
    ['total_enrollment', 'District total enrollment'],
    ['lcff_upp_pct', 'LCFF unduplicated pupil percentage'],
  ];
  for (const [field, label] of districtChecks) {
    if (district[field] === null) {
      gaps.push({ scope: 'district', record_id: district.id, record_name: district.name, field, label });
    }
  }

  const facilityChecks: [keyof SnapshotFacilityFacts, string][] = [
    ['enrollment', 'Current enrollment'],
    ['pupil_capacity', 'Pupil capacity'],
    ['has_cafeteria_mpr', 'Cafeteria or multipurpose room'],
    ['has_library', 'Library'],
    ['has_gymnasium', 'Gymnasium'],
  ];
  for (const [field, label] of facilityChecks) {
    if (facility[field] === null) {
      gaps.push({ scope: 'facility', record_id: facility.id, record_name: facility.name, field, label });
    }
  }

  for (const building of buildings) {
    if (building.eligibility.missing_fields.includes('construction_type')) {
      gaps.push({
        scope: 'building',
        record_id: building.id,
        record_name: building.name,
        field: 'construction_type',
        label: 'Construction type (permanent, portable, or modular)',
      });
    }
    if (building.eligibility.missing_fields.includes('year_built')) {
      gaps.push({
        scope: 'building',
        record_id: building.id,
        record_name: building.name,
        field: 'year_built',
        label: 'Year built or construction date',
      });
    }
  }

  return gaps;
}

/** Builds the snapshot from rows already read from the database. No I/O. */
export function assembleFactsSnapshot(rows: SnapshotSourceRows, asOf: Date = new Date()): GrantFactsSnapshot {
  const { project: projectRow, district: districtRow, facility: facilityRow } = rows;

  if (String(facilityRow.id) !== String(projectRow.facility_id)) {
    throw new Error('Snapshot facility does not match the project facility');
  }
  if (!facilityRow.district_id || String(facilityRow.district_id) !== String(projectRow.district_id)) {
    throw new Error('Snapshot facility does not belong to the project district');
  }
  if (String(districtRow.id) !== String(projectRow.district_id)) {
    throw new Error('Snapshot district does not match the project district');
  }

  const district: SnapshotDistrictFacts = {
    id: String(districtRow.id),
    name: text(districtRow.name) ?? '',
    cds_district_code: text(districtRow.cds_district_code),
    county: text(districtRow.county),
    assessed_value: numeric(districtRow.assessed_value),
    assessed_value_verified_at: text(districtRow.assessed_value_verified_at),
    assessed_value_source: text(districtRow.assessed_value_source),
    gross_bonding_capacity: numeric(districtRow.gross_bonding_capacity),
    lcff_upp_pct: numeric(districtRow.lcff_upp_pct),
    total_enrollment: numeric(districtRow.total_enrollment),
    uses_pla_default: flag(districtRow.uses_pla_default) ?? false,
  };

  const facility: SnapshotFacilityFacts = {
    id: String(facilityRow.id),
    name: text(facilityRow.name) ?? '',
    address: text(facilityRow.address),
    facility_type: text(facilityRow.facility_type),
    cds_school_code: text(facilityRow.cds_school_code),
    grade_span: text(facilityRow.grade_span),
    enrollment: numeric(facilityRow.enrollment),
    square_footage: numeric(facilityRow.square_footage) ?? numeric(facilityRow.total_square_footage),
    year_built: text(facilityRow.year_built),
    pupil_capacity: numeric(facilityRow.pupil_capacity),
    enrollment_5yr_projection: numeric(facilityRow.enrollment_5yr_projection),
    has_cafeteria_mpr: flag(facilityRow.has_cafeteria_mpr),
    has_library: flag(facilityRow.has_library),
    has_gymnasium: flag(facilityRow.has_gymnasium),
    on_military_installation: flag(facilityRow.on_military_installation) ?? false,
    fit_score: numeric(facilityRow.fit_score),
    fit_inspection_date: text(facilityRow.fit_inspection_date),
    fit_rating: text(facilityRow.fit_rating) as FitRating | null,
    lcap_priority1_narrative: text(facilityRow.lcap_priority1_narrative),
    deferred_maintenance_certified_at: text(facilityRow.deferred_maintenance_certified_at),
  };

  // Only buildings of the project's own facility are ever included.
  const facilityBuildings = rows.buildings.filter((row) => String(row.facility_id) === facility.id);
  const facilityBuildingIds = new Set(facilityBuildings.map((row) => String(row.id)));

  const scopeBuildingIds = new Set(
    rows.links
      .filter(
        (link) =>
          String(link.project_id) === String(projectRow.id) &&
          link.link_type === ProjectLinkTypes.BUILDING &&
          link.exhibit_role === ExhibitRoles.SCOPE &&
          facilityBuildingIds.has(String(link.linked_id))
      )
      .map((link) => String(link.linked_id))
  );

  const systemsByBuilding = new Map<string, SnapshotSystemFacts[]>();
  for (const row of rows.systems) {
    const buildingId = String(row.building_id);
    if (!facilityBuildingIds.has(buildingId)) continue;
    systemsByBuilding.set(buildingId, [...(systemsByBuilding.get(buildingId) ?? []), systemFacts(row)]);
  }

  const buildings: SnapshotBuildingFacts[] = facilityBuildings.map((row) => {
    const id = String(row.id);
    const constructionType = text(row.construction_type) as ConstructionType | null;
    const yearBuilt = numeric(row.year_built);
    const constructionDate = text(row.construction_date);
    const lastModernizationDate = text(row.last_modernization_date);
    return {
      id,
      name: text(row.name) ?? '',
      building_number: text(row.building_number),
      building_code: text(row.building_code),
      building_type: text(row.building_type),
      in_scope: scopeBuildingIds.has(id),
      construction_type: constructionType,
      is_instructional: flag(row.is_instructional),
      year_built: yearBuilt,
      construction_date: constructionDate,
      last_modernization_date: lastModernizationDate,
      last_modernization_opsc_app: text(row.last_modernization_opsc_app),
      square_footage: numeric(row.gross_sq_ft) ?? numeric(row.square_footage),
      dsa_application_numbers: textList(row.dsa_application_numbers),
      dsa_closeout_status: text(row.dsa_closeout_status) as DsaCloseoutStatus | null,
      dsa_certification_date: text(row.dsa_certification_date),
      loaded_classroom_count: numeric(row.loaded_classroom_count),
      classroom_loading_breakdown: jsonObject<ClassroomLoadingBreakdown>(row.classroom_loading_breakdown),
      eligibility: computeBuildingModEligibility(
        {
          construction_type: constructionType,
          year_built: yearBuilt,
          construction_date: constructionDate,
          last_modernization_date: lastModernizationDate,
          on_military_installation: facility.on_military_installation,
        },
        asOf
      ),
      systems: systemsByBuilding.get(id) ?? [],
    };
  });

  const projectUsesPla = flag(projectRow.uses_pla);
  const project: SnapshotProjectFacts = {
    id: String(projectRow.id),
    name: text(projectRow.name) ?? '',
    project_type: projectRow.project_type as CapitalProjectType,
    status: projectRow.status as CapitalProjectStatus,
    funding_path: projectRow.funding_path as FundingPath,
    need_statement: text(projectRow.need_statement),
    scope_summary: text(projectRow.scope_summary),
    estimated_total_cost: numeric(projectRow.estimated_total_cost),
    local_match_amount: numeric(projectRow.local_match_amount),
    local_match_source: text(projectRow.local_match_source),
    financial_hardship: flag(projectRow.financial_hardship) ?? false,
    uses_pla: projectUsesPla ?? district.uses_pla_default,
    uses_pla_source: projectUsesPla === null ? 'district_default' : 'project',
    target_application_date: text(projectRow.target_application_date),
  };

  return {
    version: FACTS_SNAPSHOT_VERSION,
    captured_at: asOf.toISOString(),
    as_of_date: pacificDate(asOf),
    project,
    district,
    facility,
    buildings,
    prop2_match: computeProp2MatchShare({
      gross_bonding_capacity: district.gross_bonding_capacity,
      total_enrollment: district.total_enrollment,
      lcff_upp_pct: district.lcff_upp_pct,
      uses_pla: project.uses_pla,
      project_type: project.project_type,
    }),
    master_plan: computeMasterPlanBanner(project.target_application_date, asOf),
    gaps: collectGaps(district, facility, buildings),
  };
}

/** Reads the live rows a snapshot needs. Throws when a required row is missing. */
export async function loadSnapshotSourceRows(
  client: SnapshotClient,
  projectId: string
): Promise<SnapshotSourceRows> {
  const { data: project, error: projectError } = await client
    .from('capital_projects')
    .select('*')
    .eq('id', projectId)
    .maybeSingle();
  if (projectError) throw new Error(projectError.message);
  if (!project) throw new Error('Capital project not found');

  const { data: facility, error: facilityError } = await client
    .from('facilities')
    .select('*')
    .eq('id', project.facility_id)
    .eq('district_id', project.district_id)
    .maybeSingle();
  if (facilityError) throw new Error(facilityError.message);
  if (!facility) throw new Error('The project facility was not found in the project district');

  const { data: district, error: districtError } = await client
    .from('districts')
    .select('*')
    .eq('id', project.district_id)
    .maybeSingle();
  if (districtError) throw new Error(districtError.message);
  if (!district) throw new Error('The project district was not found');

  const { data: buildings, error: buildingsError } = await client
    .from('buildings')
    .select('*')
    .eq('facility_id', project.facility_id)
    .order('name', { ascending: true });
  if (buildingsError) throw new Error(buildingsError.message);

  const buildingIds = (buildings ?? []).map((building: SnapshotRow) => String(building.id));
  let systems: SnapshotRow[] = [];
  if (buildingIds.length > 0) {
    const { data, error } = await client
      .from('building_systems')
      .select('*')
      .in('building_id', buildingIds)
      .order('name', { ascending: true });
    if (error) throw new Error(error.message);
    systems = data ?? [];
  }

  const { data: links, error: linksError } = await client
    .from('capital_project_links')
    .select('*')
    .eq('project_id', projectId)
    .eq('district_id', project.district_id);
  if (linksError) throw new Error(linksError.message);

  return {
    project,
    district,
    facility,
    buildings: buildings ?? [],
    systems,
    links: links ?? [],
  };
}

/** Live facts for one capital project, with eligibility hints computed as of `asOf`. */
export async function buildFactsSnapshot(
  client: SnapshotClient,
  projectId: string,
  asOf: Date = new Date()
): Promise<GrantFactsSnapshot> {
  return assembleFactsSnapshot(await loadSnapshotSourceRows(client, projectId), asOf);
}
