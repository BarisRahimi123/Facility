'use server';

import { revalidatePath } from 'next/cache';
import { getDistrictAccess, requireGrantUser } from '@/lib/grants/access';
import { writeGrantAudit } from '@/lib/grants/audit';
import type { ActionResult } from '@/lib/grants/schemas';
import {
  buildingGrantDataSchema,
  facilityGrantDataSchema,
  grantDataIssue,
  type BuildingGrantDataInput,
  type FacilityGrantDataInput,
} from '@/lib/grants/statutorySchemas';
import { getServiceRoleClient } from '@/lib/supabase/server';
import type { BuildingStatutoryFields, FacilityStatutoryFields } from '@/types/grants';

// Saves the statutory inventory columns (EC 17070.54(d), EC 17073.15) from the
// facility and building edit modals.
//
// Pattern (same as capital-projects.ts): identify the caller with the cookie
// client, check district write access explicitly, then write with the service
// role. The legacy updateFacility / updateBuilding actions are left as they are.

const FACILITY_GRANT_COLUMNS =
  'id, cds_school_code, grade_span, enrollment, pupil_capacity, enrollment_5yr_projection, has_cafeteria_mpr, has_library, has_gymnasium, on_military_installation, fit_score, fit_inspection_date, fit_rating, lcap_priority1_narrative, deferred_maintenance_certified_at';
const BUILDING_GRANT_COLUMNS =
  'id, construction_type, is_instructional, last_modernization_date, last_modernization_opsc_app, dsa_closeout_status, dsa_certification_date, loaded_classroom_count, classroom_loading_breakdown';

export interface FacilityGrantData extends FacilityStatutoryFields {
  id: string;
  cds_school_code: string | null;
  grade_span: string | null;
  enrollment: number | null;
}

export interface BuildingGrantData extends BuildingStatutoryFields {
  id: string;
}

async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Something went wrong' };
  }
}

async function assertCanEditSchoolData(userId: string, districtId: string) {
  const access = await getDistrictAccess(userId, districtId);
  if (!access.can_write) {
    throw new Error('Only district admins and site managers can change grant and master-plan data');
  }
}

function revalidateSchool(facilityId: string, buildingId?: string) {
  revalidatePath(`/facility/${facilityId}`);
  if (buildingId) revalidatePath(`/facility/${facilityId}/buildings/${buildingId}`);
  // Every project workspace shows live school facts.
  revalidatePath('/projects', 'layout');
}

export async function updateFacilityGrantData(
  facilityId: string,
  input: FacilityGrantDataInput
): Promise<ActionResult<FacilityGrantData>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = facilityGrantDataSchema.safeParse(input);
    if (!parsed.success) throw new Error(grantDataIssue(parsed.error));

    const admin = getServiceRoleClient();
    const { data: facility, error: facilityError } = await admin
      .from('facilities')
      .select('id, district_id')
      .eq('id', facilityId)
      .maybeSingle();
    if (facilityError) throw new Error(facilityError.message);
    if (!facility) throw new Error('School not found');
    if (!facility.district_id) throw new Error('This school is not assigned to a district yet');
    await assertCanEditSchoolData(user.id, facility.district_id);

    const { data, error } = await admin
      .from('facilities')
      .update(parsed.data)
      .eq('id', facility.id)
      .eq('district_id', facility.district_id)
      .select(FACILITY_GRANT_COLUMNS)
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not save the school data');

    await writeGrantAudit(admin, {
      district_id: facility.district_id,
      actor_id: user.id,
      actor_email: user.email,
      action: 'facility.grant_data_update',
      resource_type: 'facility',
      resource_id: facility.id,
      metadata: { fields: Object.keys(parsed.data) },
    });
    revalidateSchool(facility.id);
    return data as unknown as FacilityGrantData;
  });
}

export async function updateBuildingGrantData(
  buildingId: string,
  input: BuildingGrantDataInput
): Promise<ActionResult<BuildingGrantData>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = buildingGrantDataSchema.safeParse(input);
    if (!parsed.success) throw new Error(grantDataIssue(parsed.error));

    const admin = getServiceRoleClient();
    const { data: building, error: buildingError } = await admin
      .from('buildings')
      .select('id, facility_id')
      .eq('id', buildingId)
      .maybeSingle();
    if (buildingError) throw new Error(buildingError.message);
    if (!building?.facility_id) throw new Error('Building not found');

    // The school decides the district, so a building cannot be moved across tenants by its own column.
    const { data: facility, error: facilityError } = await admin
      .from('facilities')
      .select('id, district_id')
      .eq('id', building.facility_id)
      .maybeSingle();
    if (facilityError) throw new Error(facilityError.message);
    if (!facility?.district_id) throw new Error('This school is not assigned to a district yet');
    await assertCanEditSchoolData(user.id, facility.district_id);

    const { data, error } = await admin
      .from('buildings')
      .update(parsed.data)
      .eq('id', building.id)
      .eq('facility_id', facility.id)
      .select(BUILDING_GRANT_COLUMNS)
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not save the building data');

    await writeGrantAudit(admin, {
      district_id: facility.district_id,
      actor_id: user.id,
      actor_email: user.email,
      action: 'building.grant_data_update',
      resource_type: 'building',
      resource_id: building.id,
      metadata: { fields: Object.keys(parsed.data), facility_id: facility.id },
    });
    revalidateSchool(facility.id, building.id);
    return data as unknown as BuildingGrantData;
  });
}
