// Staff-written parts of a grant packet, stored in `grant_packets.answers`.
//
// The facts in a packet come from live school records. These answers are the
// only text and numbers staff type into the packet itself.

import { z } from 'zod';

/** Shortest need narrative that counts toward readiness. */
export const MIN_NEED_NARRATIVE_CHARACTERS = 200;
export const MAX_NEED_NARRATIVE_CHARACTERS = 20_000;
export const MAX_BUDGET_LINES = 40;
const MAX_BUDGET_AMOUNT = 999_999_999_999;

export interface PacketBudgetLine {
  id: string;
  label: string;
  /** Whole dollars or dollars and cents. Null until staff enter an amount. */
  amount: number | null;
}

export interface PacketAnswers {
  need_narrative: string | null;
  budget_lines: PacketBudgetLine[];
  budget_notes: string | null;
}

export const EMPTY_PACKET_ANSWERS: PacketAnswers = {
  need_narrative: null,
  budget_lines: [],
  budget_notes: null,
};

const budgetLineSchema = z
  .object({
    id: z.string().min(1).max(64),
    label: z.string().trim().min(1, 'Name each budget line').max(200),
    amount: z.number().finite().min(0).max(MAX_BUDGET_AMOUNT).nullable(),
  })
  .strict();

export const savePacketAnswersSchema = z
  .object({
    need_narrative: z.string().max(MAX_NEED_NARRATIVE_CHARACTERS).nullable(),
    budget_lines: z.array(budgetLineSchema).max(MAX_BUDGET_LINES),
    budget_notes: z.string().max(5_000).nullable(),
  })
  .strict();
export type SavePacketAnswersInput = z.input<typeof savePacketAnswersSchema>;

function textOrNull(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() !== '' && value.length <= max ? value : null;
}

/**
 * Reads stored answers. The column is free-form JSON, so anything that does not
 * match the expected shape is dropped instead of trusted.
 */
export function parsePacketAnswers(raw: unknown): PacketAnswers {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return { ...EMPTY_PACKET_ANSWERS };
  const record = raw as Record<string, unknown>;

  const lines = Array.isArray(record.budget_lines) ? record.budget_lines : [];
  const budgetLines: PacketBudgetLine[] = [];
  for (const line of lines.slice(0, MAX_BUDGET_LINES)) {
    const parsed = budgetLineSchema.safeParse(line);
    if (parsed.success) budgetLines.push(parsed.data);
  }

  return {
    need_narrative: textOrNull(record.need_narrative, MAX_NEED_NARRATIVE_CHARACTERS),
    budget_lines: budgetLines,
    budget_notes: textOrNull(record.budget_notes, 5_000),
  };
}

/** Blank text becomes null, so an emptied field does not count as filled in. */
export function normalizePacketAnswers(input: PacketAnswers): PacketAnswers {
  const blankToNull = (value: string | null) => (value === null || value.trim() === '' ? null : value);
  return {
    need_narrative: blankToNull(input.need_narrative),
    budget_lines: input.budget_lines.map((line) => ({ ...line, label: line.label.trim() })),
    budget_notes: blankToNull(input.budget_notes),
  };
}

export function needNarrativeLength(answers: PacketAnswers): number {
  return answers.need_narrative?.trim().length ?? 0;
}

export function hasNeedNarrative(answers: PacketAnswers): boolean {
  return needNarrativeLength(answers) >= MIN_NEED_NARRATIVE_CHARACTERS;
}

/** Sum of the budget lines that have an amount. */
export function budgetTotal(answers: PacketAnswers): number {
  return answers.budget_lines.reduce((sum, line) => sum + (line.amount ?? 0), 0);
}

/** A budget counts once at least one line has an amount above zero. */
export function hasBudget(answers: PacketAnswers): boolean {
  return answers.budget_lines.some((line) => line.amount !== null && line.amount > 0);
}
