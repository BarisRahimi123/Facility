// Turns a packet evaluation into the groups shown in the missing-data drawer.
// Pure data in, plain serializable data out, so a server component can build
// the groups and hand them to the client drawer.

import { FUNDING_PATH_LABELS } from '@/lib/grants/labels';
import type { SnapshotRow } from '@/lib/grants/snapshot';
import { PacketFieldScopes, type PacketEvaluation, type PacketFieldCheck } from '@/lib/grants/templates';
import type { FundingPath, GrantTemplateKey } from '@/types/grants';
import { districtFundingHref, narrativeAnchorId, needScopeHref, publicPageHref } from './packetHrefs';

export const MissingDataGroupKinds = {
  DISTRICT: 'district',
  FACILITY: 'facility',
  BUILDING: 'building',
  PROJECT: 'project',
  PACKET: 'packet',
  EXHIBITS: 'exhibits',
  LOCAL_MATCH: 'local_match',
  ENGAGEMENT: 'engagement',
} as const;
export type MissingDataGroupKind = typeof MissingDataGroupKinds[keyof typeof MissingDataGroupKinds];

export interface MissingDataItem {
  key: string;
  label: string;
  detail: string | null;
  /** Open the school or building editor at its grant and master-plan section. */
  focus_grant_data: boolean;
}

export interface MissingDataGroup {
  key: string;
  kind: MissingDataGroupKind;
  title: string;
  /** Where the values are fixed, in plain words. */
  note: string;
  items: MissingDataItem[];
  /** Name of the school or building, for the editor link. */
  record_name: string | null;
  /** Live row for the real editor. Null when the viewer cannot edit, or the group has no editor. */
  row: SnapshotRow | null;
  /** In-app link that fixes the group, when it is not an editor. */
  href: string | null;
  href_label: string | null;
}

interface MissingDataInput {
  projectId: string;
  templateKey: GrantTemplateKey;
  evaluation: PacketEvaluation;
  fundingPath: FundingPath;
  facilityRow: SnapshotRow | null;
  buildingRows: SnapshotRow[];
  canWrite: boolean;
  canManageDistrict: boolean;
}

function toItem(check: PacketFieldCheck): MissingDataItem {
  return { key: check.key, label: check.label, detail: null, focus_grant_data: check.focus_grant_data };
}

export function buildMissingDataGroups(input: MissingDataInput): MissingDataGroup[] {
  const { projectId, templateKey, evaluation, canWrite } = input;
  const missing = evaluation.fields.filter((check) => !check.is_complete);
  const byScope = (scope: string) => missing.filter((check) => check.scope === scope);
  const groups: MissingDataGroup[] = [];

  const districtFields = byScope(PacketFieldScopes.DISTRICT);
  if (districtFields.length > 0) {
    groups.push({
      key: 'district',
      kind: MissingDataGroupKinds.DISTRICT,
      title: `District funding data: ${districtFields[0].record_name}`,
      note: input.canManageDistrict
        ? 'These values are kept on the district record and used by every project in the district.'
        : 'These values are kept on the district record. A district admin can fill them in.',
      items: districtFields.map(toItem),
      record_name: null,
      row: null,
      href: districtFundingHref(projectId, templateKey),
      href_label: input.canManageDistrict ? 'Open the district funding profile' : 'View the district funding profile',
    });
  }

  const facilityFields = byScope(PacketFieldScopes.FACILITY);
  if (facilityFields.length > 0) {
    groups.push({
      key: 'facility',
      kind: MissingDataGroupKinds.FACILITY,
      title: `School record: ${facilityFields[0].record_name}`,
      note: canWrite
        ? 'Saved on the school itself, so every project and packet for it uses the same values.'
        : 'Saved on the school record. A district admin or site manager can fill these in.',
      items: facilityFields.map(toItem),
      record_name: facilityFields[0].record_name,
      row: canWrite ? input.facilityRow : null,
      href: null,
      href_label: null,
    });
  }

  const buildingFields = byScope(PacketFieldScopes.BUILDING);
  const buildingIds = [...new Set(buildingFields.map((check) => check.record_id))];
  for (const buildingId of buildingIds) {
    const fields = buildingFields.filter((check) => check.record_id === buildingId);
    groups.push({
      key: `building:${buildingId}`,
      kind: MissingDataGroupKinds.BUILDING,
      title: `Building: ${fields[0].record_name}`,
      note: canWrite
        ? 'Saved on the building record.'
        : 'Saved on the building record. A district admin or site manager can fill these in.',
      items: fields.map(toItem),
      record_name: fields[0].record_name,
      row: canWrite ? (input.buildingRows.find((row) => String(row.id) === buildingId) ?? null) : null,
      href: null,
      href_label: null,
    });
  }

  const projectFields = byScope(PacketFieldScopes.PROJECT);
  if (projectFields.length > 0) {
    groups.push({
      key: 'project',
      kind: MissingDataGroupKinds.PROJECT,
      title: 'Project details',
      note: 'Set in the Need and Scope section of this project.',
      items: projectFields.map(toItem),
      record_name: null,
      row: null,
      href: needScopeHref(projectId),
      href_label: 'Open Need and Scope',
    });
  }

  const packetFields = byScope(PacketFieldScopes.PACKET);
  if (packetFields.length > 0) {
    groups.push({
      key: 'packet',
      kind: MissingDataGroupKinds.PACKET,
      title: 'Narrative and budget',
      note: 'Written in this packet.',
      items: packetFields.map(toItem),
      record_name: null,
      row: null,
      href: `#${narrativeAnchorId(templateKey)}`,
      href_label: 'Go to the narrative and budget',
    });
  }

  const missingExhibits = evaluation.exhibits.filter((exhibit) => exhibit.is_required && !exhibit.is_complete);
  if (missingExhibits.length > 0) {
    groups.push({
      key: 'exhibits',
      kind: MissingDataGroupKinds.EXHIBITS,
      title: 'Required exhibits',
      note: 'Attach photos, documents, and records from the school in Need and Scope, under Exhibits and Building systems.',
      items: missingExhibits.map((exhibit) => ({
        key: exhibit.key,
        label: exhibit.label,
        detail: exhibit.description,
        focus_grant_data: false,
      })),
      record_name: null,
      row: null,
      href: needScopeHref(projectId),
      href_label: 'Attach exhibits in Need and Scope',
    });
  }

  if (!evaluation.has_local_match && !evaluation.has_financial_hardship) {
    groups.push({
      key: 'local_match',
      kind: MissingDataGroupKinds.LOCAL_MATCH,
      title: 'Local match',
      note: 'Set in the Need and Scope section of this project.',
      items: [
        {
          key: 'local_match',
          label: 'Local match amount and source, or the financial hardship flag',
          detail: null,
          focus_grant_data: false,
        },
      ],
      record_name: null,
      row: null,
      href: needScopeHref(projectId),
      href_label: 'Open Need and Scope',
    });
  }

  if (evaluation.readiness.community_engagement_applies && !evaluation.engagement.is_complete) {
    groups.push({
      key: 'engagement',
      kind: MissingDataGroupKinds.ENGAGEMENT,
      title: 'Community engagement',
      note: `Counted because the funding path is ${FUNDING_PATH_LABELS[input.fundingPath]}.`,
      items: [
        { key: 'engagement', label: evaluation.engagement.definition, detail: null, focus_grant_data: false },
      ],
      record_name: null,
      row: null,
      href: publicPageHref(projectId),
      href_label: 'Open Public Page and Feedback',
    });
  }

  return groups;
}

export function countMissingItems(groups: MissingDataGroup[]): number {
  return groups.reduce((sum, group) => sum + group.items.length, 0);
}
