// Validation and form mapping for the statutory inventory columns that the
// facility and building editors fill in (EC 17070.54(d), EC 17073.15).
//
// Kept out of the 'use server' file so the edit modals can reuse it.
// Form state is strings, because that is what inputs hold; `*InputFromForm`
// turns it into the typed payload the server action validates.

import { z } from 'zod';
import {
  ConstructionTypes,
  DsaCloseoutStatuses,
  FitRatings,
  type ClassroomLoadingBreakdown,
  type ConstructionType,
  type DsaCloseoutStatus,
  type FitRating,
} from '@/types/grants';

function valuesOf<T extends string>(map: Record<string, T>): [T, ...T[]] {
  return Object.values(map) as [T, ...T[]];
}

const optionalText = (max: number) => z.string().trim().max(max).nullable();
const optionalCount = z
  .number({ invalid_type_error: 'Enter a whole number' })
  .int('Enter a whole number')
  .min(0, 'Cannot be negative')
  .max(10_000_000, 'Enter a number up to 10,000,000')
  .nullable();
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Enter a real calendar date');

export const facilityGrantDataSchema = z
  .object({
    cds_school_code: optionalText(20),
    grade_span: optionalText(40),
    enrollment: optionalCount,
    pupil_capacity: optionalCount,
    enrollment_5yr_projection: optionalCount,
    has_cafeteria_mpr: z.boolean().nullable(),
    has_library: z.boolean().nullable(),
    has_gymnasium: z.boolean().nullable(),
    on_military_installation: z.boolean(),
    fit_score: z
      .number({ invalid_type_error: 'Enter a number from 0 to 100' })
      .min(0, 'Enter a number from 0 to 100')
      .max(100, 'Enter a number from 0 to 100')
      .nullable(),
    fit_inspection_date: isoDate.nullable(),
    fit_rating: z.enum(valuesOf(FitRatings)).nullable(),
    lcap_priority1_narrative: optionalText(20_000),
    deferred_maintenance_certified_at: z.string().datetime({ offset: true }).nullable(),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type FacilityGrantDataInput = z.input<typeof facilityGrantDataSchema>;

const classroomCount = z
  .number({ invalid_type_error: 'Enter a whole number' })
  .int('Enter a whole number')
  .min(0, 'Cannot be negative')
  .max(10_000, 'Enter a number up to 10,000')
  .optional();

export const buildingGrantDataSchema = z
  .object({
    construction_type: z.enum(valuesOf(ConstructionTypes)).nullable(),
    is_instructional: z.boolean().nullable(),
    last_modernization_date: isoDate.nullable(),
    last_modernization_opsc_app: optionalText(100),
    dsa_closeout_status: z.enum(valuesOf(DsaCloseoutStatuses)).nullable(),
    dsa_certification_date: isoDate.nullable(),
    loaded_classroom_count: optionalCount,
    classroom_loading_breakdown: z
      .object({
        k_6: classroomCount,
        grades_7_8: classroomCount,
        grades_9_12: classroomCount,
        non_severe_sdc: classroomCount,
        severe_sdc: classroomCount,
      })
      .strict()
      .nullable(),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type BuildingGrantDataInput = z.input<typeof buildingGrantDataSchema>;

// ---------------------------------------------------------------------------
// Form state
// ---------------------------------------------------------------------------

/** Select value for a nullable boolean. Select items cannot use an empty string. */
export const TriStates = {
  UNKNOWN: 'unknown',
  YES: 'yes',
  NO: 'no',
} as const;
export type TriState = typeof TriStates[keyof typeof TriStates];

/** Select value that stands for "no value recorded". */
export const NOT_RECORDED = 'not_recorded';

export interface FacilityGrantForm {
  cds_school_code: string;
  grade_span: string;
  enrollment: string;
  pupil_capacity: string;
  enrollment_5yr_projection: string;
  has_cafeteria_mpr: TriState;
  has_library: TriState;
  has_gymnasium: TriState;
  on_military_installation: boolean;
  fit_score: string;
  fit_inspection_date: string;
  fit_rating: FitRating | typeof NOT_RECORDED;
  lcap_priority1_narrative: string;
  /** Calendar date (YYYY-MM-DD) of the certification. */
  deferred_maintenance_certified_on: string;
}

export const CLASSROOM_LOADING_KEYS = [
  'k_6',
  'grades_7_8',
  'grades_9_12',
  'non_severe_sdc',
  'severe_sdc',
] as const;
export type ClassroomLoadingKey = typeof CLASSROOM_LOADING_KEYS[number];

export const CLASSROOM_LOADING_LABELS: Record<ClassroomLoadingKey, string> = {
  k_6: 'Grades K-6',
  grades_7_8: 'Grades 7-8',
  grades_9_12: 'Grades 9-12',
  non_severe_sdc: 'Non-severe SDC',
  severe_sdc: 'Severe SDC',
};

export interface BuildingGrantForm {
  construction_type: ConstructionType | typeof NOT_RECORDED;
  is_instructional: TriState;
  last_modernization_date: string;
  last_modernization_opsc_app: string;
  dsa_closeout_status: DsaCloseoutStatus | typeof NOT_RECORDED;
  dsa_certification_date: string;
  loaded_classroom_count: string;
  classroom_loading: Record<ClassroomLoadingKey, string>;
}

interface SourceRow {
  [column: string]: unknown;
}

function formText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  return '';
}

function formDate(value: unknown): string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : '';
}

function formTriState(value: unknown): TriState {
  if (value === true) return TriStates.YES;
  if (value === false) return TriStates.NO;
  return TriStates.UNKNOWN;
}

function formChoice<T extends string>(value: unknown, allowed: readonly T[]): T | typeof NOT_RECORDED {
  return allowed.includes(value as T) ? (value as T) : NOT_RECORDED;
}

function textOrNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** Blank is null. Anything else must parse, so a typo is reported instead of silently dropped. */
function numberOrNull(value: string): number | null {
  const trimmed = value.trim().replace(/,/g, '');
  if (trimmed === '') return null;
  return Number(trimmed);
}

function triStateValue(value: TriState): boolean | null {
  if (value === TriStates.YES) return true;
  if (value === TriStates.NO) return false;
  return null;
}

export function facilityGrantFormFromRow(row: SourceRow): FacilityGrantForm {
  return {
    cds_school_code: formText(row.cds_school_code),
    grade_span: formText(row.grade_span),
    enrollment: formText(row.enrollment),
    pupil_capacity: formText(row.pupil_capacity),
    enrollment_5yr_projection: formText(row.enrollment_5yr_projection),
    has_cafeteria_mpr: formTriState(row.has_cafeteria_mpr),
    has_library: formTriState(row.has_library),
    has_gymnasium: formTriState(row.has_gymnasium),
    on_military_installation: row.on_military_installation === true,
    fit_score: formText(row.fit_score),
    fit_inspection_date: formDate(row.fit_inspection_date),
    fit_rating: formChoice(row.fit_rating, Object.values(FitRatings)),
    lcap_priority1_narrative: formText(row.lcap_priority1_narrative),
    deferred_maintenance_certified_on: formDate(row.deferred_maintenance_certified_at),
  };
}

export function facilityGrantInputFromForm(form: FacilityGrantForm): FacilityGrantDataInput {
  const certifiedOn = textOrNull(form.deferred_maintenance_certified_on);
  return {
    cds_school_code: textOrNull(form.cds_school_code),
    grade_span: textOrNull(form.grade_span),
    enrollment: numberOrNull(form.enrollment),
    pupil_capacity: numberOrNull(form.pupil_capacity),
    enrollment_5yr_projection: numberOrNull(form.enrollment_5yr_projection),
    has_cafeteria_mpr: triStateValue(form.has_cafeteria_mpr),
    has_library: triStateValue(form.has_library),
    has_gymnasium: triStateValue(form.has_gymnasium),
    on_military_installation: form.on_military_installation,
    fit_score: numberOrNull(form.fit_score),
    fit_inspection_date: textOrNull(form.fit_inspection_date),
    fit_rating: form.fit_rating === NOT_RECORDED ? null : form.fit_rating,
    lcap_priority1_narrative: textOrNull(form.lcap_priority1_narrative),
    // Stored at midday UTC so the calendar date reads the same in every US time zone.
    deferred_maintenance_certified_at: certifiedOn ? `${certifiedOn}T12:00:00.000Z` : null,
  };
}

export function buildingGrantFormFromRow(row: SourceRow): BuildingGrantForm {
  const breakdown =
    row.classroom_loading_breakdown !== null &&
    typeof row.classroom_loading_breakdown === 'object' &&
    !Array.isArray(row.classroom_loading_breakdown)
      ? (row.classroom_loading_breakdown as Record<string, unknown>)
      : {};
  return {
    construction_type: formChoice(row.construction_type, Object.values(ConstructionTypes)),
    is_instructional: formTriState(row.is_instructional),
    last_modernization_date: formDate(row.last_modernization_date),
    last_modernization_opsc_app: formText(row.last_modernization_opsc_app),
    dsa_closeout_status: formChoice(row.dsa_closeout_status, Object.values(DsaCloseoutStatuses)),
    dsa_certification_date: formDate(row.dsa_certification_date),
    loaded_classroom_count: formText(row.loaded_classroom_count),
    classroom_loading: {
      k_6: formText(breakdown.k_6),
      grades_7_8: formText(breakdown.grades_7_8),
      grades_9_12: formText(breakdown.grades_9_12),
      non_severe_sdc: formText(breakdown.non_severe_sdc),
      severe_sdc: formText(breakdown.severe_sdc),
    },
  };
}

export function buildingGrantInputFromForm(form: BuildingGrantForm): BuildingGrantDataInput {
  const breakdown: ClassroomLoadingBreakdown = {};
  for (const key of CLASSROOM_LOADING_KEYS) {
    const count = numberOrNull(form.classroom_loading[key]);
    if (count !== null) breakdown[key] = count;
  }
  return {
    construction_type: form.construction_type === NOT_RECORDED ? null : form.construction_type,
    is_instructional: triStateValue(form.is_instructional),
    last_modernization_date: textOrNull(form.last_modernization_date),
    last_modernization_opsc_app: textOrNull(form.last_modernization_opsc_app),
    dsa_closeout_status: form.dsa_closeout_status === NOT_RECORDED ? null : form.dsa_closeout_status,
    dsa_certification_date: textOrNull(form.dsa_certification_date),
    loaded_classroom_count: numberOrNull(form.loaded_classroom_count),
    classroom_loading_breakdown: Object.keys(breakdown).length > 0 ? breakdown : null,
  };
}

/** Field names as the editors label them, for validation messages. */
export const GRANT_FIELD_LABELS: Record<string, string> = {
  cds_school_code: 'CDS school code',
  grade_span: 'Grade span',
  enrollment: 'Current enrollment',
  pupil_capacity: 'Pupil capacity',
  enrollment_5yr_projection: 'Enrollment projection, 5 years',
  has_cafeteria_mpr: 'Cafeteria or multipurpose room',
  has_library: 'Library',
  has_gymnasium: 'Gymnasium',
  on_military_installation: 'Military installation',
  fit_score: 'FIT score',
  fit_inspection_date: 'FIT inspection date',
  fit_rating: 'FIT rating',
  lcap_priority1_narrative: 'LCAP Priority 1 narrative',
  deferred_maintenance_certified_at: 'Deferred maintenance certified on',
  construction_type: 'Construction type',
  is_instructional: 'Used for instruction',
  last_modernization_date: 'Last modernization date',
  last_modernization_opsc_app: 'OPSC application number',
  dsa_closeout_status: 'DSA closeout status',
  dsa_certification_date: 'DSA certification date',
  loaded_classroom_count: 'Loaded classrooms',
  classroom_loading_breakdown: 'Classrooms by loading category',
};

/** First validation problem, named the way the form names the field. */
export function grantDataIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid input';
  const [field, subField] = issue.path;
  const label =
    typeof subField === 'string' && subField in CLASSROOM_LOADING_LABELS
      ? `Classrooms, ${CLASSROOM_LOADING_LABELS[subField as ClassroomLoadingKey]}`
      : GRANT_FIELD_LABELS[String(field)];
  return label ? `${label}: ${issue.message}` : issue.message;
}

function sameValue(a: unknown, b: unknown): boolean {
  if (typeof a === 'object' && a !== null && typeof b === 'object' && b !== null) {
    return JSON.stringify(a) === JSON.stringify(b);
  }
  // Object.is keeps an unparseable number (NaN) different from null, so it is sent and rejected.
  return Object.is(a, b);
}

/**
 * Keeps only the fields whose value differs. An edit then never rewrites, or
 * fails validation on, a field the person did not touch.
 */
export function changedFields<T extends object>(before: T, after: T): Partial<T> {
  const changed: Partial<T> = {};
  for (const key of Object.keys(after) as (keyof T)[]) {
    if (!sameValue(before[key], after[key])) changed[key] = after[key];
  }
  return changed;
}
