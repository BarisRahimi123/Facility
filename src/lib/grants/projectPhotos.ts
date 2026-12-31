// Photo exhibits of a capital project, with the live photo row each one points at.
//
// Used by the staff Public Page section (every photo, with its attestation)
// and by the public page (attested photos only). A photo is returned with a
// URL only when its source row still exists and belongs to the project's own
// school. Nothing is substituted for a missing row.

import type { getServiceRoleClient } from '@/lib/supabase/server';
import { ProjectLinkTypes, type ProjectLinkType } from '@/types/grants';

type AdminClient = ReturnType<typeof getServiceRoleClient>;

export interface ProjectPhoto {
  link_id: string;
  link_type: ProjectLinkType;
  /** Staff-entered caption. */
  title: string | null;
  alt_text: string | null;
  public_safe_attested: boolean;
  public_safe_attested_at: string | null;
  /** Null when the photo row is gone or is not part of this school. */
  image_url: string | null;
}

interface PhotoLinkRow {
  id: string;
  link_type: ProjectLinkType;
  linked_id: string;
  title: string | null;
  alt_text: string | null;
  public_safe_attested: boolean;
  public_safe_attested_at: string | null;
}

export const PHOTO_LINK_TYPES: ProjectLinkType[] = [
  ProjectLinkTypes.FACILITY_PHOTO,
  ProjectLinkTypes.BUILDING_PHOTO,
];

export function isPhotoLinkType(linkType: string): boolean {
  return (PHOTO_LINK_TYPES as string[]).includes(linkType);
}

function nonEmpty(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

export interface LoadProjectPhotosOptions {
  /** Only photos a staff member attested as safe for the public page. */
  attestedOnly?: boolean;
}

export async function loadProjectPhotos(
  admin: AdminClient,
  project: { id: string; district_id: string; facility_id: string },
  options: LoadProjectPhotosOptions = {}
): Promise<ProjectPhoto[]> {
  let query = admin
    .from('capital_project_links')
    .select('id, link_type, linked_id, title, alt_text, public_safe_attested, public_safe_attested_at')
    .eq('project_id', project.id)
    .eq('district_id', project.district_id)
    .in('link_type', PHOTO_LINK_TYPES)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true });
  if (options.attestedOnly) query = query.eq('public_safe_attested', true);

  const { data, error } = await query;
  if (error) throw new Error(error.message);
  const links = (data ?? []) as PhotoLinkRow[];
  if (links.length === 0) return [];

  const facilityPhotoIds = links
    .filter((link) => link.link_type === ProjectLinkTypes.FACILITY_PHOTO)
    .map((link) => link.linked_id);
  const buildingPhotoIds = links
    .filter((link) => link.link_type === ProjectLinkTypes.BUILDING_PHOTO)
    .map((link) => link.linked_id);

  const urls = new Map<string, string>();

  if (facilityPhotoIds.length > 0) {
    const { data: rows, error: photoError } = await admin
      .from('facility_photos')
      .select('id, url')
      .eq('facility_id', project.facility_id)
      .in('id', facilityPhotoIds);
    if (photoError) console.error('Project photos: facility_photos could not be read:', photoError.message);
    for (const row of rows ?? []) {
      const url = nonEmpty(row.url);
      if (url) urls.set(`${ProjectLinkTypes.FACILITY_PHOTO}:${row.id}`, url);
    }
  }

  if (buildingPhotoIds.length > 0) {
    const [{ data: rows, error: photoError }, { data: buildings, error: buildingError }] = await Promise.all([
      admin.from('building_photos').select('id, url, building_id').in('id', buildingPhotoIds),
      admin.from('buildings').select('id').eq('facility_id', project.facility_id),
    ]);
    if (photoError) console.error('Project photos: building_photos could not be read:', photoError.message);
    if (buildingError) console.error('Project photos: buildings could not be read:', buildingError.message);
    const schoolBuildingIds = new Set((buildings ?? []).map((building) => String(building.id)));
    for (const row of rows ?? []) {
      const url = nonEmpty(row.url);
      if (url && schoolBuildingIds.has(String(row.building_id))) {
        urls.set(`${ProjectLinkTypes.BUILDING_PHOTO}:${row.id}`, url);
      }
    }
  }

  return links.map((link) => ({
    link_id: link.id,
    link_type: link.link_type,
    title: nonEmpty(link.title),
    alt_text: nonEmpty(link.alt_text),
    public_safe_attested: link.public_safe_attested,
    public_safe_attested_at: link.public_safe_attested_at,
    image_url: urls.get(`${link.link_type}:${link.linked_id}`) ?? null,
  }));
}
