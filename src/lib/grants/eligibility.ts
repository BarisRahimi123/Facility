// California School Facility Program readiness hints.
//
// Pure functions: no UI, no database, no clock unless the caller omits `asOf`.
// Every result is a readiness hint for district staff, not a determination and
// not legal advice. OPSC decides eligibility and funding.

import {
  CapitalProjectTypes,
  ConstructionTypes,
  FundingPaths,
  type CapitalProjectType,
  type ConstructionType,
  type FundingPath,
} from '@/types/grants';

// ---------------------------------------------------------------------------
// Shared date helpers
// ---------------------------------------------------------------------------

const ISO_DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})/;
const PACIFIC_DATE_FORMAT = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Los_Angeles',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Calendar date in California (YYYY-MM-DD). OPSC receives applications on Pacific time. */
export function pacificDate(asOf: Date): string {
  return PACIFIC_DATE_FORMAT.format(asOf);
}

function isoDateOf(value: string | null | undefined): string | null {
  if (!value) return null;
  const match = ISO_DATE_PATTERN.exec(value.trim());
  if (!match) return null;
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;
  return `${match[1]}-${match[2]}-${match[3]}`;
}

function yearOf(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value === 'number') return Number.isInteger(value) && value > 0 ? value : null;
  const match = /^\s*(\d{4})/.exec(value);
  return match ? Number(match[1]) : null;
}

function isFiniteNumber(value: number | null | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

// ---------------------------------------------------------------------------
// 1. Modernization eligibility per building (EC 17073.15)
// ---------------------------------------------------------------------------

export const MODERNIZATION_DISCLAIMER =
  'Readiness hint only. Official modernization eligibility is established with OPSC on Form SAB 50-03.';

export const ModEligibilityStatuses = {
  ELIGIBLE: 'eligible',
  NOT_YET_ELIGIBLE: 'not_yet_eligible',
  MISSING_DATA: 'missing_data',
} as const;
export type ModEligibilityStatus = typeof ModEligibilityStatuses[keyof typeof ModEligibilityStatuses];

export const ModEligibilityRules = {
  /** Permanent building: more than 25 years old. Age 25 is not enough. */
  PERMANENT_OVER_25: 'permanent_over_25',
  /** Portable or modular classroom: at least 20 years old. */
  PORTABLE_AT_LEAST_20: 'portable_at_least_20',
  /** School on a military installation with a federal matching grant: at least 10 years old. */
  MILITARY_AT_LEAST_10: 'military_at_least_10',
} as const;
export type ModEligibilityRule = typeof ModEligibilityRules[keyof typeof ModEligibilityRules];

export const ModReferenceSources = {
  LAST_MODERNIZATION_DATE: 'last_modernization_date',
  YEAR_BUILT: 'year_built',
  CONSTRUCTION_DATE: 'construction_date',
} as const;
export type ModReferenceSource = typeof ModReferenceSources[keyof typeof ModReferenceSources];

export type ModEligibilityMissingField = 'construction_type' | 'year_built';

const PERMANENT_AGE_EXCLUSIVE = 25;
const PORTABLE_AGE_INCLUSIVE = 20;
const MILITARY_AGE_INCLUSIVE = 10;
const SUPPLEMENTAL_HINT_AGE = 75;

export interface BuildingModEligibilityInput {
  construction_type?: ConstructionType | string | null;
  year_built?: number | string | null;
  construction_date?: string | null;
  last_modernization_date?: string | null;
  /** From the building's facility. */
  on_military_installation?: boolean | null;
}

export interface BuildingModEligibilityResult {
  status: ModEligibilityStatus;
  /** Fields staff must fill before a hint can be shown. Empty unless status is missing_data. */
  missing_fields: ModEligibilityMissingField[];
  rule: ModEligibilityRule | null;
  /** Year the age clock starts: last modernization, else year built, else construction date. */
  reference_year: number | null;
  reference_source: ModReferenceSource | null;
  /** Whole calendar years from reference_year to the as-of year. */
  age_years: number | null;
  threshold_years: number | null;
  /** First calendar year the building meets the threshold. */
  eligible_year: number | null;
  years_until_eligible: number | null;
  /** Years since original construction, ignoring later modernization. */
  original_age_years: number | null;
  /** Permanent building at least 75 years old: worth asking OPSC about the supplemental grant. */
  supplemental_75_year_hint: boolean;
  summary: string;
  notes: string[];
  disclaimer: string;
}

function normalizeConstructionType(value: string | null | undefined): ConstructionType | null {
  const normalized = value?.trim().toLowerCase();
  const known = Object.values(ConstructionTypes) as string[];
  return normalized && known.includes(normalized) ? (normalized as ConstructionType) : null;
}

interface ReferenceYear {
  year: number;
  source: ModReferenceSource;
}

function originalConstructionYear(input: BuildingModEligibilityInput): ReferenceYear | null {
  const yearBuilt = yearOf(input.year_built);
  if (yearBuilt !== null) return { year: yearBuilt, source: ModReferenceSources.YEAR_BUILT };
  const constructionYear = yearOf(isoDateOf(input.construction_date));
  if (constructionYear !== null) return { year: constructionYear, source: ModReferenceSources.CONSTRUCTION_DATE };
  return null;
}

function missingDataResult(
  missingFields: ModEligibilityMissingField[],
  reference: ReferenceYear | null
): BuildingModEligibilityResult {
  const labels = missingFields.map((field) =>
    field === 'construction_type'
      ? 'construction type (permanent, portable, or modular)'
      : 'a valid year built, construction date, or last modernization date'
  );
  return {
    status: ModEligibilityStatuses.MISSING_DATA,
    missing_fields: missingFields,
    rule: null,
    reference_year: reference?.year ?? null,
    reference_source: reference?.source ?? null,
    age_years: null,
    threshold_years: null,
    eligible_year: null,
    years_until_eligible: null,
    original_age_years: null,
    supplemental_75_year_hint: false,
    summary: `Add ${labels.join(' and ')} to see a modernization hint.`,
    notes: [],
    disclaimer: MODERNIZATION_DISCLAIMER,
  };
}

/**
 * Modernization age hint for one building under EC 17073.15.
 *
 * Age is counted in whole calendar years (as-of year minus reference year), so
 * a permanent building shows as eligible only once it is 26: the statute says
 * "more than 25 years old".
 */
export function computeBuildingModEligibility(
  input: BuildingModEligibilityInput,
  asOf: Date = new Date()
): BuildingModEligibilityResult {
  const asOfYear = Number(pacificDate(asOf).slice(0, 4));
  const constructionType = normalizeConstructionType(input.construction_type);
  const original = originalConstructionYear(input);
  const lastModernizationYear = yearOf(isoDateOf(input.last_modernization_date));
  const reference: ReferenceYear | null =
    lastModernizationYear !== null
      ? { year: lastModernizationYear, source: ModReferenceSources.LAST_MODERNIZATION_DATE }
      : original;

  const missingFields: ModEligibilityMissingField[] = [];
  if (!constructionType) missingFields.push('construction_type');
  // A reference year in the future is a data-entry error, not a young building.
  if (!reference || reference.year > asOfYear) missingFields.push('year_built');
  if (!constructionType || !reference || reference.year > asOfYear) {
    return missingDataResult(missingFields, reference);
  }

  const isMilitary = input.on_military_installation === true;
  const isPermanent = constructionType === ConstructionTypes.PERMANENT;
  const rule: ModEligibilityRule = isMilitary
    ? ModEligibilityRules.MILITARY_AT_LEAST_10
    : isPermanent
      ? ModEligibilityRules.PERMANENT_OVER_25
      : ModEligibilityRules.PORTABLE_AT_LEAST_20;
  const thresholdYears = isMilitary
    ? MILITARY_AGE_INCLUSIVE
    : isPermanent
      ? PERMANENT_AGE_EXCLUSIVE
      : PORTABLE_AGE_INCLUSIVE;
  const isExclusive = rule === ModEligibilityRules.PERMANENT_OVER_25;

  const ageYears = asOfYear - reference.year;
  const isEligible = isExclusive ? ageYears > thresholdYears : ageYears >= thresholdYears;
  const eligibleYear = reference.year + thresholdYears + (isExclusive ? 1 : 0);

  const originalAgeYears = original && original.year <= asOfYear ? asOfYear - original.year : null;
  const hasSupplementalHint =
    isPermanent && originalAgeYears !== null && originalAgeYears >= SUPPLEMENTAL_HINT_AGE;

  const thresholdText = isExclusive ? `more than ${thresholdYears} years` : `at least ${thresholdYears} years`;
  const clockText =
    reference.source === ModReferenceSources.LAST_MODERNIZATION_DATE
      ? `since the last modernization in ${reference.year}`
      : `since ${reference.year}`;

  const notes: string[] = [];
  if (reference.source === ModReferenceSources.LAST_MODERNIZATION_DATE) {
    notes.push('The age clock restarts at the previous modernization apportionment (EC 17073.15(a)).');
  }
  if (isMilitary) {
    notes.push(
      'The 10-year threshold applies only when the school also receives a federal facilities modernization grant that requires a local match (EC 17073.15(b)). Portables modernized under this rule must be replaced with permanent buildings.'
    );
  }
  if (hasSupplementalHint) {
    notes.push(
      `Built ${originalAgeYears} years ago. Ask OPSC about the supplemental grant for permanent buildings at least 75 years old.`
    );
  }

  return {
    status: isEligible ? ModEligibilityStatuses.ELIGIBLE : ModEligibilityStatuses.NOT_YET_ELIGIBLE,
    missing_fields: [],
    rule,
    reference_year: reference.year,
    reference_source: reference.source,
    age_years: ageYears,
    threshold_years: thresholdYears,
    eligible_year: eligibleYear,
    years_until_eligible: Math.max(0, eligibleYear - asOfYear),
    original_age_years: originalAgeYears,
    supplemental_75_year_hint: hasSupplementalHint,
    summary: isEligible
      ? `Likely age-eligible: ${ageYears} years ${clockText}; the threshold is ${thresholdText}.`
      : `Not yet age-eligible: ${ageYears} years ${clockText}; the threshold is ${thresholdText}. Expected in ${eligibleYear}.`,
    notes,
    disclaimer: MODERNIZATION_DISCLAIMER,
  };
}

// ---------------------------------------------------------------------------
// 2. Proposition 2 sliding-scale local match (EC 17070.59, 17072.30, 17074.16)
// ---------------------------------------------------------------------------

export const PROP2_DISCLAIMER =
  'Estimate only. OPSC computes the points and the final state and local shares when it processes the application.';

/** Districts at or below this enrollment may use the Small School District Program. */
export const SMALL_SCHOOL_DISTRICT_ENROLLMENT_MAX = 2500;
const SMALL_ENROLLMENT_POINTS_MAX = 200;

export interface MatchShare {
  state_pct: number;
  local_pct: number;
}

export type Prop2MissingField = 'gross_bonding_capacity' | 'total_enrollment' | 'lcff_upp_pct';

export interface Prop2MatchInput {
  /** District gross bonding capacity in dollars. */
  gross_bonding_capacity?: number | null;
  /** District total enrollment. */
  total_enrollment?: number | null;
  /** LCFF unduplicated pupil percentage, 0 to 100. */
  lcff_upp_pct?: number | null;
  /** Whether this project uses a project labor agreement. Unset counts as no. */
  uses_pla?: boolean | null;
  /** When set, `project_share` is filled for this type. */
  project_type?: CapitalProjectType | null;
}

export interface Prop2PointBreakdown {
  /** EC 17070.59(a): 1 to 4 points from gross bonding capacity per pupil. */
  bonding_capacity: number | null;
  /** EC 17070.59(b): 2 to 8 points from the unduplicated pupil percentage. */
  unduplicated_pupils: number | null;
  /** EC 17070.59(c): 2 points at 200 pupils or fewer. */
  small_enrollment: number | null;
  /** EC 17070.59(d): 2 points when the project uses a project labor agreement. */
  project_labor_agreement: number;
}

export interface Prop2MatchResult {
  status: 'computed' | 'missing_data';
  missing_fields: Prop2MissingField[];
  bonding_capacity_per_pupil: number | null;
  points: Prop2PointBreakdown;
  /** Null until every district input is present. */
  total_points: number | null;
  modernization: MatchShare | null;
  new_construction: MatchShare | null;
  /** The share for `project_type`, when that type has a sliding scale. */
  project_share: MatchShare | null;
  /** Enrollment of 2,500 or fewer. Badge only; the SAB 50-12 packet is out of scope. */
  small_school_district_program: boolean | null;
  disclaimer: string;
}

function bondingCapacityPoints(capacityPerPupil: number): number {
  if (capacityPerPupil < 10_000) return 4;
  if (capacityPerPupil < 20_000) return 3;
  if (capacityPerPupil < 55_000) return 2;
  return 1;
}

function unduplicatedPupilPoints(uppPct: number): number {
  if (uppPct >= 75) return 8;
  if (uppPct >= 50) return 6;
  if (uppPct >= 25) return 4;
  return 2;
}

/** State share for a point total: EC 17074.16(b) modernization, EC 17072.30(b) new construction. */
export function prop2ShareForPoints(
  totalPoints: number,
  projectType: Exclude<CapitalProjectType, 'other'>
): MatchShare {
  const baseStatePct = projectType === CapitalProjectTypes.MODERNIZATION ? 60 : 50;
  const bonusPct = totalPoints > 10 ? 5 : totalPoints >= 9 ? 3 : totalPoints >= 8 ? 2 : totalPoints >= 6 ? 1 : 0;
  const statePct = baseStatePct + bonusPct;
  return { state_pct: statePct, local_pct: 100 - statePct };
}

/**
 * Sliding-scale points and the resulting state / local split.
 * Modernization runs 60/40 to 65/35; new construction runs 50/50 to 55/45.
 */
export function computeProp2MatchShare(input: Prop2MatchInput): Prop2MatchResult {
  const hasCapacity = isFiniteNumber(input.gross_bonding_capacity) && input.gross_bonding_capacity >= 0;
  const hasEnrollment = isFiniteNumber(input.total_enrollment) && input.total_enrollment > 0;
  const hasUpp = isFiniteNumber(input.lcff_upp_pct) && input.lcff_upp_pct >= 0 && input.lcff_upp_pct <= 100;

  const missingFields: Prop2MissingField[] = [];
  if (!hasCapacity) missingFields.push('gross_bonding_capacity');
  if (!hasEnrollment) missingFields.push('total_enrollment');
  if (!hasUpp) missingFields.push('lcff_upp_pct');

  const enrollment = hasEnrollment ? (input.total_enrollment as number) : null;
  const capacityPerPupil =
    hasCapacity && enrollment !== null ? (input.gross_bonding_capacity as number) / enrollment : null;

  const points: Prop2PointBreakdown = {
    bonding_capacity: capacityPerPupil !== null ? bondingCapacityPoints(capacityPerPupil) : null,
    unduplicated_pupils: hasUpp ? unduplicatedPupilPoints(input.lcff_upp_pct as number) : null,
    small_enrollment: enrollment !== null ? (enrollment <= SMALL_ENROLLMENT_POINTS_MAX ? 2 : 0) : null,
    project_labor_agreement: input.uses_pla === true ? 2 : 0,
  };

  const isComplete =
    points.bonding_capacity !== null && points.unduplicated_pupils !== null && points.small_enrollment !== null;
  const totalPoints = isComplete
    ? (points.bonding_capacity as number) +
      (points.unduplicated_pupils as number) +
      (points.small_enrollment as number) +
      points.project_labor_agreement
    : null;

  const modernization =
    totalPoints !== null ? prop2ShareForPoints(totalPoints, CapitalProjectTypes.MODERNIZATION) : null;
  const newConstruction =
    totalPoints !== null ? prop2ShareForPoints(totalPoints, CapitalProjectTypes.NEW_CONSTRUCTION) : null;
  const projectShare =
    input.project_type === CapitalProjectTypes.MODERNIZATION
      ? modernization
      : input.project_type === CapitalProjectTypes.NEW_CONSTRUCTION
        ? newConstruction
        : null;

  return {
    status: totalPoints !== null ? 'computed' : 'missing_data',
    missing_fields: missingFields,
    bonding_capacity_per_pupil: capacityPerPupil,
    points,
    total_points: totalPoints,
    modernization,
    new_construction: newConstruction,
    project_share: projectShare,
    small_school_district_program: enrollment !== null ? enrollment <= SMALL_SCHOOL_DISTRICT_ENROLLMENT_MAX : null,
    disclaimer: PROP2_DISCLAIMER,
  };
}

// ---------------------------------------------------------------------------
// 3. School facility master plan banner (EC 17070.54, Form SAB 50-MP)
// ---------------------------------------------------------------------------

/** First day a full-grant application must include a board-approved Form SAB 50-MP. */
export const SAB_50_MP_REQUIRED_FROM = '2027-05-05';

export const MasterPlanRequirements = {
  /** Received on or before May 4, 2027: board resolution now, plan within 90 days of the processing notice. */
  BOARD_RESOLUTION: 'board_resolution',
  /** Received on or after May 5, 2027: board-approved SAB 50-MP with the SAB 50-04. */
  SAB_50_MP: 'sab_50_mp',
} as const;
export type MasterPlanRequirement = typeof MasterPlanRequirements[keyof typeof MasterPlanRequirements];

export interface MasterPlanBannerResult {
  requirement: MasterPlanRequirement;
  /** Whether the answer comes from the project's target date or from today's date. */
  basis: 'target_date' | 'current_date';
  /** True when the project has no usable target application date. */
  needs_target_date: boolean;
  target_application_date: string | null;
  required_from: string;
  headline: string;
  detail: string;
}

/**
 * Which master-plan document must accompany Form SAB 50-04.
 *
 * With no target date the answer follows today's date: before May 5, 2027 the
 * board-resolution path still applies, and from that date on only SAB 50-MP does.
 */
export function computeMasterPlanBanner(
  targetApplicationDate: string | null | undefined,
  asOf: Date = new Date()
): MasterPlanBannerResult {
  const targetDate = isoDateOf(targetApplicationDate);
  const decidingDate = targetDate ?? pacificDate(asOf);
  const requiresMasterPlanForm = decidingDate >= SAB_50_MP_REQUIRED_FROM;
  const needsTargetDate = targetDate === null;

  const base = {
    basis: targetDate ? ('target_date' as const) : ('current_date' as const),
    needs_target_date: needsTargetDate,
    target_application_date: targetDate,
    required_from: SAB_50_MP_REQUIRED_FROM,
  };

  if (requiresMasterPlanForm) {
    return {
      ...base,
      requirement: MasterPlanRequirements.SAB_50_MP,
      headline: 'Board-approved Form SAB 50-MP is required with Form SAB 50-04',
      detail: needsTargetDate
        ? 'Full-grant applications received on or after May 5, 2027 must include a board-approved school facility master plan (Form SAB 50-MP) submitted together with Form SAB 50-04. Set a target application date to confirm.'
        : 'Full-grant applications received on or after May 5, 2027 must include a board-approved school facility master plan (Form SAB 50-MP) submitted together with Form SAB 50-04.',
    };
  }

  return {
    ...base,
    requirement: MasterPlanRequirements.BOARD_RESOLUTION,
    headline: 'Board resolution acknowledging the master plan is required with Form SAB 50-04',
    detail: needsTargetDate
      ? 'Applications received on or before May 4, 2027 need a board resolution acknowledging the school facility master plan requirement; the plan is due within 90 days of the OPSC processing notice. Applications received on or after May 5, 2027 need Form SAB 50-MP instead. Set a target application date to confirm which applies.'
      : 'Applications received on or before May 4, 2027 need a board resolution acknowledging the school facility master plan requirement. The plan itself is due within 90 days of the OPSC processing notice.',
  };
}

// ---------------------------------------------------------------------------
// 4. Packet readiness score (0 to 100)
// ---------------------------------------------------------------------------

export const READINESS_WEIGHTS = {
  source_fields: 35,
  exhibits: 35,
  local_match: 15,
  community_engagement: 15,
} as const;

export type ReadinessComponentKey = keyof typeof READINESS_WEIGHTS;

export interface ReadinessCheck {
  key: string;
  label: string;
  is_complete: boolean;
}

export interface PacketReadinessInput {
  funding_path: FundingPath | null | undefined;
  /** Source fields the template requires, each marked complete or not. */
  required_fields: ReadinessCheck[];
  /** Exhibits the template requires, each marked complete or not. */
  required_exhibits: ReadinessCheck[];
  has_local_match: boolean;
  has_financial_hardship: boolean;
  /** Only counted when the funding path is bond or both. */
  has_community_engagement: boolean;
}

export interface ReadinessComponent {
  key: ReadinessComponentKey;
  label: string;
  /** Points this component can contribute for this packet. 0 when it does not apply. */
  weight: number;
  completed: number;
  total: number;
  /** Unrounded points earned. */
  earned: number;
}

export interface PacketReadinessResult {
  /** Whole number from 0 to 100. */
  score: number;
  components: ReadinessComponent[];
  missing_fields: ReadinessCheck[];
  missing_exhibits: ReadinessCheck[];
  /** False for grant-only projects; its 15 points move to exhibits. */
  community_engagement_applies: boolean;
}

function completedCount(checks: ReadinessCheck[]): number {
  return checks.filter((check) => check.is_complete).length;
}

// An empty requirement list earns nothing: a packet with no template wired up
// must not look ready.
function earnedPoints(weight: number, completed: number, total: number): number {
  return total > 0 ? (weight * completed) / total : 0;
}

/**
 * Readiness score: 35% source fields, 35% exhibits, 15% local match or
 * financial hardship, 15% community engagement for bond-funded projects.
 * Grant-only projects move the engagement weight to exhibits (50%).
 */
export function computePacketReadiness(input: PacketReadinessInput): PacketReadinessResult {
  const engagementApplies =
    input.funding_path === FundingPaths.BOND || input.funding_path === FundingPaths.BOTH;
  const exhibitWeight =
    READINESS_WEIGHTS.exhibits + (engagementApplies ? 0 : READINESS_WEIGHTS.community_engagement);
  const engagementWeight = engagementApplies ? READINESS_WEIGHTS.community_engagement : 0;

  const fieldsCompleted = completedCount(input.required_fields);
  const exhibitsCompleted = completedCount(input.required_exhibits);
  const hasMatch = input.has_local_match || input.has_financial_hardship;
  const hasEngagement = engagementApplies && input.has_community_engagement;

  const components: ReadinessComponent[] = [
    {
      key: 'source_fields',
      label: 'Required source fields',
      weight: READINESS_WEIGHTS.source_fields,
      completed: fieldsCompleted,
      total: input.required_fields.length,
      earned: earnedPoints(READINESS_WEIGHTS.source_fields, fieldsCompleted, input.required_fields.length),
    },
    {
      key: 'exhibits',
      label: 'Required exhibits',
      weight: exhibitWeight,
      completed: exhibitsCompleted,
      total: input.required_exhibits.length,
      earned: earnedPoints(exhibitWeight, exhibitsCompleted, input.required_exhibits.length),
    },
    {
      key: 'local_match',
      label: 'Local match or financial hardship',
      weight: READINESS_WEIGHTS.local_match,
      completed: hasMatch ? 1 : 0,
      total: 1,
      earned: hasMatch ? READINESS_WEIGHTS.local_match : 0,
    },
    {
      key: 'community_engagement',
      label: 'Community engagement',
      weight: engagementWeight,
      completed: hasEngagement ? 1 : 0,
      total: engagementApplies ? 1 : 0,
      earned: hasEngagement ? engagementWeight : 0,
    },
  ];

  const total = components.reduce((sum, component) => sum + component.earned, 0);

  return {
    score: Math.min(100, Math.max(0, Math.round(total))),
    components,
    missing_fields: input.required_fields.filter((check) => !check.is_complete),
    missing_exhibits: input.required_exhibits.filter((check) => !check.is_complete),
    community_engagement_applies: engagementApplies,
  };
}
