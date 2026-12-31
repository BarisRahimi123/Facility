import { z } from 'zod';
import {
  CapitalProjectStatuses,
  CapitalProjectTypes,
  ExhibitRoles,
  FundingPaths,
  GrantPacketStatuses,
  GrantTemplateKeys,
  ProjectLinkTypes,
  type CapitalProject,
  type CapitalProjectLink,
  type DistrictFundingProfile,
  type GrantPacket,
} from '@/types/grants';

// Input validation and result shapes for src/app/actions/capital-projects.ts.
// Kept out of the 'use server' file so client forms can reuse the schemas.

export interface ActionSuccess<T> {
  ok: true;
  data: T;
}

export interface ActionFailure {
  ok: false;
  error: string;
}

export type ActionResult<T> = ActionSuccess<T> | ActionFailure;

function valuesOf<T extends string>(map: Record<string, T>): [T, ...T[]] {
  return Object.values(map) as [T, ...T[]];
}

const uuid = z.string().uuid();
const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();
const optionalMoney = z.number().finite().min(0).max(999_999_999_999).nullable().optional();
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD')
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), 'Enter a real calendar date');

const projectFields = {
  name: z.string().trim().min(1, 'Give the project a name').max(200),
  project_type: z.enum(valuesOf(CapitalProjectTypes)),
  funding_path: z.enum(valuesOf(FundingPaths)),
  need_statement: optionalText(20_000),
  scope_summary: optionalText(20_000),
  estimated_total_cost: optionalMoney,
  local_match_amount: optionalMoney,
  local_match_source: optionalText(500),
  financial_hardship: z.boolean(),
  uses_pla: z.boolean().nullable(),
  target_application_date: isoDate.nullable(),
};

export const createCapitalProjectSchema = z
  .object({
    facility_id: uuid,
    name: projectFields.name,
    project_type: projectFields.project_type.optional(),
    funding_path: projectFields.funding_path.optional(),
    need_statement: projectFields.need_statement,
    scope_summary: projectFields.scope_summary,
    estimated_total_cost: projectFields.estimated_total_cost,
    local_match_amount: projectFields.local_match_amount,
    local_match_source: projectFields.local_match_source,
    financial_hardship: projectFields.financial_hardship.optional(),
    uses_pla: projectFields.uses_pla.optional(),
    target_application_date: projectFields.target_application_date.optional(),
  })
  .strict();
export type CreateCapitalProjectInput = z.input<typeof createCapitalProjectSchema>;

// district_id and facility_id are fixed at creation and are not accepted here.
export const updateCapitalProjectSchema = z
  .object({
    ...projectFields,
    status: z.enum(valuesOf(CapitalProjectStatuses)),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateCapitalProjectInput = z.input<typeof updateCapitalProjectSchema>;

export const addCapitalProjectLinkSchema = z
  .object({
    link_type: z.enum(valuesOf(ProjectLinkTypes)),
    linked_id: uuid,
    exhibit_role: z.enum(valuesOf(ExhibitRoles)),
    title: optionalText(300),
    alt_text: optionalText(500),
    notes: optionalText(5_000),
    sort_order: z.number().int().min(0).max(100_000).optional(),
  })
  .strict();
export type AddCapitalProjectLinkInput = z.input<typeof addCapitalProjectLinkSchema>;

export const updateCapitalProjectLinkSchema = z
  .object({
    exhibit_role: z.enum(valuesOf(ExhibitRoles)),
    title: optionalText(300),
    alt_text: optionalText(500),
    notes: optionalText(5_000),
    sort_order: z.number().int().min(0).max(100_000),
    /** FERPA attestation that the item is safe for the public page. */
    public_safe_attested: z.boolean(),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateCapitalProjectLinkInput = z.input<typeof updateCapitalProjectLinkSchema>;

export const grantTemplateKeySchema = z.enum(valuesOf(GrantTemplateKeys));

// `readiness_score` is not accepted: the server computes it from live rows.
export const updateGrantPacketSchema = z
  .object({
    answers: z.record(z.unknown()),
    status: z.enum(valuesOf(GrantPacketStatuses)),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateGrantPacketInput = z.input<typeof updateGrantPacketSchema>;

export const updateDistrictFundingProfileSchema = z
  .object({
    assessed_value: optionalMoney,
    assessed_value_verified_at: z.string().datetime({ offset: true }).nullable(),
    assessed_value_source: optionalText(500),
    gross_bonding_capacity: optionalMoney,
    lcff_upp_pct: z.number().min(0).max(100).nullable(),
    total_enrollment: z.number().int().min(0).max(5_000_000).nullable(),
    uses_pla_default: z.boolean(),
  })
  .partial()
  .strict()
  .refine((value) => Object.keys(value).length > 0, 'Nothing to update');
export type UpdateDistrictFundingProfileInput = z.input<typeof updateDistrictFundingProfileSchema>;

export interface CapitalProjectListItem extends CapitalProject {
  facility_name: string | null;
}

export interface CapitalProjectDetail {
  project: CapitalProject;
  facility: { id: string; name: string };
  links: CapitalProjectLink[];
  packets: GrantPacket[];
  /** Whether the caller may change this project. */
  can_write: boolean;
}

export interface DistrictFundingProfileView extends DistrictFundingProfile {
  id: string;
  name: string;
  cds_district_code: string | null;
  /** Whether the caller may change district funding data. */
  can_manage: boolean;
}

/** First validation message, for showing in a toast. */
export function firstIssue(error: z.ZodError): string {
  const issue = error.issues[0];
  if (!issue) return 'Invalid input';
  const field = issue.path.join('.');
  return field ? `${field}: ${issue.message}` : issue.message;
}
