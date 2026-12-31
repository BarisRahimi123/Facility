// Live rows a capital project can attach as scope or exhibits.
//
// Everything is read from the database through the client the caller passes
// in, scoped to the project's own facility and its buildings. A table that
// cannot be read is reported in `unavailable`; nothing is substituted for it.
// This file never imports mock data or the in-memory renovation store.

import { ProjectLinkTypes, type CapitalProjectLink, type ProjectLinkType } from '@/types/grants';
import type { SnapshotClient, SnapshotRow } from './snapshot';

export interface ExhibitSourceItem {
  id: string;
  link_type: ProjectLinkType;
  label: string;
  /** Secondary line: status, category, or dates. */
  detail: string | null;
  /** Where staff can open the source: a file URL or an in-app path. */
  href: string | null;
  /** Image URL for photo rows. */
  image_url: string | null;
  building_id: string | null;
}

export interface ExhibitSources {
  items: ExhibitSourceItem[];
  /** Link types whose source table could not be read in this environment. */
  unavailable: ProjectLinkType[];
}

export interface ExhibitSourceBuilding {
  id: string;
  name: string;
}

export interface ResolvedProjectLink {
  link: CapitalProjectLink;
  /** Null when the linked row no longer exists or its table is unavailable. */
  source: ExhibitSourceItem | null;
}

function text(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function joinDetail(parts: (string | null)[]): string | null {
  const present = parts.filter((part): part is string => Boolean(part));
  return present.length > 0 ? present.join(' · ') : null;
}

function humanize(value: unknown): string | null {
  const raw = text(value);
  return raw ? raw.replace(/_/g, ' ') : null;
}

export function facilityPhotoItem(row: SnapshotRow): ExhibitSourceItem {
  return {
    id: String(row.id),
    link_type: ProjectLinkTypes.FACILITY_PHOTO,
    label: text(row.description) ?? text(row.file_name) ?? 'Site photo',
    detail: text(row.description) ? text(row.file_name) : null,
    href: text(row.url),
    image_url: text(row.url),
    building_id: null,
  };
}

export function buildingPhotoItem(row: SnapshotRow, buildingName: string | null): ExhibitSourceItem {
  return {
    id: String(row.id),
    link_type: ProjectLinkTypes.BUILDING_PHOTO,
    label: text(row.description) ?? text(row.file_name) ?? 'Building photo',
    detail: joinDetail([buildingName, text(row.description) ? text(row.file_name) : null]),
    href: text(row.url),
    image_url: text(row.url),
    building_id: text(row.building_id),
  };
}

export function documentItem(row: SnapshotRow, buildingName: string | null): ExhibitSourceItem {
  return {
    id: String(row.id),
    link_type: ProjectLinkTypes.DOCUMENT,
    label: text(row.name) ?? text(row.file_name) ?? 'Document',
    detail: joinDetail([text(row.category), buildingName]),
    href: text(row.file_url),
    image_url: null,
    building_id: text(row.building_id),
  };
}

export function maintenanceTaskItem(row: SnapshotRow, buildingName: string | null): ExhibitSourceItem {
  return {
    id: String(row.id),
    link_type: ProjectLinkTypes.MAINTENANCE_TASK,
    label: text(row.title) ?? 'Work order',
    detail: joinDetail([humanize(row.status), humanize(row.priority), buildingName]),
    href: '/maintenance',
    image_url: null,
    building_id: text(row.building_id),
  };
}

export function renovationItem(
  row: SnapshotRow,
  facilityId: string,
  buildingName: string | null
): ExhibitSourceItem {
  const buildingId = text(row.building_id);
  return {
    id: String(row.id),
    link_type: ProjectLinkTypes.RENOVATION,
    label: text(row.scope_of_work) ?? 'Renovation record',
    detail: joinDetail([humanize(row.status), text(row.completion_date) ?? text(row.start_date), buildingName]),
    href: buildingId ? `/facility/${facilityId}/buildings/${buildingId}` : null,
    image_url: null,
    building_id: buildingId,
  };
}

export function buildingSystemItem(
  row: SnapshotRow,
  facilityId: string,
  buildingName: string | null
): ExhibitSourceItem {
  const buildingId = text(row.building_id);
  return {
    id: String(row.id),
    link_type: ProjectLinkTypes.BUILDING_SYSTEM,
    label: text(row.name) ?? text(row.system_type) ?? 'Building system',
    detail: joinDetail([text(row.system_type), text(row.condition), buildingName]),
    href: buildingId ? `/facility/${facilityId}/buildings/${buildingId}` : null,
    image_url: null,
    building_id: buildingId,
  };
}

export function buildingItem(row: SnapshotRow, facilityId: string): ExhibitSourceItem {
  const id = String(row.id);
  return {
    id,
    link_type: ProjectLinkTypes.BUILDING,
    label: text(row.name) ?? 'Building',
    detail: text(row.building_number),
    href: `/facility/${facilityId}/buildings/${id}`,
    image_url: null,
    building_id: id,
  };
}

const EXHIBIT_SOURCE_ORDER: ProjectLinkType[] = [
  ProjectLinkTypes.FACILITY_PHOTO,
  ProjectLinkTypes.BUILDING_PHOTO,
  ProjectLinkTypes.DOCUMENT,
  ProjectLinkTypes.MAINTENANCE_TASK,
  ProjectLinkTypes.RENOVATION,
];

/**
 * Reads the photos, documents, work orders, and renovation records of one
 * facility. Buildings and building systems come from the snapshot rows the
 * caller already holds, so they are not read again here.
 */
export async function loadExhibitSources(
  client: SnapshotClient,
  facilityId: string,
  buildings: ExhibitSourceBuilding[]
): Promise<ExhibitSources> {
  const buildingIds = buildings.map((building) => building.id);
  const buildingNames = new Map(buildings.map((building) => [building.id, building.name]));
  const nameOf = (row: SnapshotRow) => buildingNames.get(String(row.building_id)) ?? null;
  const items: ExhibitSourceItem[] = [];
  const unavailable: ProjectLinkType[] = [];

  async function collect(
    linkType: ProjectLinkType,
    read: () => PromiseLike<{ data: SnapshotRow[] | null; error: { message: string } | null }>,
    toItem: (row: SnapshotRow) => ExhibitSourceItem
  ) {
    const { data, error } = await read();
    if (error) {
      console.error(`Capital project exhibit source "${linkType}" could not be read:`, error.message);
      unavailable.push(linkType);
      return;
    }
    // A document or work order of another facility can share a building id
    // only by mistake; keep just the rows that belong here.
    for (const row of data ?? []) {
      const rowBuilding = text(row.building_id);
      const belongsHere =
        String(row.facility_id ?? '') === facilityId || (rowBuilding !== null && buildingNames.has(rowBuilding));
      if (belongsHere) items.push(toItem(row));
    }
  }

  const scopeFilter =
    buildingIds.length > 0
      ? `facility_id.eq.${facilityId},building_id.in.(${buildingIds.join(',')})`
      : `facility_id.eq.${facilityId}`;

  await Promise.all([
    collect(
      ProjectLinkTypes.FACILITY_PHOTO,
      () =>
        client
          .from('facility_photos')
          .select('id, facility_id, url, file_name, description, created_at')
          .eq('facility_id', facilityId)
          .order('created_at', { ascending: false }),
      facilityPhotoItem
    ),
    collect(
      ProjectLinkTypes.DOCUMENT,
      () =>
        client
          .from('documents')
          .select('id, facility_id, building_id, name, file_name, file_url, category, created_at')
          .or(scopeFilter)
          .order('created_at', { ascending: false }),
      (row) => documentItem(row, nameOf(row))
    ),
    collect(
      ProjectLinkTypes.MAINTENANCE_TASK,
      () =>
        client
          .from('maintenance_tasks')
          .select('id, facility_id, building_id, title, status, priority, created_at')
          .or(scopeFilter)
          .order('created_at', { ascending: false }),
      (row) => maintenanceTaskItem(row, nameOf(row))
    ),
    ...(buildingIds.length === 0
      ? []
      : [
          collect(
            ProjectLinkTypes.BUILDING_PHOTO,
            () =>
              client
                .from('building_photos')
                .select('id, building_id, url, file_name, description, created_at')
                .in('building_id', buildingIds)
                .order('created_at', { ascending: false }),
            (row) => buildingPhotoItem(row, nameOf(row))
          ),
          collect(
            ProjectLinkTypes.RENOVATION,
            () =>
              client
                .from('renovations')
                .select('id, building_id, scope_of_work, status, start_date, completion_date, created_at')
                .in('building_id', buildingIds)
                .order('created_at', { ascending: false }),
            (row) => renovationItem(row, facilityId, nameOf(row))
          ),
        ]),
  ]);

  // The reads finish in any order. Group by kind so the picker lists records the same way every time.
  const kindOrder = new Map(EXHIBIT_SOURCE_ORDER.map((linkType, index) => [linkType, index]));
  const rank = (linkType: ProjectLinkType) => kindOrder.get(linkType) ?? EXHIBIT_SOURCE_ORDER.length;
  items.sort((a, b) => rank(a.link_type) - rank(b.link_type));
  unavailable.sort((a, b) => rank(a) - rank(b));

  return { items, unavailable };
}

function sourceKey(linkType: ProjectLinkType, id: string) {
  return `${linkType}:${id}`;
}

/** Pairs each project link with the live row it points at. */
export function resolveProjectLinks(
  links: CapitalProjectLink[],
  sources: ExhibitSourceItem[]
): ResolvedProjectLink[] {
  const byKey = new Map(sources.map((item) => [sourceKey(item.link_type, item.id), item]));
  return links.map((link) => ({
    link,
    source: byKey.get(sourceKey(link.link_type, link.linked_id)) ?? null,
  }));
}
