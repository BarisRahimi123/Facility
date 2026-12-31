// Loader for the Grant Packet section, the print view, and the exhibit export.
//
// Access is checked through `loadProjectContext`, the same entry point as the
// other workspace sections. Readiness is computed here, on the server, from
// live rows, and the stored score is brought in line with it.

import { cache } from 'react';
import { getServiceRoleClient } from '@/lib/supabase/server';
import type { GrantPacket, GrantTemplateKey, ProjectLinkType } from '@/types/grants';
import type { ResolvedProjectLink } from './exhibitSources';
import { isSnapshotStale, readStoredSnapshot } from './packetFacts';
import { parsePacketAnswers, type PacketAnswers } from './packetAnswers';
import {
  evaluatePacket,
  loadPacketSource,
  locateExhibitFiles,
  signExhibitFileUrls,
  syncPacketReadiness,
  type PacketExhibitFile,
  type PacketSource,
} from './packetStore';
import { loadProjectContext, type ProjectWorkspaceContext } from './projectWorkspace';
import type { GrantFactsSnapshot, SnapshotClient, SnapshotRow } from './snapshot';
import {
  GRANT_PACKET_TEMPLATE_ORDER,
  getGrantPacketTemplate,
  type GrantPacketTemplate,
  type PacketEvaluation,
  type PacketPublicationFact,
} from './templates';

export interface PacketExhibitView extends ResolvedProjectLink {
  file: PacketExhibitFile;
  /** Link that opens the stored file for the next hour. Null when there is no file. */
  file_url: string | null;
}

export interface PacketTemplateView {
  template: GrantPacketTemplate;
  /** Null until staff start this packet. */
  packet: GrantPacket | null;
  answers: PacketAnswers;
  /** Scored against live facts and the stored answers. */
  evaluation: PacketEvaluation;
  /** Facts as captured when the packet was created or last refreshed. */
  stored_facts: GrantFactsSnapshot | null;
  /** True when the live records no longer match the stored facts. */
  is_stale: boolean;
}

export interface PacketWorkspace {
  context: ProjectWorkspaceContext;
  /** Live facts, computed on every load. */
  facts: GrantFactsSnapshot;
  facility_row: SnapshotRow;
  building_rows: SnapshotRow[];
  exhibits: PacketExhibitView[];
  unavailable: ProjectLinkType[];
  publication: PacketPublicationFact | null;
  templates: PacketTemplateView[];
}

async function loadPackets(projectId: string, districtId: string): Promise<GrantPacket[]> {
  const { data, error } = await getServiceRoleClient()
    .from('grant_packets')
    .select('*')
    .eq('project_id', projectId)
    .eq('district_id', districtId);
  if (error) throw new Error(error.message);
  return (data ?? []) as GrantPacket[];
}

function templateView(
  templateKey: GrantTemplateKey,
  packet: GrantPacket | null,
  source: PacketSource
): PacketTemplateView {
  const storedFacts = packet ? readStoredSnapshot(packet.facts_snapshot) : null;
  return {
    template: getGrantPacketTemplate(templateKey),
    packet,
    answers: parsePacketAnswers(packet?.answers),
    evaluation: evaluatePacket(templateKey, packet?.answers, source),
    stored_facts: storedFacts,
    is_stale: packet ? isSnapshotStale(storedFacts, source.facts) : false,
  };
}

/**
 * The packet workspace for one project, or null when the caller cannot read
 * it. Wrapped in React `cache` so a page and its parts share one read.
 */
export const loadPacketWorkspace = cache(async (projectId: string): Promise<PacketWorkspace | null> => {
  const context = await loadProjectContext(projectId);
  if (!context) return null;

  const admin = getServiceRoleClient();
  const [source, packets] = await Promise.all([
    loadPacketSource(admin as unknown as SnapshotClient, projectId),
    loadPackets(projectId, context.project.district_id),
  ]);

  // Scope, exhibits, and school data change outside the packet actions, so the
  // stored score is re-checked whenever the packet is opened.
  const syncedPackets = await Promise.all(packets.map((packet) => syncPacketReadiness(admin, packet, source)));

  const files = locateExhibitFiles(source);
  const fileUrls = await signExhibitFileUrls(admin, files);

  return {
    context,
    facts: source.facts,
    facility_row: source.facility_row,
    building_rows: source.building_rows,
    exhibits: source.exhibits.map((exhibit) => ({
      ...exhibit,
      file: files.get(exhibit.link.id) ?? { ref: null, unavailable_reason: null },
      file_url: fileUrls.get(exhibit.link.id) ?? null,
    })),
    unavailable: source.unavailable,
    publication: source.publication,
    templates: GRANT_PACKET_TEMPLATE_ORDER.map((templateKey) =>
      templateView(
        templateKey,
        syncedPackets.find((packet) => packet.template_key === templateKey) ?? null,
        source
      )
    ),
  };
});
