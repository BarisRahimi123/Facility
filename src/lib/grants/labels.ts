// Display text for the value lists in src/types/grants.ts.
// Shared by the projects list, the staff workspace, and the later packet and
// public-page sections. Pure data: safe to import from server or client code.

import {
  CapitalProjectStatuses,
  CapitalProjectTypes,
  ConstructionTypes,
  DsaCloseoutStatuses,
  ExhibitRoles,
  FitRatings,
  FundingPaths,
  ProjectLinkTypes,
  type CapitalProjectStatus,
  type CapitalProjectType,
  type ConstructionType,
  type DsaCloseoutStatus,
  type ExhibitRole,
  type FitRating,
  type FundingPath,
  type ProjectLinkType,
} from '@/types/grants';

export const PROJECT_TYPE_LABELS: Record<CapitalProjectType, string> = {
  [CapitalProjectTypes.MODERNIZATION]: 'Modernization',
  [CapitalProjectTypes.NEW_CONSTRUCTION]: 'New construction',
  [CapitalProjectTypes.OTHER]: 'Other',
};

export const PROJECT_STATUS_LABELS: Record<CapitalProjectStatus, string> = {
  [CapitalProjectStatuses.DRAFT]: 'Draft',
  [CapitalProjectStatuses.ACTIVE]: 'Active',
  [CapitalProjectStatuses.SUBMITTED]: 'Submitted',
  [CapitalProjectStatuses.ARCHIVED]: 'Archived',
};

export const FUNDING_PATH_LABELS: Record<FundingPath, string> = {
  [FundingPaths.GRANT]: 'Grant',
  [FundingPaths.BOND]: 'Local bond',
  [FundingPaths.BOTH]: 'Grant and local bond',
};

export const CONSTRUCTION_TYPE_LABELS: Record<ConstructionType, string> = {
  [ConstructionTypes.PERMANENT]: 'Permanent',
  [ConstructionTypes.PORTABLE]: 'Portable',
  [ConstructionTypes.MODULAR]: 'Modular',
};

export const DSA_CLOSEOUT_LABELS: Record<DsaCloseoutStatus, string> = {
  [DsaCloseoutStatuses.OPEN]: 'Open',
  [DsaCloseoutStatuses.CERTIFIED]: 'Certified',
  [DsaCloseoutStatuses.CLOSED_WITHOUT_CERTIFICATION]: 'Closed without certification',
  [DsaCloseoutStatuses.NOT_APPLICABLE]: 'Not applicable',
};

export const FIT_RATING_LABELS: Record<FitRating, string> = {
  [FitRatings.EXEMPLARY]: 'Exemplary',
  [FitRatings.GOOD]: 'Good',
  [FitRatings.FAIR]: 'Fair',
  [FitRatings.POOR]: 'Poor',
};

export const LINK_TYPE_LABELS: Record<ProjectLinkType, string> = {
  [ProjectLinkTypes.BUILDING]: 'Building',
  [ProjectLinkTypes.BUILDING_SYSTEM]: 'Building system',
  [ProjectLinkTypes.FACILITY_PHOTO]: 'Site photo',
  [ProjectLinkTypes.BUILDING_PHOTO]: 'Building photo',
  [ProjectLinkTypes.DOCUMENT]: 'Document',
  [ProjectLinkTypes.MAINTENANCE_TASK]: 'Work order',
  [ProjectLinkTypes.RENOVATION]: 'Renovation record',
};

export const EXHIBIT_ROLE_LABELS: Record<ExhibitRole, string> = {
  [ExhibitRoles.SCOPE]: 'In scope',
  [ExhibitRoles.DEFICIENCY_PHOTO]: 'Deficiency photo',
  [ExhibitRoles.CONDITION_EVIDENCE]: 'Condition evidence',
  [ExhibitRoles.WORK_ORDER]: 'Work order',
  [ExhibitRoles.COST_ESTIMATE]: 'Cost estimate',
  [ExhibitRoles.SITE_DIAGRAM]: 'Site diagram',
  [ExhibitRoles.BOARD_RESOLUTION]: 'Board resolution',
  [ExhibitRoles.MATCH_LETTER]: 'Match letter',
  [ExhibitRoles.OTHER]: 'Other exhibit',
};

/** Exhibit roles staff can pick for each kind of source row, most likely first. */
export const EXHIBIT_ROLES_BY_LINK_TYPE: Record<ProjectLinkType, ExhibitRole[]> = {
  [ProjectLinkTypes.BUILDING]: [ExhibitRoles.SCOPE],
  [ProjectLinkTypes.BUILDING_SYSTEM]: [ExhibitRoles.CONDITION_EVIDENCE],
  [ProjectLinkTypes.FACILITY_PHOTO]: [ExhibitRoles.DEFICIENCY_PHOTO, ExhibitRoles.SITE_DIAGRAM, ExhibitRoles.OTHER],
  [ProjectLinkTypes.BUILDING_PHOTO]: [ExhibitRoles.DEFICIENCY_PHOTO, ExhibitRoles.SITE_DIAGRAM, ExhibitRoles.OTHER],
  [ProjectLinkTypes.DOCUMENT]: [
    ExhibitRoles.COST_ESTIMATE,
    ExhibitRoles.SITE_DIAGRAM,
    ExhibitRoles.BOARD_RESOLUTION,
    ExhibitRoles.MATCH_LETTER,
    ExhibitRoles.CONDITION_EVIDENCE,
    ExhibitRoles.OTHER,
  ],
  [ProjectLinkTypes.MAINTENANCE_TASK]: [ExhibitRoles.WORK_ORDER, ExhibitRoles.CONDITION_EVIDENCE],
  [ProjectLinkTypes.RENOVATION]: [ExhibitRoles.CONDITION_EVIDENCE, ExhibitRoles.OTHER],
};

const dollarFormat = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  maximumFractionDigits: 0,
});

const calendarDateFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'UTC',
});

// Timestamps are shown as the California calendar date, matching the eligibility engine.
const pacificDateFormat = new Intl.DateTimeFormat('en-US', {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
  timeZone: 'America/Los_Angeles',
});

// PostgREST can return NUMERIC columns as strings.
export function formatDollars(value: number | string | null | undefined): string | null {
  if (value === null || value === undefined || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? dollarFormat.format(amount) : null;
}

/**
 * Formats a `YYYY-MM-DD` date as that calendar day, and an ISO timestamp as the
 * day it fell on in California. The time zone is fixed, so server and browser
 * render the same text.
 */
export function formatCalendarDate(value: string | null | undefined): string | null {
  if (!value) return null;
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(value);
  const parsed = new Date(isDateOnly ? `${value}T00:00:00Z` : value);
  if (Number.isNaN(parsed.getTime())) return null;
  return (isDateOnly ? calendarDateFormat : pacificDateFormat).format(parsed);
}
