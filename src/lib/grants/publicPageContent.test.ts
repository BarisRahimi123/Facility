import { describe, expect, it } from 'vitest';
import { lintAdvocacy } from './advocacyLint';
import { formatPacificDateTime, isoToPacificInput, pacificInputToIso } from './pacificTime';
import { assemblePublicProjectPage, type PublicPageSourceRows } from './publicPageAssembly';
import { consultPromise, informationalFooter } from './publicPageText';
import { generatePublicToken, hashPublicToken, isWellFormedPublicToken, publicPagePath } from './publicToken';
import {
  PublicPagePhases,
  isPublicPageAcceptingInput,
  isPublicPageVisible,
  resolvePublicPagePhase,
} from './publicationWindow';

const now = new Date('2027-02-01T20:00:00Z');
const earlier = '2027-01-15T20:00:00Z';
const later = '2027-03-01T20:00:00Z';

function lint(text: string) {
  return lintAdvocacy([{ key: 'body', label: 'Project story', text }]);
}

describe('lintAdvocacy (Education Code 7054 warning)', () => {
  it.each([
    'Vote Yes on Measure B this November.',
    'Help us Pass the Bond.',
    'Please vote for the school measure.',
    'We urge voters to support this.',
    'Yes on Measure K',
    'The district needs your vote.',
    'Our schools must pass this now.',
    'Support the bond for safer schools.',
  ])('flags "%s"', (text) => {
    expect(lint(text).length).toBeGreaterThan(0);
  });

  it.each([
    'The roof of Building C was installed in 1994 and leaks during rain.',
    'The board will vote on the project at its March meeting.',
    'If voters approve Measure B, it would fund this work. If they do not, the roof will be patched.',
    'Bond funds may only be spent on facilities.',
    'Students pass the library on the way to class.',
  ])('does not flag factual text: "%s"', (text) => {
    expect(lint(text)).toEqual([]);
  });

  it('reports the field, the phrase as written, and an excerpt', () => {
    const [finding] = lintAdvocacy([
      { key: 'headline', label: 'Headline', text: 'Lincoln roof: VOTE YES in June' },
      { key: 'body', label: 'Project story', text: 'The roof leaks.' },
    ]);
    expect(finding).toMatchObject({ field: 'headline', field_label: 'Headline', phrase: 'VOTE YES' });
    expect(finding.excerpt).toContain('VOTE YES in June');
  });

  it('ignores empty fields', () => {
    expect(lintAdvocacy([{ key: 'summary', label: 'Summary', text: null }])).toEqual([]);
    expect(lintAdvocacy([{ key: 'summary', label: 'Summary', text: '   ' }])).toEqual([]);
  });
});

describe('resolvePublicPagePhase', () => {
  it('keeps a draft unpublished whatever its window says', () => {
    const phase = resolvePublicPagePhase({ status: 'draft', opens_at: earlier, closes_at: later }, now);
    expect(phase).toBe(PublicPagePhases.NOT_PUBLISHED);
    expect(isPublicPageVisible(phase)).toBe(false);
  });

  it('holds a published page back until its opening time', () => {
    const phase = resolvePublicPagePhase({ status: 'published', opens_at: later, closes_at: null }, now);
    expect(phase).toBe(PublicPagePhases.SCHEDULED);
    expect(isPublicPageVisible(phase)).toBe(false);
    expect(isPublicPageAcceptingInput(phase)).toBe(false);
  });

  it('opens a published page inside its window', () => {
    const phase = resolvePublicPagePhase({ status: 'published', opens_at: earlier, closes_at: later }, now);
    expect(phase).toBe(PublicPagePhases.OPEN);
    expect(isPublicPageVisible(phase)).toBe(true);
    expect(isPublicPageAcceptingInput(phase)).toBe(true);
  });

  it('closes the forms at the closing time and keeps the page readable', () => {
    const phase = resolvePublicPagePhase(
      { status: 'published', opens_at: null, closes_at: now.toISOString() },
      now
    );
    expect(phase).toBe(PublicPagePhases.CLOSED);
    expect(isPublicPageVisible(phase)).toBe(true);
    expect(isPublicPageAcceptingInput(phase)).toBe(false);
  });

  it('treats a page closed by staff as closed even inside its window', () => {
    expect(resolvePublicPagePhase({ status: 'closed', opens_at: earlier, closes_at: later }, now)).toBe(
      PublicPagePhases.CLOSED
    );
  });
});

describe('Pacific time helpers', () => {
  it('reads a datetime-local value as Pacific standard time', () => {
    expect(pacificInputToIso('2027-01-15T17:00')).toBe('2027-01-16T01:00:00.000Z');
  });

  it('reads a datetime-local value as Pacific daylight time', () => {
    expect(pacificInputToIso('2027-07-15T17:00')).toBe('2027-07-16T00:00:00.000Z');
  });

  it('round-trips on both sides of a daylight-saving change', () => {
    for (const value of ['2027-03-13T23:30', '2027-03-14T03:30', '2027-11-06T23:30', '2027-11-07T12:00']) {
      expect(isoToPacificInput(pacificInputToIso(value))).toBe(value);
    }
  });

  it('returns null or empty for missing and malformed values', () => {
    expect(pacificInputToIso('')).toBeNull();
    expect(pacificInputToIso('tomorrow')).toBeNull();
    expect(isoToPacificInput(null)).toBe('');
    expect(isoToPacificInput('not a date')).toBe('');
    expect(formatPacificDateTime(null)).toBeNull();
  });

  it('formats with the zone name so the public knows which clock is meant', () => {
    expect(formatPacificDateTime('2027-01-16T01:00:00Z')).toBe('January 15, 2027 at 5:00 PM PST');
  });
});

describe('public tokens', () => {
  it('generates URL-safe tokens that pass the shape check and differ each time', () => {
    const first = generatePublicToken();
    const second = generatePublicToken();
    expect(first).not.toBe(second);
    expect(isWellFormedPublicToken(first)).toBe(true);
    expect(publicPagePath(first)).toBe(`/p/${first}`);
  });

  it('stores a SHA-256 hex digest, never the token', () => {
    const token = generatePublicToken();
    const hash = hashPublicToken(token);
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(hash).not.toContain(token);
    expect(hashPublicToken(token)).toBe(hash);
  });

  it.each(['', 'short', 'has spaces in it and is long enough to pass length', '../../etc/passwd-aaaaaaaaaaaaaaaaaaaaaa', 'a'.repeat(129)])(
    'rejects malformed token %j',
    (token) => {
      expect(isWellFormedPublicToken(token)).toBe(false);
    }
  );
});

function rows(overrides: Partial<PublicPageSourceRows> = {}): PublicPageSourceRows {
  return {
    publication: {
      status: 'published',
      opens_at: earlier,
      closes_at: later,
      headline: 'Lincoln Elementary roof replacement',
      summary: 'The roof of Building C is past its service life.',
      body: 'The roof was installed in 1994.',
      tax_impact_note: null,
      what_we_heard: null,
      what_we_heard_published_at: null,
    },
    project: { name: 'Lincoln Roof', project_type: 'modernization' },
    facility: { name: 'Lincoln Elementary', grade_span: 'K-5', enrollment: 412 },
    district: { name: 'Example Unified School District' },
    photos: [],
    questions: [],
    ...overrides,
  };
}

describe('assemblePublicProjectPage (the public allow-list)', () => {
  it('returns nothing for a draft or a page that has not opened', () => {
    expect(assemblePublicProjectPage(rows({ publication: { ...rows().publication, status: 'draft' } }), now)).toBeNull();
    expect(
      assemblePublicProjectPage(rows({ publication: { ...rows().publication, opens_at: later, closes_at: null } }), now)
    ).toBeNull();
  });

  it('exposes exactly the allow-listed keys', () => {
    const page = assemblePublicProjectPage(rows(), now);
    expect(page).not.toBeNull();
    expect(Object.keys(page ?? {}).sort()).toEqual(
      [
        'accepts_input',
        'body',
        'closes_at',
        'district_name',
        'headline',
        'opens_at',
        'photos',
        'project',
        'questions',
        'school',
        'summary',
        'tax_impact_note',
        'what_we_heard',
      ].sort()
    );
    expect(Object.keys(page?.school ?? {}).sort()).toEqual(['enrollment', 'grade_span', 'name']);
    expect(Object.keys(page?.project ?? {}).sort()).toEqual(['name', 'type_label']);
  });

  it('does not pass through extra columns, such as ids, cost, or hashes', () => {
    const source = rows() as unknown as Record<string, Record<string, unknown>>;
    source.publication.id = 'publication-id';
    source.publication.token_hash = 'secret-hash';
    source.publication.district_id = 'district-id';
    source.project.estimated_cost = 4_500_000;
    source.project.id = 'project-id';
    source.facility.free_reduced_pct = 71;

    const json = JSON.stringify(assemblePublicProjectPage(source as unknown as PublicPageSourceRows, now));
    for (const leaked of ['publication-id', 'secret-hash', 'district-id', '4500000', 'project-id', '71']) {
      expect(json).not.toContain(leaked);
    }
  });

  it('shows only photos with the FERPA attestation, a description, and a live file', () => {
    const page = assemblePublicProjectPage(
      rows({
        photos: [
          { image_url: 'https://cdn.example/roof.jpg', alt_text: 'Ponding water on the roof', title: 'Roof', public_safe_attested: true },
          { image_url: 'https://cdn.example/class.jpg', alt_text: 'Students in class', title: null, public_safe_attested: false },
          { image_url: 'https://cdn.example/hall.jpg', alt_text: '  ', title: null, public_safe_attested: true },
          { image_url: null, alt_text: 'Missing file', title: null, public_safe_attested: true },
        ],
      }),
      now
    );
    expect(page?.photos).toEqual([
      { url: 'https://cdn.example/roof.jpg', alt: 'Ponding water on the roof', caption: 'Roof' },
    ]);
  });

  it('shows only questions that are answered and not hidden, with the original wording', () => {
    const page = assemblePublicProjectPage(
      rows({
        questions: [
          { question_original: 'When does work start?', answer: 'Summer 2027.', answered_at: earlier, moderation_status: 'visible' },
          { question_original: 'Unanswered?', answer: null, answered_at: null, moderation_status: 'visible' },
          { question_original: 'Blank answer?', answer: '   ', answered_at: earlier, moderation_status: 'visible' },
          { question_original: 'Hidden but answered?', answer: 'Yes.', answered_at: earlier, moderation_status: 'hidden' },
        ],
      }),
      now
    );
    expect(page?.questions).toEqual([
      { question: 'When does work start?', answer: 'Summer 2027.', answered_at: earlier },
    ]);
  });

  it('shows What We Heard only once it is posted', () => {
    const draft = rows({ publication: { ...rows().publication, what_we_heard: 'Staff draft' } });
    expect(assemblePublicProjectPage(draft, now)?.what_we_heard).toBeNull();

    const posted = rows({
      publication: { ...rows().publication, what_we_heard: 'People asked about noise.', what_we_heard_published_at: earlier },
    });
    expect(assemblePublicProjectPage(posted, now)?.what_we_heard).toEqual({
      text: 'People asked about noise.',
      published_at: earlier,
    });
  });

  it('passes the district tax line through unchanged and never invents one', () => {
    expect(assemblePublicProjectPage(rows(), now)?.tax_impact_note).toBeNull();
    const withNote = rows({
      publication: { ...rows().publication, tax_impact_note: 'The district estimates $19 per $100,000 of assessed value.' },
    });
    expect(assemblePublicProjectPage(withNote, now)?.tax_impact_note).toBe(
      'The district estimates $19 per $100,000 of assessed value.'
    );
  });

  it('reports whole-school enrollment only as a whole number', () => {
    expect(assemblePublicProjectPage(rows({ facility: { name: 'Lincoln', grade_span: null, enrollment: '412' } }), now)?.school.enrollment).toBe(412);
    expect(assemblePublicProjectPage(rows({ facility: { name: 'Lincoln', grade_span: null, enrollment: 'n/a' } }), now)?.school.enrollment).toBeNull();
    expect(assemblePublicProjectPage(rows({ facility: null }), now)?.school).toEqual({ name: '', grade_span: null, enrollment: null });
  });

  it('keeps a closed page readable with the forms off', () => {
    const closed = rows({ publication: { ...rows().publication, status: 'closed' } });
    expect(assemblePublicProjectPage(closed, now)?.accepts_input).toBe(false);
    expect(assemblePublicProjectPage(rows(), now)?.accepts_input).toBe(true);
  });

  it('falls back to the project name when there is no headline', () => {
    const page = assemblePublicProjectPage(rows({ publication: { ...rows().publication, headline: ' ' } }), now);
    expect(page?.headline).toBe('Lincoln Roof');
  });
});

describe('fixed public wording', () => {
  it('names the district in the promise and the footer, with a fallback', () => {
    expect(consultPromise('Example USD')[0]).toContain('Example USD');
    expect(informationalFooter('')[0]).toContain('The school district');
  });

  it('keeps the fixed wording itself free of advocacy phrases', () => {
    const fixed = [...consultPromise('Example USD'), ...informationalFooter('Example USD')].join(' ');
    expect(lint(fixed)).toEqual([]);
  });
});
