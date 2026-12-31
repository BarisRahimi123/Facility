// The numbered exhibit list shared by the print view and the exhibit ZIP, and
// the text files that go into the ZIP. Pure functions: no I/O.

import type { GrantPacket } from '@/types/grants';
import { MODERNIZATION_DISCLAIMER } from './eligibility';
import { exhibitZipFileName, type ExhibitIndexRow, type StorageObjectRef } from './exhibitFiles';
import type { ResolvedProjectLink } from './exhibitSources';
import { EXHIBIT_ROLE_LABELS, LINK_TYPE_LABELS } from './labels';
import type { PacketAnswers } from './packetAnswers';
import type { GrantFactsSnapshot } from './snapshot';
import type { PacketEvaluation } from './templates';

export interface PacketExhibitWithFile extends ResolvedProjectLink {
  file: {
    ref: StorageObjectRef | null;
    unavailable_reason: string | null;
  };
}

export interface PacketExhibitEntry<T extends PacketExhibitWithFile = PacketExhibitWithFile> {
  exhibit: T;
  row: ExhibitIndexRow;
}

export function exhibitTitle(exhibit: ResolvedProjectLink): string {
  return exhibit.link.title ?? exhibit.source?.label ?? LINK_TYPE_LABELS[exhibit.link.link_type];
}

/**
 * Numbers the project's exhibits in their saved order. The print view and the
 * ZIP index both use these numbers, so "Exhibit 3" means the same thing in each.
 */
export function buildExhibitEntries<T extends PacketExhibitWithFile>(exhibits: T[]): PacketExhibitEntry<T>[] {
  return exhibits.map((exhibit, index) => {
    const position = index + 1;
    const role = EXHIBIT_ROLE_LABELS[exhibit.link.exhibit_role];
    const title = exhibitTitle(exhibit);
    const { ref } = exhibit.file;
    return {
      exhibit,
      row: {
        position,
        role,
        record_type: LINK_TYPE_LABELS[exhibit.link.link_type],
        title,
        detail: exhibit.source?.detail ?? null,
        notes: exhibit.link.notes,
        file: ref ? exhibitZipFileName(position, role, title, ref.path) : null,
        file_note: ref ? null : exhibit.file.unavailable_reason,
      },
    };
  });
}

export interface PacketReadmeInput {
  project_name: string;
  school_name: string;
  district_name: string;
  template_name: string;
  submission_note: string;
  shows_sfp_hints: boolean;
  readiness_score: number;
  generated_at: string;
  generated_by: string | null;
  included_files: number;
  listed_exhibits: number;
}

export function buildPacketReadme(input: PacketReadmeInput): string {
  const lines = [
    `${input.project_name}: ${input.template_name}`,
    `${input.school_name}, ${input.district_name}`,
    '',
    `Generated ${input.generated_at}${input.generated_by ? ` by ${input.generated_by}` : ''}.`,
    `Readiness when generated: ${input.readiness_score}%.`,
    '',
    'What is in this ZIP',
    `- exhibits/: ${input.included_files} of the ${input.listed_exhibits} exhibits attached to this project have a stored file.`,
    '- exhibit-index.csv: every attached exhibit, its number, and the file it maps to. An exhibit with no file has a note saying why.',
    '- packet.json: the facts stored in the packet, the need narrative, and the budget.',
    '',
    'Only files filed under this school and its buildings are included. Exhibit numbers match the print view.',
    '',
    input.submission_note,
    'This is a readiness packet prepared by district staff. It is not an application and it does not decide eligibility or funding.',
    ...(input.shows_sfp_hints ? [MODERNIZATION_DISCLAIMER] : []),
    '',
  ];
  return lines.join('\r\n');
}

export interface PacketJsonInput {
  packet: GrantPacket;
  template_name: string;
  facts: GrantFactsSnapshot;
  /** True when `facts` is what the packet stored; false when it had stored none and live facts were used. */
  facts_are_stored: boolean;
  answers: PacketAnswers;
  evaluation: PacketEvaluation;
  generated_at: string;
}

export function buildPacketJson(input: PacketJsonInput): string {
  const { packet, evaluation } = input;
  return `${JSON.stringify(
    {
      generated_at: input.generated_at,
      template_key: packet.template_key,
      template_name: input.template_name,
      status: packet.status,
      readiness: {
        score: evaluation.readiness.score,
        note: 'Computed from the live records when this file was generated.',
        components: evaluation.readiness.components,
        missing_fields: evaluation.fields.filter((check) => !check.is_complete).map((check) => check.label),
        missing_exhibits: evaluation.exhibits
          .filter((check) => check.is_required && !check.is_complete)
          .map((check) => check.label),
      },
      facts_source: input.facts_are_stored ? 'stored_in_packet' : 'live_records',
      facts_captured_at: input.facts_are_stored ? packet.facts_snapshot_at : input.facts.captured_at,
      facts: input.facts,
      answers: input.answers,
    },
    null,
    2
  )}\n`;
}
