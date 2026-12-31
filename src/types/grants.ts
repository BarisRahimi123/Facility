// Capital projects, grant packets, and public feedback.
// Value lists mirror the CHECK constraints in
// supabase/migrations/20261231210000_capital_projects_grants.sql.

export const ConstructionTypes = {
  PERMANENT: 'permanent',
  PORTABLE: 'portable',
  MODULAR: 'modular',
} as const;
export type ConstructionType = typeof ConstructionTypes[keyof typeof ConstructionTypes];

export const DsaCloseoutStatuses = {
  OPEN: 'open',
  CERTIFIED: 'certified',
  CLOSED_WITHOUT_CERTIFICATION: 'closed_without_certification',
  NOT_APPLICABLE: 'not_applicable',
} as const;
export type DsaCloseoutStatus = typeof DsaCloseoutStatuses[keyof typeof DsaCloseoutStatuses];

export const FitRatings = {
  EXEMPLARY: 'exemplary',
  GOOD: 'good',
  FAIR: 'fair',
  POOR: 'poor',
} as const;
export type FitRating = typeof FitRatings[keyof typeof FitRatings];

export const CapitalProjectTypes = {
  MODERNIZATION: 'modernization',
  NEW_CONSTRUCTION: 'new_construction',
  OTHER: 'other',
} as const;
export type CapitalProjectType = typeof CapitalProjectTypes[keyof typeof CapitalProjectTypes];

export const CapitalProjectStatuses = {
  DRAFT: 'draft',
  ACTIVE: 'active',
  SUBMITTED: 'submitted',
  ARCHIVED: 'archived',
} as const;
export type CapitalProjectStatus = typeof CapitalProjectStatuses[keyof typeof CapitalProjectStatuses];

export const FundingPaths = {
  GRANT: 'grant',
  BOND: 'bond',
  BOTH: 'both',
} as const;
export type FundingPath = typeof FundingPaths[keyof typeof FundingPaths];

export const ProjectLinkTypes = {
  BUILDING: 'building',
  BUILDING_SYSTEM: 'building_system',
  FACILITY_PHOTO: 'facility_photo',
  BUILDING_PHOTO: 'building_photo',
  DOCUMENT: 'document',
  MAINTENANCE_TASK: 'maintenance_task',
  RENOVATION: 'renovation',
} as const;
export type ProjectLinkType = typeof ProjectLinkTypes[keyof typeof ProjectLinkTypes];

export const ExhibitRoles = {
  SCOPE: 'scope',
  DEFICIENCY_PHOTO: 'deficiency_photo',
  CONDITION_EVIDENCE: 'condition_evidence',
  WORK_ORDER: 'work_order',
  COST_ESTIMATE: 'cost_estimate',
  SITE_DIAGRAM: 'site_diagram',
  BOARD_RESOLUTION: 'board_resolution',
  MATCH_LETTER: 'match_letter',
  OTHER: 'other',
} as const;
export type ExhibitRole = typeof ExhibitRoles[keyof typeof ExhibitRoles];

export const GrantTemplateKeys = {
  CA_SFP_READINESS: 'ca_sfp_readiness',
  GENERIC_FACILITIES: 'generic_facilities',
} as const;
export type GrantTemplateKey = typeof GrantTemplateKeys[keyof typeof GrantTemplateKeys];

export const GrantPacketStatuses = {
  DRAFT: 'draft',
  READY: 'ready',
  EXPORTED: 'exported',
} as const;
export type GrantPacketStatus = typeof GrantPacketStatuses[keyof typeof GrantPacketStatuses];

export const PublicationStatuses = {
  DRAFT: 'draft',
  PUBLISHED: 'published',
  CLOSED: 'closed',
} as const;
export type PublicationStatus = typeof PublicationStatuses[keyof typeof PublicationStatuses];

export const SupportLevels = {
  SUPPORT: 'support',
  NEUTRAL: 'neutral',
  OPPOSE: 'oppose',
} as const;
export type SupportLevel = typeof SupportLevels[keyof typeof SupportLevels];

export const ModerationStatuses = {
  VISIBLE: 'visible',
  HIDDEN: 'hidden',
} as const;
export type ModerationStatus = typeof ModerationStatuses[keyof typeof ModerationStatuses];

export const ModerationReasons = {
  SPAM: 'spam',
  PII: 'pii',
  SAFETY: 'safety',
} as const;
export type ModerationReason = typeof ModerationReasons[keyof typeof ModerationReasons];

/** District roles allowed to write capital project data. Platform admins can too. */
export const GRANT_WRITE_ROLES = ['district_admin', 'site_manager'] as const;
export type GrantWriteRole = typeof GRANT_WRITE_ROLES[number];

export type JsonValue = string | number | boolean | null | JsonValue[] | { [key: string]: JsonValue };
export interface JsonObject {
  [key: string]: JsonValue;
}

// ---------------------------------------------------------------------------
// Statutory columns added to existing tables
// ---------------------------------------------------------------------------

/** districts: EC 17070.59 sliding-scale inputs. */
export interface DistrictFundingProfile {
  assessed_value: number | null;
  assessed_value_verified_at: string | null;
  assessed_value_source: string | null;
  gross_bonding_capacity: number | null;
  lcff_upp_pct: number | null;
  total_enrollment: number | null;
  uses_pla_default: boolean;
}

export interface District extends DistrictFundingProfile {
  id: string;
  name: string;
  slug: string;
  cds_district_code: string | null;
  county: string | null;
  state: string;
  plan_tier: 'free_pilot' | 'pro' | 'enterprise';
  agreement_status: 'pending' | 'signed' | 'revoked';
  agreement_signed_at: string | null;
  max_schools: number;
  feature_flags: JsonObject;
  created_at: string;
  updated_at: string;
}

/** facilities: EC 17070.54(d) master-plan inventory plus FIT and LCAP evidence. */
export interface FacilityStatutoryFields {
  pupil_capacity: number | null;
  enrollment_5yr_projection: number | null;
  has_cafeteria_mpr: boolean | null;
  has_library: boolean | null;
  has_gymnasium: boolean | null;
  on_military_installation: boolean;
  fit_score: number | null;
  fit_inspection_date: string | null;
  fit_rating: FitRating | null;
  lcap_priority1_narrative: string | null;
  deferred_maintenance_certified_at: string | null;
}

/** Classroom counts by SFP loading category. */
export interface ClassroomLoadingBreakdown {
  k_6?: number;
  grades_7_8?: number;
  grades_9_12?: number;
  non_severe_sdc?: number;
  severe_sdc?: number;
}

/** buildings: EC 17073.15 age inputs and DSA closeout. */
export interface BuildingStatutoryFields {
  construction_type: ConstructionType | null;
  is_instructional: boolean | null;
  last_modernization_date: string | null;
  last_modernization_opsc_app: string | null;
  dsa_closeout_status: DsaCloseoutStatus | null;
  dsa_certification_date: string | null;
  loaded_classroom_count: number | null;
  classroom_loading_breakdown: ClassroomLoadingBreakdown | null;
}

// ---------------------------------------------------------------------------
// New district-scoped tables
// ---------------------------------------------------------------------------

export interface CapitalProject {
  id: string;
  district_id: string;
  facility_id: string;
  name: string;
  project_type: CapitalProjectType;
  status: CapitalProjectStatus;
  funding_path: FundingPath;
  need_statement: string | null;
  scope_summary: string | null;
  estimated_total_cost: number | null;
  local_match_amount: number | null;
  local_match_source: string | null;
  financial_hardship: boolean;
  /** NULL falls back to `districts.uses_pla_default`. */
  uses_pla: boolean | null;
  /** Planned Form SAB 50-04 submission date (YYYY-MM-DD). */
  target_application_date: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CapitalProjectInsert {
  id?: string;
  district_id: string;
  facility_id: string;
  name: string;
  project_type?: CapitalProjectType;
  status?: CapitalProjectStatus;
  funding_path?: FundingPath;
  need_statement?: string | null;
  scope_summary?: string | null;
  estimated_total_cost?: number | null;
  local_match_amount?: number | null;
  local_match_source?: string | null;
  financial_hardship?: boolean;
  uses_pla?: boolean | null;
  target_application_date?: string | null;
  created_by?: string | null;
}

export interface CapitalProjectLink {
  id: string;
  district_id: string;
  project_id: string;
  link_type: ProjectLinkType;
  /** Row id in the table named by `link_type`. Not a foreign key. */
  linked_id: string;
  exhibit_role: ExhibitRole;
  title: string | null;
  alt_text: string | null;
  notes: string | null;
  /** Staff attested the item is safe for the public page (FERPA). */
  public_safe_attested: boolean;
  public_safe_attested_by: string | null;
  public_safe_attested_at: string | null;
  sort_order: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface CapitalProjectLinkInsert {
  id?: string;
  district_id: string;
  project_id: string;
  link_type: ProjectLinkType;
  linked_id: string;
  exhibit_role: ExhibitRole;
  title?: string | null;
  alt_text?: string | null;
  notes?: string | null;
  public_safe_attested?: boolean;
  public_safe_attested_by?: string | null;
  public_safe_attested_at?: string | null;
  sort_order?: number;
  created_by?: string | null;
}

export interface GrantPacket {
  id: string;
  district_id: string;
  project_id: string;
  template_key: GrantTemplateKey;
  status: GrantPacketStatus;
  /** A `GrantFactsSnapshot` from `src/lib/grants/snapshot.ts`, or `{}` before the first snapshot. */
  facts_snapshot: JsonObject;
  facts_snapshot_at: string | null;
  answers: JsonObject;
  readiness_score: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface GrantPacketInsert {
  id?: string;
  district_id: string;
  project_id: string;
  template_key: GrantTemplateKey;
  status?: GrantPacketStatus;
  facts_snapshot?: JsonObject;
  facts_snapshot_at?: string | null;
  answers?: JsonObject;
  readiness_score?: number;
  created_by?: string | null;
}

export interface ProjectPublication {
  id: string;
  district_id: string;
  project_id: string;
  /** SHA-256 hex digest of the public token. The raw token is never stored. */
  token_hash: string;
  status: PublicationStatus;
  headline: string | null;
  summary: string | null;
  body: string | null;
  /** District-entered text only. Never computed. */
  tax_impact_note: string | null;
  opens_at: string | null;
  closes_at: string | null;
  ed_code_7054_attested: boolean;
  ed_code_7054_attested_by: string | null;
  ed_code_7054_attested_at: string | null;
  what_we_heard: string | null;
  what_we_heard_published_at: string | null;
  published_at: string | null;
  published_by: string | null;
  created_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface ProjectPublicationInsert {
  id?: string;
  district_id: string;
  project_id: string;
  token_hash: string;
  status?: PublicationStatus;
  headline?: string | null;
  summary?: string | null;
  body?: string | null;
  tax_impact_note?: string | null;
  opens_at?: string | null;
  closes_at?: string | null;
  ed_code_7054_attested?: boolean;
  ed_code_7054_attested_by?: string | null;
  ed_code_7054_attested_at?: string | null;
  what_we_heard?: string | null;
  what_we_heard_published_at?: string | null;
  published_at?: string | null;
  published_by?: string | null;
  created_by?: string | null;
}

export interface ProjectFeedback {
  id: string;
  district_id: string;
  project_id: string;
  publication_id: string;
  support_level: SupportLevel | null;
  survey_answers: JsonObject;
  /** Exactly as submitted. Immutable at the database level. */
  comment_original: string | null;
  moderation_status: ModerationStatus;
  moderation_reason: ModerationReason | null;
  moderation_note: string | null;
  moderated_by: string | null;
  moderated_at: string | null;
  ip_hash: string;
  created_at: string;
}

export interface ProjectFeedbackInsert {
  id?: string;
  district_id: string;
  project_id: string;
  publication_id: string;
  support_level?: SupportLevel | null;
  survey_answers?: JsonObject;
  comment_original?: string | null;
  ip_hash: string;
}

/** The only columns that may change after a feedback row is inserted. */
export interface ProjectFeedbackModerationUpdate {
  moderation_status?: ModerationStatus;
  moderation_reason?: ModerationReason | null;
  moderation_note?: string | null;
  moderated_by?: string | null;
  moderated_at?: string | null;
}

export interface ProjectQuestion {
  id: string;
  district_id: string;
  project_id: string;
  publication_id: string;
  /** Exactly as submitted. Immutable at the database level. */
  question_original: string;
  answer: string | null;
  answered_by: string | null;
  answered_at: string | null;
  moderation_status: ModerationStatus;
  moderation_reason: ModerationReason | null;
  moderation_note: string | null;
  moderated_by: string | null;
  moderated_at: string | null;
  ip_hash: string;
  created_at: string;
}

export interface ProjectQuestionInsert {
  id?: string;
  district_id: string;
  project_id: string;
  publication_id: string;
  question_original: string;
  ip_hash: string;
}

/** The only columns that may change after a question row is inserted. */
export interface ProjectQuestionStaffUpdate extends ProjectFeedbackModerationUpdate {
  answer?: string | null;
  answered_by?: string | null;
  answered_at?: string | null;
}
