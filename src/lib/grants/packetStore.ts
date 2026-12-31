// Server-side reads and the readiness write for grant packets.
//
// Nothing here checks who the caller is: the server action, page, or route
// that calls in must have checked district access first. All reads are live
// rows of the packet's own project, school, and district.

import type { getServiceRoleClient } from '@/lib/supabase/server';
import {
  GrantPacketStatuses,
  ProjectLinkTypes,
  type CapitalProjectLink,
  type GrantPacket,
  type GrantTemplateKey,
  type ProjectLinkType,
} from '@/types/grants';
import {
  EXHIBIT_STORAGE_BUCKETS,
  isStorageObjectInProjectScope,
  parseStorageObjectUrl,
  type StorageObjectRef,
} from './exhibitFiles';
import {
  buildingItem,
  buildingSystemItem,
  loadExhibitSources,
  resolveProjectLinks,
  type ExhibitSourceItem,
  type ResolvedProjectLink,
} from './exhibitSources';
import { parsePacketAnswers } from './packetAnswers';
import {
  assembleFactsSnapshot,
  loadSnapshotSourceRows,
  type GrantFactsSnapshot,
  type SnapshotClient,
  type SnapshotRow,
} from './snapshot';
import {
  evaluatePacketTemplate,
  getGrantPacketTemplate,
  READY_TO_SUBMIT_MIN_SCORE,
  type PacketEvaluation,
  type PacketExhibitFact,
  type PacketPublicationFact,
} from './templates';

type AdminClient = ReturnType<typeof getServiceRoleClient>;

const SIGNED_URL_SECONDS = 60 * 60;

export interface PacketSource {
  /** Computed from live rows on every load. */
  facts: GrantFactsSnapshot;
  /** Full live `facilities` row, as the school editor expects it. */
  facility_row: SnapshotRow;
  /** Full live `buildings` rows of the school, as the building editor expects them. */
  building_rows: SnapshotRow[];
  /** Exhibit links of the project. Scope links for buildings are not exhibits. */
  exhibits: ResolvedProjectLink[];
  /** Kinds of record whose table could not be read, so their exhibits cannot be confirmed. */
  unavailable: ProjectLinkType[];
  publication: PacketPublicationFact | null;
}

/** Everything a template needs to judge one project, read from live rows. */
export async function loadPacketSource(client: SnapshotClient, projectId: string): Promise<PacketSource> {
  const rows = await loadSnapshotSourceRows(client, projectId);
  const facts = assembleFactsSnapshot(rows);
  const facilityId = facts.facility.id;

  const buildings = facts.buildings.map((building) => ({ id: building.id, name: building.name }));
  const buildingNames = new Map(buildings.map((building) => [building.id, building.name]));
  const buildingRows = rows.buildings.filter((row) => buildingNames.has(String(row.id)));

  const [exhibitSources, publicationResult] = await Promise.all([
    loadExhibitSources(client, facilityId, buildings),
    client
      .from('project_publications')
      .select('status, published_at, what_we_heard_published_at')
      .eq('project_id', projectId)
      .eq('district_id', facts.district.id)
      .maybeSingle(),
  ]);
  if (publicationResult.error) {
    console.error('Grant packet: the public page could not be read:', publicationResult.error.message);
  }

  const sortedLinks = [...(rows.links as unknown as CapitalProjectLink[])].sort(
    (a, b) => a.sort_order - b.sort_order || a.created_at.localeCompare(b.created_at)
  );
  const links = resolveProjectLinks(sortedLinks, [
    ...buildingRows.map((row) => buildingItem(row, facilityId)),
    ...rows.systems
      .filter((row) => buildingNames.has(String(row.building_id)))
      .map((row) => buildingSystemItem(row, facilityId, buildingNames.get(String(row.building_id)) ?? null)),
    ...exhibitSources.items,
  ]);

  return {
    facts,
    facility_row: rows.facility,
    building_rows: buildingRows,
    exhibits: links.filter(({ link }) => link.link_type !== ProjectLinkTypes.BUILDING),
    unavailable: exhibitSources.unavailable,
    publication: (publicationResult.data as PacketPublicationFact | null) ?? null,
  };
}

export function exhibitFacts(exhibits: ResolvedProjectLink[]): PacketExhibitFact[] {
  return exhibits.map(({ link, source }) => ({
    exhibit_role: link.exhibit_role,
    link_type: link.link_type,
    is_available: source !== null,
  }));
}

/** Scores one template against live facts. `answers` is the stored JSON, parsed or not. */
export function evaluatePacket(
  templateKey: GrantTemplateKey,
  answers: unknown,
  source: PacketSource
): PacketEvaluation {
  return evaluatePacketTemplate(getGrantPacketTemplate(templateKey), {
    facts: source.facts,
    answers: parsePacketAnswers(answers),
    exhibits: exhibitFacts(source.exhibits),
    publication: source.publication,
  });
}

/** Throws unless the packet scores high enough to be marked ready to submit. */
export function assertPacketCanBeReady(evaluation: PacketEvaluation) {
  if (evaluation.readiness.score < READY_TO_SUBMIT_MIN_SCORE) {
    throw new Error(
      `This packet is at ${evaluation.readiness.score}% readiness. It can be marked ready at ${READY_TO_SUBMIT_MIN_SCORE}% or higher.`
    );
  }
}

/**
 * Recomputes the readiness score from live rows and stores it when it changed.
 * The stored score is never taken from a caller.
 */
export async function syncPacketReadiness(
  admin: AdminClient,
  packet: GrantPacket,
  source?: PacketSource
): Promise<GrantPacket> {
  const live = source ?? (await loadPacketSource(admin as unknown as SnapshotClient, packet.project_id));
  const { score } = evaluatePacket(packet.template_key, packet.answers, live).readiness;
  if (score === packet.readiness_score) return packet;

  const { data, error } = await admin
    .from('grant_packets')
    .update({ readiness_score: score })
    .eq('id', packet.id)
    .eq('district_id', packet.district_id)
    .select('*')
    .single();
  if (error || !data) throw new Error(error?.message || 'Could not store the readiness score');
  return data as GrantPacket;
}

/** True when a packet status means staff have signed off on it. */
export function isPacketMarkedReady(packet: GrantPacket): boolean {
  return packet.status === GrantPacketStatuses.READY || packet.status === GrantPacketStatuses.EXPORTED;
}

// ---------------------------------------------------------------------------
// Exhibit files
// ---------------------------------------------------------------------------

export interface PacketExhibitFile {
  /** Stored file behind the exhibit, when it sits under this project's school or buildings. */
  ref: StorageObjectRef | null;
  /** Why there is no file to open or export. Null when `ref` is set. */
  unavailable_reason: string | null;
}

/** Finds the stored file behind each exhibit and checks that it belongs to this project's school. */
export function locateExhibitFiles(source: PacketSource): Map<string, PacketExhibitFile> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? '';
  const buildingIds = new Set(source.facts.buildings.map((building) => building.id));
  const files = new Map<string, PacketExhibitFile>();

  for (const { link, source: item } of source.exhibits) {
    files.set(link.id, locateExhibitFile(item, supabaseUrl, source.facts.facility.id, buildingIds));
  }
  return files;
}

function locateExhibitFile(
  item: ExhibitSourceItem | null,
  supabaseUrl: string,
  facilityId: string,
  buildingIds: ReadonlySet<string>
): PacketExhibitFile {
  if (!item) return { ref: null, unavailable_reason: 'The source record is no longer available.' };

  const isFileRecord =
    item.link_type === ProjectLinkTypes.FACILITY_PHOTO ||
    item.link_type === ProjectLinkTypes.BUILDING_PHOTO ||
    item.link_type === ProjectLinkTypes.DOCUMENT;
  if (!isFileRecord) return { ref: null, unavailable_reason: 'This record has no file. Its details are listed with the exhibit.' };

  const url = item.image_url ?? item.href;
  if (!url) return { ref: null, unavailable_reason: 'The record has no file attached.' };

  const ref = parseStorageObjectUrl(url, supabaseUrl);
  if (!ref) return { ref: null, unavailable_reason: 'The file is not held in the school file storage.' };
  if (!isStorageObjectInProjectScope(ref, facilityId, buildingIds)) {
    return { ref: null, unavailable_reason: 'The file is not filed under this school or its buildings.' };
  }
  return { ref, unavailable_reason: null };
}

/**
 * Short-lived links for the exhibit files, keyed by link id. The documents
 * bucket is private, so the URL stored on a document row does not open by itself.
 */
export async function signExhibitFileUrls(
  admin: AdminClient,
  files: Map<string, PacketExhibitFile>
): Promise<Map<string, string>> {
  const urls = new Map<string, string>();

  await Promise.all(
    EXHIBIT_STORAGE_BUCKETS.map(async (bucket) => {
      const entries = [...files.entries()].filter(([, file]) => file.ref?.bucket === bucket);
      if (entries.length === 0) return;

      const paths = [...new Set(entries.map(([, file]) => (file.ref as StorageObjectRef).path))];
      const { data, error } = await admin.storage.from(bucket).createSignedUrls(paths, SIGNED_URL_SECONDS);
      if (error) {
        console.error(`Grant packet: files in "${bucket}" could not be signed:`, error.message);
        return;
      }
      const signedByPath = new Map((data ?? []).map((item) => [item.path, item.signedUrl]));
      for (const [linkId, file] of entries) {
        const signedUrl = signedByPath.get((file.ref as StorageObjectRef).path);
        if (signedUrl) urls.set(linkId, signedUrl);
      }
    })
  );

  return urls;
}
