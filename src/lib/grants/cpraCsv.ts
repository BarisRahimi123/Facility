// California Public Records Act export of a project page's public input.
//
// One row per comment and per question, in the order received. Hidden
// submissions are included with their original text, because hiding is a
// display decision and not a deletion. The network-address hash is left out:
// it is a rate-limit artifact, not part of what the person wrote.
//
// Pure: no I/O.

import type { ModerationReason, ModerationStatus, SupportLevel } from '@/types/grants';

export interface CpraRecord {
  record_type: 'comment' | 'question';
  id: string;
  submitted_at: string;
  support_level: SupportLevel | null;
  connection: string | null;
  clarity: string | null;
  /** comment_original or question_original, exactly as stored. */
  original_text: string | null;
  moderation_status: ModerationStatus;
  moderation_reason: ModerationReason | null;
  moderation_note: string | null;
  moderated_at: string | null;
  moderated_by: string | null;
  staff_answer: string | null;
  answered_at: string | null;
  answered_by: string | null;
}

export const CPRA_CSV_COLUMNS = [
  'record_type',
  'record_id',
  'submitted_at_utc',
  'support_level',
  'connection_to_school',
  'information_was_clear',
  'original_text',
  'moderation_status',
  'moderation_reason',
  'moderation_note',
  'moderated_at_utc',
  'moderated_by',
  'staff_answer',
  'answered_at_utc',
  'answered_by',
] as const;

const FORMULA_LEAD = /^[=+\-@\t\r]/;

/**
 * Quotes a value for CSV. Text that a spreadsheet would run as a formula gets
 * a leading apostrophe, the standard guard against CSV injection from public
 * input. The stored original is unchanged; only this export carries the mark.
 */
export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const raw = String(value);
  const guarded = FORMULA_LEAD.test(raw) ? `'${raw}` : raw;
  return /[",\r\n]/.test(guarded) || guarded !== guarded.trim()
    ? `"${guarded.replace(/"/g, '""')}"`
    : guarded;
}

export function buildCpraCsv(records: CpraRecord[]): string {
  const rows = [...records].sort(
    (a, b) => a.submitted_at.localeCompare(b.submitted_at) || a.id.localeCompare(b.id)
  );

  const lines = [CPRA_CSV_COLUMNS.join(',')];
  for (const record of rows) {
    lines.push(
      [
        record.record_type,
        record.id,
        record.submitted_at,
        record.support_level,
        record.connection,
        record.clarity,
        record.original_text,
        record.moderation_status,
        record.moderation_reason,
        record.moderation_note,
        record.moderated_at,
        record.moderated_by,
        record.staff_answer,
        record.answered_at,
        record.answered_by,
      ]
        .map(csvCell)
        .join(',')
    );
  }

  // Byte-order mark so spreadsheet programs read the file as UTF-8.
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}
