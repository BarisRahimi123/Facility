import { describe, expect, it } from 'vitest';
import {
  EMPTY_PACKET_ANSWERS,
  MAX_BUDGET_LINES,
  MIN_NEED_NARRATIVE_CHARACTERS,
  budgetTotal,
  hasBudget,
  hasNeedNarrative,
  normalizePacketAnswers,
  parsePacketAnswers,
  savePacketAnswersSchema,
} from './packetAnswers';
import { updateGrantPacketSchema } from './schemas';

describe('parsePacketAnswers', () => {
  it('returns empty answers for anything that is not an object', () => {
    for (const raw of [null, undefined, 'text', 42, [], [{ need_narrative: 'x' }]]) {
      expect(parsePacketAnswers(raw)).toEqual(EMPTY_PACKET_ANSWERS);
    }
  });

  it('keeps well-formed answers', () => {
    const stored = {
      need_narrative: 'The roof leaks into four classrooms.',
      budget_lines: [
        { id: 'a', label: 'Construction', amount: 1_200_000 },
        { id: 'b', label: 'Contingency', amount: null },
      ],
      budget_notes: 'Estimate from March 2026.',
    };
    expect(parsePacketAnswers(stored)).toEqual(stored);
  });

  it('drops malformed budget lines and unknown keys instead of trusting them', () => {
    const parsed = parsePacketAnswers({
      need_narrative: 12,
      readiness_score: 100,
      budget_lines: [
        { id: 'a', label: 'Construction', amount: 500 },
        { id: 'b', label: 'Negative', amount: -1 },
        { id: 'c', label: '', amount: 10 },
        { id: 'd', label: 'Text amount', amount: '10' },
        { id: 'e', label: 'Extra key', amount: 10, approved: true },
        'not a line',
      ],
      budget_notes: '   ',
    });
    expect(parsed).toEqual({
      need_narrative: null,
      budget_lines: [{ id: 'a', label: 'Construction', amount: 500 }],
      budget_notes: null,
    });
    expect(parsed).not.toHaveProperty('readiness_score');
  });

  it('reads no more than the maximum number of budget lines', () => {
    const lines = Array.from({ length: MAX_BUDGET_LINES + 5 }, (_, index) => ({
      id: `line-${index}`,
      label: `Line ${index}`,
      amount: 1,
    }));
    expect(parsePacketAnswers({ budget_lines: lines }).budget_lines).toHaveLength(MAX_BUDGET_LINES);
  });
});

describe('savePacketAnswersSchema', () => {
  const valid = { need_narrative: 'Need', budget_lines: [], budget_notes: null };

  it('accepts the narrative, budget lines, and notes', () => {
    expect(savePacketAnswersSchema.safeParse(valid).success).toBe(true);
  });

  it('rejects a readiness score or any other extra key', () => {
    expect(savePacketAnswersSchema.safeParse({ ...valid, readiness_score: 100 }).success).toBe(false);
    expect(savePacketAnswersSchema.safeParse({ ...valid, status: 'ready' }).success).toBe(false);
  });

  it('rejects unnamed lines, negative amounts, and too many lines', () => {
    const line = (label: string, amount: number | null) => ({ id: 'a', label, amount });
    expect(savePacketAnswersSchema.safeParse({ ...valid, budget_lines: [line('  ', 10)] }).success).toBe(false);
    expect(savePacketAnswersSchema.safeParse({ ...valid, budget_lines: [line('Construction', -5)] }).success).toBe(false);
    expect(
      savePacketAnswersSchema.safeParse({
        ...valid,
        budget_lines: Array.from({ length: MAX_BUDGET_LINES + 1 }, () => line('Construction', 1)),
      }).success
    ).toBe(false);
  });
});

describe('what counts toward readiness', () => {
  it('counts a narrative at the minimum length, ignoring surrounding spaces', () => {
    const atMinimum = 'x'.repeat(MIN_NEED_NARRATIVE_CHARACTERS);
    expect(hasNeedNarrative({ ...EMPTY_PACKET_ANSWERS, need_narrative: atMinimum })).toBe(true);
    expect(hasNeedNarrative({ ...EMPTY_PACKET_ANSWERS, need_narrative: atMinimum.slice(1) })).toBe(false);
    expect(hasNeedNarrative({ ...EMPTY_PACKET_ANSWERS, need_narrative: `${atMinimum.slice(1)}     ` })).toBe(false);
    expect(hasNeedNarrative(EMPTY_PACKET_ANSWERS)).toBe(false);
  });

  it('counts a budget once one line has an amount above zero', () => {
    const line = (amount: number | null) => ({ id: 'a', label: 'Construction', amount });
    expect(hasBudget(EMPTY_PACKET_ANSWERS)).toBe(false);
    expect(hasBudget({ ...EMPTY_PACKET_ANSWERS, budget_lines: [line(null), line(0)] })).toBe(false);
    expect(hasBudget({ ...EMPTY_PACKET_ANSWERS, budget_lines: [line(null), line(1)] })).toBe(true);
  });

  it('totals the lines that have amounts', () => {
    expect(
      budgetTotal({
        ...EMPTY_PACKET_ANSWERS,
        budget_lines: [
          { id: 'a', label: 'Construction', amount: 1_000_000.5 },
          { id: 'b', label: 'Design', amount: null },
          { id: 'c', label: 'Contingency', amount: 250_000 },
        ],
      })
    ).toBe(1_250_000.5);
  });
});

describe('normalizePacketAnswers', () => {
  it('turns blank text into null and trims line labels', () => {
    expect(
      normalizePacketAnswers({
        need_narrative: '   ',
        budget_lines: [{ id: 'a', label: '  Construction ', amount: 5 }],
        budget_notes: '',
      })
    ).toEqual({
      need_narrative: null,
      budget_lines: [{ id: 'a', label: 'Construction', amount: 5 }],
      budget_notes: null,
    });
  });
});

describe('updateGrantPacketSchema', () => {
  it('accepts answers and status', () => {
    expect(updateGrantPacketSchema.safeParse({ answers: { need_narrative: 'Need' } }).success).toBe(true);
    expect(updateGrantPacketSchema.safeParse({ status: 'draft' }).success).toBe(true);
  });

  it('refuses a readiness score from the caller, alone or next to allowed fields', () => {
    expect(updateGrantPacketSchema.safeParse({ readiness_score: 100 }).success).toBe(false);
    expect(updateGrantPacketSchema.safeParse({ status: 'ready', readiness_score: 100 }).success).toBe(false);
  });
});
