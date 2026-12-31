import { describe, expect, it } from 'vitest';
import { CPRA_CSV_COLUMNS, buildCpraCsv, csvCell, type CpraRecord } from './cpraCsv';
import { percentOf, summarizeFeedback } from './feedbackSummary';
import { UNTHEMED_KEY, bucketFeedbackThemes, themeLabel, themesForComment } from './feedbackThemes';
import {
  HONEYPOT_FIELD,
  PUBLIC_COMMENT_MAX_LENGTH,
  isHoneypotFilled,
  moderationSchema,
  photoAttestationSchema,
  publicFeedbackSchema,
  publicQuestionSchema,
  publicationContentSchema,
  whatWeHeardSchema,
} from './publicationSchemas';

describe('keyword theme buckets', () => {
  it('sorts a comment under every theme whose words it uses', () => {
    const themes = themesForComment('The parking lot is unsafe at pick-up and the cost worries me.');
    expect(themes).toEqual(expect.arrayContaining(['safety', 'cost', 'traffic']));
  });

  it('matches whole words only', () => {
    expect(themesForComment('The classroom is fine.')).not.toContain('cost');
    expect(themesForComment('Costs keep rising.')).toContain('cost');
  });

  it('is the same for supportive and opposed wording about one topic', () => {
    expect(themesForComment('I support this because of the cost savings.')).toContain('cost');
    expect(themesForComment('I oppose this because of the cost.')).toContain('cost');
  });

  it('counts comments per theme, largest first, with the unmatched ones last', () => {
    const buckets = bucketFeedbackThemes([
      { comment: 'Too much traffic.' },
      { comment: 'Traffic and parking are bad, and so is the cost.' },
      { comment: 'Thank you.' },
      { comment: '   ' },
      { comment: null },
    ]);
    expect(buckets[0]).toMatchObject({ key: 'traffic', count: 2 });
    expect(buckets.find((bucket) => bucket.key === 'cost')?.count).toBe(1);
    expect(buckets[buckets.length - 1]).toMatchObject({ key: UNTHEMED_KEY, count: 1 });
    expect(themeLabel(UNTHEMED_KEY)).toBe('No keyword theme');
  });

  it('returns no buckets when nobody wrote a comment', () => {
    expect(bucketFeedbackThemes([{ comment: null }])).toEqual([]);
  });
});

describe('summarizeFeedback', () => {
  const feedback = [
    { support_level: 'support' as const, comment: 'Fix the roof.', moderation_status: 'visible' as const, moderation_reason: null },
    { support_level: 'support' as const, comment: null, moderation_status: 'visible' as const, moderation_reason: null },
    { support_level: 'oppose' as const, comment: 'Too much cost.', moderation_status: 'visible' as const, moderation_reason: null },
    { support_level: 'neutral' as const, comment: null, moderation_status: 'visible' as const, moderation_reason: null },
    { support_level: null, comment: 'When?', moderation_status: 'visible' as const, moderation_reason: null },
    { support_level: 'support' as const, comment: 'Buy cheap watches', moderation_status: 'hidden' as const, moderation_reason: 'spam' as const },
    { support_level: 'oppose' as const, comment: 'Call Jane at 555-0100', moderation_status: 'hidden' as const, moderation_reason: 'pii' as const },
  ];
  const questions = [
    { answer: 'Summer 2027.', moderation_status: 'visible' as const, moderation_reason: null },
    { answer: null, moderation_status: 'visible' as const, moderation_reason: null },
    { answer: 'Answered then hidden', moderation_status: 'hidden' as const, moderation_reason: 'safety' as const },
  ];
  const summary = summarizeFeedback(feedback, questions);

  it('counts every response received and reports hidden ones apart', () => {
    expect(summary.responses_received).toBe(7);
    expect(summary.responses_counted).toBe(5);
    expect(summary.responses_hidden).toBe(2);
    expect(summary.hidden_by_reason).toEqual({ spam: 1, pii: 1, safety: 0 });
  });

  it('leaves hidden responses out of the support split, whichever side they took', () => {
    expect(summary.support).toEqual({ support: 2, neutral: 1, oppose: 1, no_answer: 1 });
  });

  it('leaves hidden comments out of the themes', () => {
    expect(summary.comments_counted).toBe(3);
    expect(summary.themes.reduce((total, bucket) => total + bucket.count, 0)).toBeGreaterThanOrEqual(2);
    expect(summary.themes.find((bucket) => bucket.key === 'cost')?.count).toBe(1);
  });

  it('counts questions by what the public can see', () => {
    expect(summary).toMatchObject({
      questions_received: 3,
      questions_hidden: 1,
      questions_answered: 1,
      questions_waiting: 1,
    });
  });

  it('computes whole-number percentages and survives an empty total', () => {
    expect(percentOf(2, 5)).toBe(40);
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(0, 0)).toBe(0);
  });
});

function record(overrides: Partial<CpraRecord> = {}): CpraRecord {
  return {
    record_type: 'comment',
    id: 'id-1',
    submitted_at: '2027-01-10T18:00:00+00:00',
    support_level: 'support',
    connection: 'parent_guardian',
    clarity: 'yes',
    original_text: 'Fix the roof.',
    moderation_status: 'visible',
    moderation_reason: null,
    moderation_note: null,
    moderated_at: null,
    moderated_by: null,
    staff_answer: null,
    answered_at: null,
    answered_by: null,
    ...overrides,
  };
}

describe('public records (CPRA) export', () => {
  it('starts with a byte-order mark and the header row, and ends each row with CRLF', () => {
    const csv = buildCpraCsv([record()]);
    expect(csv.startsWith(`\uFEFF${CPRA_CSV_COLUMNS.join(',')}\r\n`)).toBe(true);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(csv.split('\r\n')).toHaveLength(3);
  });

  it('has no column for the network-address hash or the page token', () => {
    expect(CPRA_CSV_COLUMNS.join(',')).not.toMatch(/ip|hash|token/i);
  });

  it('includes the original text of a hidden submission with its reason', () => {
    const csv = buildCpraCsv([
      record({
        id: 'id-2',
        original_text: 'Call Jane at 555-0100',
        moderation_status: 'hidden',
        moderation_reason: 'pii',
        moderation_note: 'Phone number',
        moderated_by: 'admin@example.org',
      }),
    ]);
    expect(csv).toContain('Call Jane at 555-0100');
    expect(csv).toContain('hidden,pii,Phone number');
    expect(csv).toContain('admin@example.org');
  });

  it('orders rows by the time they were received', () => {
    const csv = buildCpraCsv([
      record({ id: 'late', submitted_at: '2027-01-12T00:00:00+00:00' }),
      record({ id: 'early', submitted_at: '2027-01-09T00:00:00+00:00', record_type: 'question' }),
    ]);
    expect(csv.indexOf('early')).toBeLessThan(csv.indexOf('late'));
  });

  it('quotes commas, quotes, and line breaks without changing the text', () => {
    expect(csvCell('He said "no", twice')).toBe('"He said ""no"", twice"');
    expect(csvCell('line one\nline two')).toBe('"line one\nline two"');
    expect(csvCell(' padded ')).toBe('" padded "');
    expect(csvCell(null)).toBe('');
  });

  it('guards text a spreadsheet would run as a formula', () => {
    expect(csvCell('=HYPERLINK("http://evil.example","click")')).toBe(
      '"\'=HYPERLINK(""http://evil.example"",""click"")"'
    );
    expect(csvCell('+1 for this')).toBe("'+1 for this");
    expect(csvCell('-1')).toBe("'-1");
    expect(csvCell('@everyone')).toBe("'@everyone");
  });
});

describe('public form schemas', () => {
  it('accepts a support level alone, a comment alone, or both', () => {
    expect(publicFeedbackSchema.safeParse({ support_level: 'support' }).success).toBe(true);
    expect(publicFeedbackSchema.safeParse({ comment: 'Fix the roof.' }).success).toBe(true);
    expect(
      publicFeedbackSchema.safeParse({ support_level: 'oppose', connection: 'neighbor', clarity: 'no', comment: 'No.' })
        .success
    ).toBe(true);
  });

  it('rejects an empty response, unknown answers, and unknown fields', () => {
    expect(publicFeedbackSchema.safeParse({}).success).toBe(false);
    expect(publicFeedbackSchema.safeParse({ comment: '   ' }).success).toBe(false);
    expect(publicFeedbackSchema.safeParse({ support_level: 'strongly_support' }).success).toBe(false);
    expect(publicFeedbackSchema.safeParse({ support_level: 'support', email: 'a@b.c' }).success).toBe(false);
    expect(publicFeedbackSchema.safeParse({ support_level: 'support', moderation_status: 'hidden' }).success).toBe(false);
  });

  it('rejects a comment over the length limit', () => {
    expect(publicFeedbackSchema.safeParse({ comment: 'a'.repeat(PUBLIC_COMMENT_MAX_LENGTH) }).success).toBe(true);
    expect(publicFeedbackSchema.safeParse({ comment: 'a'.repeat(PUBLIC_COMMENT_MAX_LENGTH + 1) }).success).toBe(false);
  });

  it('does not trim or rewrite the comment', () => {
    const parsed = publicFeedbackSchema.parse({ comment: '  Keep my spacing.\n' });
    expect(parsed.comment).toBe('  Keep my spacing.\n');
  });

  it('lets a filled honeypot through validation so it can be answered like a success', () => {
    const parsed = publicFeedbackSchema.safeParse({ [HONEYPOT_FIELD]: 'http://spam.example' });
    expect(parsed.success).toBe(true);
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: 'http://spam.example' })).toBe(true);
    expect(isHoneypotFilled({ [HONEYPOT_FIELD]: '' })).toBe(false);
    expect(isHoneypotFilled({})).toBe(false);
  });

  it('requires question text', () => {
    expect(publicQuestionSchema.safeParse({ question: 'When does work start?' }).success).toBe(true);
    expect(publicQuestionSchema.safeParse({ question: ' ' }).success).toBe(false);
    expect(publicQuestionSchema.safeParse({}).success).toBe(false);
  });
});

describe('staff schemas', () => {
  it('requires a reason to hide and allows only spam, personal information, or safety', () => {
    expect(moderationSchema.safeParse({ action: 'hide' }).success).toBe(false);
    expect(moderationSchema.safeParse({ action: 'hide', reason: 'disagree' }).success).toBe(false);
    expect(moderationSchema.safeParse({ action: 'hide', reason: 'off_topic' }).success).toBe(false);
    for (const reason of ['spam', 'pii', 'safety']) {
      expect(moderationSchema.safeParse({ action: 'hide', reason }).success).toBe(true);
    }
    expect(moderationSchema.safeParse({ action: 'restore' }).success).toBe(true);
  });

  it('has no way to send replacement text with a moderation action', () => {
    expect(
      moderationSchema.safeParse({ action: 'hide', reason: 'pii', comment_original: 'Rewritten' }).success
    ).toBe(false);
  });

  it('requires a description before a photo can be approved', () => {
    expect(photoAttestationSchema.safeParse({ attested: true, alt_text: null, caption: null }).success).toBe(false);
    expect(photoAttestationSchema.safeParse({ attested: true, alt_text: '  ', caption: null }).success).toBe(false);
    expect(photoAttestationSchema.safeParse({ attested: true, alt_text: 'Roof', caption: null }).success).toBe(true);
    expect(photoAttestationSchema.safeParse({ attested: false, alt_text: null, caption: null }).success).toBe(true);
  });

  it('rejects a closing time that is not after the opening time', () => {
    const content = { headline: null, summary: null, body: 'Facts.', tax_impact_note: null };
    expect(
      publicationContentSchema.safeParse({
        ...content,
        opens_at: '2027-02-01T00:00:00.000Z',
        closes_at: '2027-01-01T00:00:00.000Z',
      }).success
    ).toBe(false);
    expect(
      publicationContentSchema.safeParse({
        ...content,
        opens_at: '2027-01-01T00:00:00.000Z',
        closes_at: '2027-02-01T00:00:00.000Z',
      }).success
    ).toBe(true);
  });

  it('has no field for a computed tax amount, only the district text', () => {
    const parsed = publicationContentSchema.safeParse({
      headline: null,
      summary: null,
      body: null,
      tax_impact_note: null,
      opens_at: null,
      closes_at: null,
      tax_rate: 19,
    });
    expect(parsed.success).toBe(false);
  });

  it('requires text and the Education Code 7054 attestation to post What We Heard', () => {
    expect(whatWeHeardSchema.safeParse({ text: null, publish: false }).success).toBe(true);
    expect(whatWeHeardSchema.safeParse({ text: 'Summary', publish: false }).success).toBe(true);
    expect(whatWeHeardSchema.safeParse({ text: null, publish: true, attested: true }).success).toBe(false);
    expect(whatWeHeardSchema.safeParse({ text: 'Summary', publish: true }).success).toBe(false);
    expect(whatWeHeardSchema.safeParse({ text: 'Summary', publish: true, attested: true }).success).toBe(true);
  });
});
