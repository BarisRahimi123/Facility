// Keyword theme buckets for public comments.
//
// A fixed word list, matched in process. No comment text leaves the server and
// no outside AI service is called. The buckets are a reading aid for staff, not
// a classification of record: a comment can land in several themes or in none,
// and the full text is always shown next to them.
//
// Pure: no I/O.

export interface FeedbackTheme {
  key: string;
  label: string;
  /** Lower-case words or phrases. A trailing "s" or "es" on the last word also matches. */
  keywords: string[];
}

export const FEEDBACK_THEMES: FeedbackTheme[] = [
  {
    key: 'safety',
    label: 'Safety and security',
    keywords: [
      'safe', 'safety', 'unsafe', 'security', 'secure', 'fence', 'fencing', 'gate', 'lock', 'camera',
      'lockdown', 'fire alarm', 'seismic', 'earthquake', 'asbestos', 'lead paint', 'lead pipe', 'mold',
      'hazard', 'emergency',
    ],
  },
  {
    key: 'cost',
    label: 'Cost and taxes',
    keywords: [
      'cost', 'tax', 'taxpayer', 'budget', 'afford', 'affordable', 'expensive', 'money', 'price',
      'bond', 'dollar', 'spending', 'funding', 'fund', 'grant', 'overrun',
    ],
  },
  {
    key: 'traffic',
    label: 'Traffic and parking',
    keywords: [
      'traffic', 'parking', 'drop-off', 'drop off', 'dropoff', 'pick-up', 'pick up', 'pickup', 'bus',
      'crosswalk', 'congestion', 'street', 'sidewalk', 'bike', 'speeding',
    ],
  },
  {
    key: 'learning_spaces',
    label: 'Classrooms and learning spaces',
    keywords: [
      'classroom', 'portable', 'library', 'lab', 'science', 'learning space', 'overcrowded',
      'overcrowding', 'crowded', 'capacity', 'class size', 'cafeteria', 'multipurpose', 'music room',
      'art room',
    ],
  },
  {
    key: 'climate',
    label: 'Heating, cooling, and air quality',
    keywords: [
      'heat', 'heating', 'heater', 'cooling', 'air conditioning', 'air conditioner', 'hvac',
      'ventilation', 'air quality', 'temperature', 'too hot', 'too cold', 'smoke',
    ],
  },
  {
    key: 'condition',
    label: 'Building condition and repairs',
    keywords: [
      'roof', 'leak', 'leaking', 'leaky', 'plumbing', 'restroom', 'bathroom', 'toilet', 'window',
      'paint', 'flooring', 'carpet', 'repair', 'aging', 'outdated', 'maintenance', 'electrical',
      'wiring', 'lighting', 'drinking fountain',
    ],
  },
  {
    key: 'accessibility',
    label: 'Accessibility',
    keywords: [
      'accessible', 'accessibility', 'ada', 'wheelchair', 'ramp', 'elevator', 'disability',
      'disabilities', 'mobility',
    ],
  },
  {
    key: 'outdoor',
    label: 'Athletics and outdoor areas',
    keywords: [
      'gym', 'gymnasium', 'field', 'playground', 'track', 'sport', 'athletic', 'athletics', 'stadium',
      'pool', 'shade', 'blacktop', 'garden', 'court',
    ],
  },
  {
    key: 'construction',
    label: 'Construction timing and disruption',
    keywords: [
      'timeline', 'schedule', 'construction', 'noise', 'noisy', 'dust', 'disruption', 'disrupt',
      'delay', 'how long', 'when will', 'relocate', 'relocation', 'phase', 'phasing',
    ],
  },
  {
    key: 'technology',
    label: 'Technology',
    keywords: ['technology', 'wifi', 'wi-fi', 'internet', 'computer', 'device', 'network', 'outlet'],
  },
  {
    key: 'process',
    label: 'Process and communication',
    keywords: [
      'transparent', 'transparency', 'communication', 'communicate', 'informed', 'notice', 'notified',
      'meeting', 'survey', 'input', 'accountability', 'oversight',
    ],
  },
];

export const UNTHEMED_KEY = 'unthemed';
export const UNTHEMED_LABEL = 'No keyword theme';

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const THEME_MATCHERS = FEEDBACK_THEMES.map((theme) => ({
  key: theme.key,
  pattern: new RegExp(
    `(?<![a-z0-9])(?:${theme.keywords
      .map((keyword) => escapeRegExp(keyword).replace(/\\?\s+/g, '\\s+'))
      .join('|')})(?:s|es)?(?![a-z0-9])`,
    'i'
  ),
}));

/** Keys of every theme whose word list matches the comment. Empty for blank text. */
export function themesForComment(comment: string | null | undefined): string[] {
  const text = comment ?? '';
  if (text.trim() === '') return [];
  return THEME_MATCHERS.filter((matcher) => matcher.pattern.test(text)).map((matcher) => matcher.key);
}

export interface ThemeBucket {
  key: string;
  label: string;
  count: number;
}

export interface ThemedComment {
  comment: string | null | undefined;
}

/**
 * Counts comments per theme, largest first, then the comments no word list
 * matched. Rows without comment text are not counted anywhere.
 */
export function bucketFeedbackThemes(items: ThemedComment[]): ThemeBucket[] {
  const counts = new Map<string, number>();
  let unthemed = 0;

  for (const item of items) {
    if ((item.comment ?? '').trim() === '') continue;
    const keys = themesForComment(item.comment);
    if (keys.length === 0) unthemed += 1;
    for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const buckets = FEEDBACK_THEMES.filter((theme) => (counts.get(theme.key) ?? 0) > 0)
    .map((theme) => ({ key: theme.key, label: theme.label, count: counts.get(theme.key) ?? 0 }))
    .sort((a, b) => b.count - a.count);

  if (unthemed > 0) buckets.push({ key: UNTHEMED_KEY, label: UNTHEMED_LABEL, count: unthemed });
  return buckets;
}

export function themeLabel(key: string): string {
  if (key === UNTHEMED_KEY) return UNTHEMED_LABEL;
  return FEEDBACK_THEMES.find((theme) => theme.key === key)?.label ?? key;
}
