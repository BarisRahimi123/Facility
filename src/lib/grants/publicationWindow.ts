// Where a project's public page stands right now.
//
// Pure: no I/O. The same rule is applied by the public page, the public API,
// the staff workspace, and (for intake) the SQL function
// submit_project_public_input.

import { PublicationStatuses, type PublicationStatus } from '@/types/grants';

export const PublicPagePhases = {
  /** Draft. The link answers "not available". */
  NOT_PUBLISHED: 'not_published',
  /** Published, but the opening time has not arrived. The link answers "not available". */
  SCHEDULED: 'scheduled',
  /** Visible and accepting comments and questions. */
  OPEN: 'open',
  /** Visible, read-only. Closed by staff or past the closing time. */
  CLOSED: 'closed',
} as const;
export type PublicPagePhase = typeof PublicPagePhases[keyof typeof PublicPagePhases];

export const PUBLIC_PAGE_PHASE_LABELS: Record<PublicPagePhase, string> = {
  [PublicPagePhases.NOT_PUBLISHED]: 'Not published',
  [PublicPagePhases.SCHEDULED]: 'Published, not open yet',
  [PublicPagePhases.OPEN]: 'Open for comment',
  [PublicPagePhases.CLOSED]: 'Comment period closed',
};

/** What the public sees in each phase, in a sentence for staff. */
export const PUBLIC_PAGE_PHASE_DESCRIPTIONS: Record<PublicPagePhase, string> = {
  [PublicPagePhases.NOT_PUBLISHED]:
    'Nothing about this project is visible outside the district. The public link shows "This page is not available".',
  [PublicPagePhases.SCHEDULED]:
    'The page is published, but its opening time has not arrived. Until then the public link shows "This page is not available".',
  [PublicPagePhases.OPEN]:
    'Anyone with the link can read the page and send comments and questions. No login is needed.',
  [PublicPagePhases.CLOSED]:
    'Anyone with the link can still read the page. The comment and question forms are removed.',
};

export interface PublicationWindow {
  status: PublicationStatus;
  opens_at: string | null;
  closes_at: string | null;
}

function toMillis(value: string | null): number | null {
  if (!value) return null;
  const millis = new Date(value).getTime();
  return Number.isNaN(millis) ? null : millis;
}

export function resolvePublicPagePhase(publication: PublicationWindow, now: Date = new Date()): PublicPagePhase {
  if (publication.status === PublicationStatuses.DRAFT) return PublicPagePhases.NOT_PUBLISHED;
  if (publication.status === PublicationStatuses.CLOSED) return PublicPagePhases.CLOSED;

  const nowMillis = now.getTime();
  const opens = toMillis(publication.opens_at);
  const closes = toMillis(publication.closes_at);
  if (opens !== null && nowMillis < opens) return PublicPagePhases.SCHEDULED;
  if (closes !== null && nowMillis >= closes) return PublicPagePhases.CLOSED;
  return PublicPagePhases.OPEN;
}

/** The public can read the page. */
export function isPublicPageVisible(phase: PublicPagePhase): boolean {
  return phase === PublicPagePhases.OPEN || phase === PublicPagePhases.CLOSED;
}

/** The public can send comments and questions. */
export function isPublicPageAcceptingInput(phase: PublicPagePhase): boolean {
  return phase === PublicPagePhases.OPEN;
}
