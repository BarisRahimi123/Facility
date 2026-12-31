'use server';

import { revalidatePath } from 'next/cache';
import {
  assertDistrictManage,
  assertDistrictRead,
  assertDistrictWrite,
  getDistrictAccess,
  requireGrantUser,
} from '@/lib/grants/access';
import {
  addCapitalProjectLinkSchema,
  createCapitalProjectSchema,
  firstIssue,
  grantTemplateKeySchema,
  updateCapitalProjectLinkSchema,
  updateCapitalProjectSchema,
  updateDistrictFundingProfileSchema,
  updateGrantPacketSchema,
  type ActionResult,
  type AddCapitalProjectLinkInput,
  type CapitalProjectDetail,
  type CapitalProjectListItem,
  type CreateCapitalProjectInput,
  type DistrictFundingProfileView,
  type UpdateCapitalProjectInput,
  type UpdateCapitalProjectLinkInput,
  type UpdateDistrictFundingProfileInput,
  type UpdateGrantPacketInput,
} from '@/lib/grants/schemas';
import {
  assertPacketCanBeReady,
  evaluatePacket,
  loadPacketSource,
  syncPacketReadiness,
} from '@/lib/grants/packetStore';
import { buildFactsSnapshot, type SnapshotClient } from '@/lib/grants/snapshot';
import { listAccessibleDistrictIds } from '@/lib/planAccess';
import { getServiceRoleClient } from '@/lib/supabase/server';
import {
  GrantPacketStatuses,
  ProjectLinkTypes,
  type CapitalProject,
  type CapitalProjectLink,
  type GrantPacket,
  type GrantTemplateKey,
  type JsonObject,
  type ProjectLinkType,
} from '@/types/grants';

// Capital project actions. The legacy createFacility helper stays in projects.ts.
//
// Pattern (same as planVault.ts): identify the caller with the cookie client,
// check district access explicitly, then read and write with the service role.
// The grant tables also carry RLS for any direct client access.

type AdminClient = ReturnType<typeof getServiceRoleClient>;
type GrantUser = Awaited<ReturnType<typeof requireGrantUser>>;

const FOREIGN_KEY_VIOLATION = '23503';
const UNIQUE_VIOLATION = '23505';
const DISTRICT_FUNDING_COLUMNS =
  'id, name, cds_district_code, assessed_value, assessed_value_verified_at, assessed_value_source, gross_bonding_capacity, lcff_upp_pct, total_enrollment, uses_pla_default';

async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Something went wrong' };
  }
}

function revalidateProject(projectId?: string) {
  revalidatePath('/projects');
  if (projectId) revalidatePath(`/projects/${projectId}`);
}

async function audit(
  admin: AdminClient,
  user: GrantUser,
  districtId: string,
  action: string,
  resourceType: string,
  resourceId: string,
  metadata: JsonObject = {}
) {
  const { error } = await admin.from('audit_logs').insert({
    district_id: districtId,
    actor_id: user.id,
    actor_email: user.email,
    action,
    resource_type: resourceType,
    resource_id: resourceId,
    metadata,
  });
  if (error) console.error('Capital project audit log failed:', error.message);
}

async function loadProject(admin: AdminClient, projectId: string): Promise<CapitalProject> {
  const { data, error } = await admin.from('capital_projects').select('*').eq('id', projectId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Capital project not found');
  return data as CapitalProject;
}

async function loadLink(admin: AdminClient, linkId: string): Promise<CapitalProjectLink> {
  const { data, error } = await admin.from('capital_project_links').select('*').eq('id', linkId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Project link not found');
  return data as CapitalProjectLink;
}

async function loadPacket(admin: AdminClient, packetId: string): Promise<GrantPacket> {
  const { data, error } = await admin.from('grant_packets').select('*').eq('id', packetId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Grant packet not found');
  return data as GrantPacket;
}

async function buildingIsInFacility(admin: AdminClient, buildingId: string | null, facilityId: string) {
  if (!buildingId) return false;
  const { data } = await admin
    .from('buildings')
    .select('id')
    .eq('id', buildingId)
    .eq('facility_id', facilityId)
    .maybeSingle();
  return Boolean(data);
}

const BUILDING_CHILD_TABLES: Partial<Record<ProjectLinkType, string>> = {
  [ProjectLinkTypes.BUILDING_SYSTEM]: 'building_systems',
  [ProjectLinkTypes.BUILDING_PHOTO]: 'building_photos',
  [ProjectLinkTypes.RENOVATION]: 'renovations',
};

const FACILITY_OR_BUILDING_TABLES: Partial<Record<ProjectLinkType, string>> = {
  [ProjectLinkTypes.DOCUMENT]: 'documents',
  [ProjectLinkTypes.MAINTENANCE_TASK]: 'maintenance_tasks',
};

/** A link may only point at a row that belongs to the project's own facility. */
async function assertLinkTargetInFacility(
  admin: AdminClient,
  linkType: ProjectLinkType,
  linkedId: string,
  facilityId: string
) {
  let isInFacility = false;

  if (linkType === ProjectLinkTypes.BUILDING) {
    isInFacility = await buildingIsInFacility(admin, linkedId, facilityId);
  } else if (linkType === ProjectLinkTypes.FACILITY_PHOTO) {
    const { data } = await admin
      .from('facility_photos')
      .select('id')
      .eq('id', linkedId)
      .eq('facility_id', facilityId)
      .maybeSingle();
    isInFacility = Boolean(data);
  } else if (BUILDING_CHILD_TABLES[linkType]) {
    const { data } = await admin
      .from(BUILDING_CHILD_TABLES[linkType] as string)
      .select('building_id')
      .eq('id', linkedId)
      .maybeSingle();
    isInFacility = await buildingIsInFacility(admin, data?.building_id ?? null, facilityId);
  } else if (FACILITY_OR_BUILDING_TABLES[linkType]) {
    const { data } = await admin
      .from(FACILITY_OR_BUILDING_TABLES[linkType] as string)
      .select('facility_id, building_id')
      .eq('id', linkedId)
      .maybeSingle();
    isInFacility =
      data?.facility_id === facilityId ||
      (await buildingIsInFacility(admin, data?.building_id ?? null, facilityId));
  }

  if (!isInFacility) throw new Error('That item does not belong to this project\'s school');
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------

export async function listCapitalProjects(filter: { facilityId?: string } = {}): Promise<
  ActionResult<CapitalProjectListItem[]>
> {
  return run(async () => {
    const user = await requireGrantUser();
    const districtIds = await listAccessibleDistrictIds(user.id);
    if (districtIds !== 'all' && districtIds.length === 0) return [];

    const admin = getServiceRoleClient();
    let query = admin
      .from('capital_projects')
      .select('*, facilities(name)')
      .order('updated_at', { ascending: false });
    if (districtIds !== 'all') query = query.in('district_id', districtIds);
    if (filter.facilityId) query = query.eq('facility_id', filter.facilityId);

    const { data, error } = await query;
    if (error) throw new Error(error.message);

    return (data ?? []).map((row) => {
      const { facilities, ...project } = row as CapitalProject & {
        facilities: { name: string | null } | { name: string | null }[] | null;
      };
      const facility = Array.isArray(facilities) ? facilities[0] : facilities;
      return { ...project, facility_name: facility?.name ?? null };
    });
  });
}

export async function getCapitalProject(projectId: string): Promise<ActionResult<CapitalProjectDetail>> {
  return run(async () => {
    const user = await requireGrantUser();
    const admin = getServiceRoleClient();
    const project = await loadProject(admin, projectId);
    const access = await assertDistrictRead(user.id, project.district_id);

    const [facilityResult, linksResult, packetsResult] = await Promise.all([
      admin.from('facilities').select('id, name').eq('id', project.facility_id).maybeSingle(),
      admin
        .from('capital_project_links')
        .select('*')
        .eq('project_id', project.id)
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true }),
      admin.from('grant_packets').select('*').eq('project_id', project.id).order('created_at', { ascending: true }),
    ]);
    if (linksResult.error) throw new Error(linksResult.error.message);
    if (packetsResult.error) throw new Error(packetsResult.error.message);

    return {
      project,
      facility: { id: project.facility_id, name: facilityResult.data?.name ?? '' },
      links: (linksResult.data ?? []) as CapitalProjectLink[],
      packets: (packetsResult.data ?? []) as GrantPacket[],
      can_write: access.can_write,
    };
  });
}

export async function createCapitalProject(
  input: CreateCapitalProjectInput
): Promise<ActionResult<CapitalProject>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = createCapitalProjectSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const { data: facility, error: facilityError } = await admin
      .from('facilities')
      .select('id, district_id')
      .eq('id', parsed.data.facility_id)
      .maybeSingle();
    if (facilityError) throw new Error(facilityError.message);
    if (!facility?.district_id) throw new Error('This school is not assigned to a district yet');
    await assertDistrictWrite(user.id, facility.district_id);

    const { data, error } = await admin
      .from('capital_projects')
      .insert({ ...parsed.data, district_id: facility.district_id, created_by: user.id })
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not create the project');

    const project = data as CapitalProject;
    await audit(admin, user, project.district_id, 'capital_project.create', 'capital_project', project.id, {
      facility_id: project.facility_id,
    });
    revalidateProject(project.id);
    return project;
  });
}

export async function updateCapitalProject(
  projectId: string,
  input: UpdateCapitalProjectInput
): Promise<ActionResult<CapitalProject>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = updateCapitalProjectSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const project = await loadProject(admin, projectId);
    await assertDistrictWrite(user.id, project.district_id);

    const { data, error } = await admin
      .from('capital_projects')
      .update(parsed.data)
      .eq('id', project.id)
      .eq('district_id', project.district_id)
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not update the project');

    await audit(admin, user, project.district_id, 'capital_project.update', 'capital_project', project.id, {
      fields: Object.keys(parsed.data),
    });
    revalidateProject(project.id);
    return data as CapitalProject;
  });
}

export async function deleteCapitalProject(projectId: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await requireGrantUser();
    const admin = getServiceRoleClient();
    const project = await loadProject(admin, projectId);
    await assertDistrictWrite(user.id, project.district_id);

    const { error } = await admin
      .from('capital_projects')
      .delete()
      .eq('id', project.id)
      .eq('district_id', project.district_id);
    if (error?.code === FOREIGN_KEY_VIOLATION) {
      throw new Error(
        'This project has public feedback or questions on record, which must be kept. Archive the project instead.'
      );
    }
    if (error) throw new Error(error.message);

    await audit(admin, user, project.district_id, 'capital_project.delete', 'capital_project', project.id, {
      name: project.name,
    });
    revalidateProject();
    return { id: project.id };
  });
}

// ---------------------------------------------------------------------------
// Links: scope items and exhibits
// ---------------------------------------------------------------------------

export async function addCapitalProjectLink(
  projectId: string,
  input: AddCapitalProjectLinkInput
): Promise<ActionResult<CapitalProjectLink>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = addCapitalProjectLinkSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const project = await loadProject(admin, projectId);
    await assertDistrictWrite(user.id, project.district_id);
    await assertLinkTargetInFacility(admin, parsed.data.link_type, parsed.data.linked_id, project.facility_id);

    const { data, error } = await admin
      .from('capital_project_links')
      .insert({
        ...parsed.data,
        district_id: project.district_id,
        project_id: project.id,
        created_by: user.id,
      })
      .select('*')
      .single();
    if (error?.code === UNIQUE_VIOLATION) throw new Error('That item is already attached in this role');
    if (error || !data) throw new Error(error?.message || 'Could not attach the item');

    const link = data as CapitalProjectLink;
    await audit(admin, user, project.district_id, 'capital_project.link_add', 'capital_project_link', link.id, {
      project_id: project.id,
      link_type: link.link_type,
      exhibit_role: link.exhibit_role,
    });
    revalidateProject(project.id);
    return link;
  });
}

export async function updateCapitalProjectLink(
  linkId: string,
  input: UpdateCapitalProjectLinkInput
): Promise<ActionResult<CapitalProjectLink>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = updateCapitalProjectLinkSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const link = await loadLink(admin, linkId);
    await assertDistrictWrite(user.id, link.district_id);

    const { public_safe_attested: attested, ...fields } = parsed.data;
    const attestation =
      attested === undefined || attested === link.public_safe_attested
        ? {}
        : attested
          ? {
              public_safe_attested: true,
              public_safe_attested_by: user.id,
              public_safe_attested_at: new Date().toISOString(),
            }
          : { public_safe_attested: false, public_safe_attested_by: null, public_safe_attested_at: null };

    const { data, error } = await admin
      .from('capital_project_links')
      .update({ ...fields, ...attestation })
      .eq('id', link.id)
      .eq('district_id', link.district_id)
      .select('*')
      .single();
    if (error?.code === UNIQUE_VIOLATION) throw new Error('That item is already attached in this role');
    if (error || !data) throw new Error(error?.message || 'Could not update the item');

    if ('public_safe_attested' in attestation) {
      await audit(
        admin,
        user,
        link.district_id,
        attestation.public_safe_attested ? 'capital_project.link_attest' : 'capital_project.link_unattest',
        'capital_project_link',
        link.id,
        { project_id: link.project_id }
      );
    }
    revalidateProject(link.project_id);
    return data as CapitalProjectLink;
  });
}

export async function removeCapitalProjectLink(linkId: string): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await requireGrantUser();
    const admin = getServiceRoleClient();
    const link = await loadLink(admin, linkId);
    await assertDistrictWrite(user.id, link.district_id);

    const { error } = await admin
      .from('capital_project_links')
      .delete()
      .eq('id', link.id)
      .eq('district_id', link.district_id);
    if (error) throw new Error(error.message);

    await audit(admin, user, link.district_id, 'capital_project.link_remove', 'capital_project_link', link.id, {
      project_id: link.project_id,
    });
    revalidateProject(link.project_id);
    return { id: link.id };
  });
}

// ---------------------------------------------------------------------------
// Grant packets
// ---------------------------------------------------------------------------

/** Creates the packet for a template, or returns the existing one, with a fresh facts snapshot. */
export async function createGrantPacket(
  projectId: string,
  templateKey: GrantTemplateKey
): Promise<ActionResult<GrantPacket>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsedTemplate = grantTemplateKeySchema.safeParse(templateKey);
    if (!parsedTemplate.success) throw new Error('Unknown packet template');

    const admin = getServiceRoleClient();
    const project = await loadProject(admin, projectId);
    await assertDistrictWrite(user.id, project.district_id);

    const snapshot = await buildFactsSnapshot(admin, project.id);
    const facts = { facts_snapshot: snapshot, facts_snapshot_at: snapshot.captured_at };

    const { data: existing, error: existingError } = await admin
      .from('grant_packets')
      .select('id')
      .eq('district_id', project.district_id)
      .eq('project_id', project.id)
      .eq('template_key', parsedTemplate.data)
      .maybeSingle();
    if (existingError) throw new Error(existingError.message);

    const { data, error } = existing
      ? await admin.from('grant_packets').update(facts).eq('id', existing.id).select('*').single()
      : await admin
          .from('grant_packets')
          .insert({
            ...facts,
            district_id: project.district_id,
            project_id: project.id,
            template_key: parsedTemplate.data,
            created_by: user.id,
          })
          .select('*')
          .single();
    if (error || !data) throw new Error(error?.message || 'Could not create the packet');

    const packet = await syncPacketReadiness(admin, data as GrantPacket);
    await audit(admin, user, project.district_id, 'grant_packet.create', 'grant_packet', packet.id, {
      project_id: project.id,
      template_key: packet.template_key,
    });
    revalidateProject(project.id);
    return packet;
  });
}

/** Re-reads live facility data into the packet. Answers are left untouched. */
export async function refreshGrantPacketSnapshot(packetId: string): Promise<ActionResult<GrantPacket>> {
  return run(async () => {
    const user = await requireGrantUser();
    const admin = getServiceRoleClient();
    const packet = await loadPacket(admin, packetId);
    await assertDistrictWrite(user.id, packet.district_id);

    const snapshot = await buildFactsSnapshot(admin, packet.project_id);
    const { data, error } = await admin
      .from('grant_packets')
      .update({ facts_snapshot: snapshot, facts_snapshot_at: snapshot.captured_at })
      .eq('id', packet.id)
      .eq('district_id', packet.district_id)
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not refresh the packet');

    await audit(admin, user, packet.district_id, 'grant_packet.snapshot', 'grant_packet', packet.id, {
      project_id: packet.project_id,
    });
    revalidateProject(packet.project_id);
    return syncPacketReadiness(admin, data as GrantPacket);
  });
}

/** Changes answers or status. The readiness score is recomputed here and never taken from the caller. */
export async function updateGrantPacket(
  packetId: string,
  input: UpdateGrantPacketInput
): Promise<ActionResult<GrantPacket>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = updateGrantPacketSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const packet = await loadPacket(admin, packetId);
    await assertDistrictWrite(user.id, packet.district_id);

    const source = await loadPacketSource(admin as unknown as SnapshotClient, packet.project_id);
    if (parsed.data.status === GrantPacketStatuses.READY) {
      assertPacketCanBeReady(evaluatePacket(packet.template_key, parsed.data.answers ?? packet.answers, source));
    }

    const { data, error } = await admin
      .from('grant_packets')
      .update(parsed.data)
      .eq('id', packet.id)
      .eq('district_id', packet.district_id)
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not save the packet');

    revalidateProject(packet.project_id);
    return syncPacketReadiness(admin, data as GrantPacket, source);
  });
}

// ---------------------------------------------------------------------------
// District funding profile (EC 17070.59 inputs)
// ---------------------------------------------------------------------------

export async function getDistrictFundingProfile(
  districtId: string
): Promise<ActionResult<DistrictFundingProfileView>> {
  return run(async () => {
    const user = await requireGrantUser();
    const access = await assertDistrictRead(user.id, districtId);
    const admin = getServiceRoleClient();

    const { data, error } = await admin
      .from('districts')
      .select(DISTRICT_FUNDING_COLUMNS)
      .eq('id', districtId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new Error('District not found');

    return { ...(data as Omit<DistrictFundingProfileView, 'can_manage'>), can_manage: access.can_manage_district };
  });
}

export async function updateDistrictFundingProfile(
  districtId: string,
  input: UpdateDistrictFundingProfileInput
): Promise<ActionResult<DistrictFundingProfileView>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = updateDistrictFundingProfileSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    await assertDistrictManage(user.id, districtId);
    const admin = getServiceRoleClient();

    const { data, error } = await admin
      .from('districts')
      .update(parsed.data)
      .eq('id', districtId)
      .select(DISTRICT_FUNDING_COLUMNS)
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not save district funding data');

    await audit(admin, user, districtId, 'district.funding_profile_update', 'district', districtId, {
      fields: Object.keys(parsed.data),
    });
    revalidateProject();
    const access = await getDistrictAccess(user.id, districtId);
    return { ...(data as Omit<DistrictFundingProfileView, 'can_manage'>), can_manage: access.can_manage_district };
  });
}
