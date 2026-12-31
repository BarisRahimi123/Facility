// Advocacy phrase check for public project pages.
//
// California Education Code 7054 bars a district from using public resources
// to urge support for or opposition to a ballot measure or candidate. A public
// page may inform; it may not campaign. This check looks for wording that reads
// as campaigning and warns the author. It never blocks publishing: the staff
// member's attestation is the control, and a phrase list cannot judge context.
//
// Pure: no I/O. Runs in the browser while typing and on the server at publish.

export interface AdvocacyLintField {
  key: string;
  /** Name of the field as staff see it, for example "Headline". */
  label: string;
  text: string | null | undefined;
}

export interface AdvocacyFinding {
  field: string;
  field_label: string;
  /** The words that matched, as written. */
  phrase: string;
  /** The match with a little text around it. */
  excerpt: string;
}

const MEASURE = '(?:bond|measure|proposition|prop\\.?|parcel tax|tax|levy|initiative)';

const ADVOCACY_PATTERNS: RegExp[] = [
  // "vote for or against" and "vote yes or no" name both sides, so they are left alone.
  /\bvote\s+(?:yes|no|for|against)\b(?!\s+or\s+(?:yes|no|for|against)\b)/gi,
  new RegExp(`\\b(?:yes|no)\\s+on\\s+(?:the\\s+)?${MEASURE}\\b`, 'gi'),
  new RegExp(`\\bpass\\s+(?:the|this|our)\\s+(?:school\\s+)?${MEASURE}\\b`, 'gi'),
  new RegExp(
    `\\b(?:support|oppose|approve|reject|defeat|endorse|back)\\s+(?:the|this|our)\\s+(?:school\\s+)?${MEASURE}\\b`,
    'gi'
  ),
  /\b(?:urge|encourage|ask|call on)\s+(?:you|voters|residents|families|parents|everyone|the community)\s+to\s+(?:vote|support|oppose|approve|reject)\b/gi,
  /\b(?:we|the district|our schools?)\s+(?:needs?|counts? on|depends? on)\s+your\s+(?:vote|support)\b/gi,
  /\bcast\s+your\s+(?:vote|ballot)\s+(?:for|against|in favor)\b/gi,
  /\b(?:must|need to|have to)\s+pass\b/gi,
  /\bget\s+out\s+the\s+vote\b/gi,
  /\bjoin\s+(?:the|our)\s+campaign\b/gi,
];

const EXCERPT_RADIUS = 40;

function excerptAround(text: string, start: number, end: number): string {
  const from = Math.max(0, start - EXCERPT_RADIUS);
  const to = Math.min(text.length, end + EXCERPT_RADIUS);
  const body = text.slice(from, to).replace(/\s+/g, ' ').trim();
  return `${from > 0 ? '…' : ''}${body}${to < text.length ? '…' : ''}`;
}

/** Finds wording that reads as urging a vote. Returns one finding per match, in reading order per field. */
export function lintAdvocacy(fields: AdvocacyLintField[]): AdvocacyFinding[] {
  const findings: AdvocacyFinding[] = [];

  for (const field of fields) {
    const text = field.text ?? '';
    if (text.trim() === '') continue;

    const matches: { start: number; end: number; phrase: string }[] = [];
    for (const pattern of ADVOCACY_PATTERNS) {
      pattern.lastIndex = 0;
      for (const match of text.matchAll(pattern)) {
        const start = match.index ?? 0;
        matches.push({ start, end: start + match[0].length, phrase: match[0] });
      }
    }

    matches.sort((a, b) => a.start - b.start || b.end - a.end);
    let coveredUntil = -1;
    for (const match of matches) {
      // Two patterns can hit the same words. Report the span once.
      if (match.start < coveredUntil) continue;
      coveredUntil = match.end;
      findings.push({
        field: field.key,
        field_label: field.label,
        phrase: match.phrase.replace(/\s+/g, ' '),
        excerpt: excerptAround(text, match.start, match.end),
      });
    }
  }

  return findings;
}
