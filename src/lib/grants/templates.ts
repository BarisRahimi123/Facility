// Grant packet templates.
//
// Each template decides three things: which source fields a packet needs,
// which exhibits it needs, and what counts as community engagement.
// `computePacketReadiness` in eligibility.ts only weights the answers.
//
// Pure functions: no UI and no database. The caller passes in live facts,
// the packet's stored answers, the attached exhibits, and the publication row.

import {
  ExhibitRoles,
  GrantTemplateKeys,
  ProjectLinkTypes,
  PublicationStatuses,
  type ExhibitRole,
  type GrantTemplateKey,
  type ProjectLinkType,
  type PublicationStatus,
} from '@/types/grants';
import {
  computePacketReadiness,
  MasterPlanRequirements,
  type PacketReadinessResult,
  type ReadinessCheck,
} from './eligibility';
import {
  hasBudget,
  hasNeedNarrative,
  MIN_NEED_NARRATIVE_CHARACTERS,
  type PacketAnswers,
} from './packetAnswers';
import type { GrantFactsSnapshot, SnapshotBuildingFacts, SnapshotProjectFacts } from './snapshot';

/** Lowest readiness score at which staff may mark a packet ready to submit. */
export const READY_TO_SUBMIT_MIN_SCORE = 85;

export const PacketFieldScopes = {
  DISTRICT: 'district',
  FACILITY: 'facility',
  BUILDING: 'building',
  PROJECT: 'project',
  PACKET: 'packet',
} as const;
export type PacketFieldScope = typeof PacketFieldScopes[keyof typeof PacketFieldScopes];

/** A required source field, with enough detail to send staff to the place that fixes it. */
export interface PacketFieldCheck extends ReadinessCheck {
  scope: PacketFieldScope;
  /** Id of the district, school, building, or project the value lives on. */
  record_id: string;
  record_name: string;
  field: string;
  /** True when the value is in the grant and master-plan section of the school or building editor. */
  focus_grant_data: boolean;
}

export const PacketExhibitKeys = {
  DEFICIENCY_PHOTOS: 'deficiency_photos',
  CONDITION_EVIDENCE: 'condition_evidence',
  COST_ESTIMATE: 'cost_estimate',
  SITE_DIAGRAM: 'site_diagram',
  BOARD_RESOLUTION: 'board_resolution',
  MATCH_LETTER: 'match_letter',
} as const;
export type PacketExhibitKey = typeof PacketExhibitKeys[keyof typeof PacketExhibitKeys];

/** One line of the evidence checklist. Only required lines count toward readiness. */
export interface PacketExhibitCheck extends ReadinessCheck {
  key: PacketExhibitKey;
  description: string;
  roles: ExhibitRole[];
  is_required: boolean;
  /** Why the line is optional for this packet. Null when it is required. */
  optional_reason: string | null;
  /** Attached exhibits in these roles whose source record still exists. */
  attached_count: number;
}

export interface PacketEngagementCheck {
  label: string;
  /** What the template counts as community engagement, in plain words. */
  definition: string;
  is_complete: boolean;
}

/** An exhibit attached to the project, reduced to what a template needs to know. */
export interface PacketExhibitFact {
  exhibit_role: ExhibitRole;
  link_type: ProjectLinkType;
  /** False when the photo, document, or record the exhibit points at is gone. */
  is_available: boolean;
}

export interface PacketPublicationFact {
  status: PublicationStatus;
  published_at: string | null;
  what_we_heard_published_at: string | null;
}

export interface PacketTemplateSource {
  facts: GrantFactsSnapshot;
  answers: PacketAnswers;
  exhibits: PacketExhibitFact[];
  /** The project's public page, or null when none has been created. */
  publication: PacketPublicationFact | null;
}

export interface GrantPacketTemplate {
  key: GrantTemplateKey;
  name: string;
  short_name: string;
  description: string;
  /** Where the district files the real application. */
  submission_note: string;
  /** Show School Facility Program hints: age eligibility, Prop 2 match, master-plan banner. */
  shows_sfp_hints: boolean;
  requiredFields: (source: PacketTemplateSource) => PacketFieldCheck[];
  exhibits: (source: PacketTemplateSource) => PacketExhibitCheck[];
  communityEngagement: (source: PacketTemplateSource) => PacketEngagementCheck;
}

export interface PacketEvaluation {
  template_key: GrantTemplateKey;
  readiness: PacketReadinessResult;
  fields: PacketFieldCheck[];
  exhibits: PacketExhibitCheck[];
  engagement: PacketEngagementCheck;
  has_local_match: boolean;
  has_financial_hardship: boolean;
}

// ---------------------------------------------------------------------------
// Required source fields
// ---------------------------------------------------------------------------

interface FieldRecord {
  id: string;
  name: string;
}

function fieldCheck(
  scope: PacketFieldScope,
  record: FieldRecord,
  field: string,
  label: string,
  isComplete: boolean,
  focusGrantData = false
): PacketFieldCheck {
  return {
    key: `${scope}:${record.id}:${field}`,
    label,
    is_complete: isComplete,
    scope,
    record_id: record.id,
    record_name: record.name,
    field,
    focus_grant_data: focusGrantData,
  };
}

function isPresent(value: unknown): boolean {
  return value !== null && value !== undefined && value !== '';
}

/** EC 17070.59 inputs on the district record. */
function districtFundingFields({ facts }: PacketTemplateSource): PacketFieldCheck[] {
  const { district } = facts;
  const missing = new Set<string>(facts.prop2_match.missing_fields);
  const scope = PacketFieldScopes.DISTRICT;
  return [
    fieldCheck(scope, district, 'gross_bonding_capacity', 'District gross bonding capacity', !missing.has('gross_bonding_capacity')),
    fieldCheck(scope, district, 'total_enrollment', 'District total enrollment', !missing.has('total_enrollment')),
    fieldCheck(scope, district, 'lcff_upp_pct', 'LCFF unduplicated pupil percentage', !missing.has('lcff_upp_pct')),
  ];
}

function schoolIdentityFields({ facts }: PacketTemplateSource): PacketFieldCheck[] {
  const { facility } = facts;
  const scope = PacketFieldScopes.FACILITY;
  return [
    fieldCheck(scope, facility, 'grade_span', 'Grade span', isPresent(facility.grade_span), true),
    fieldCheck(scope, facility, 'enrollment', 'Current enrollment', facility.enrollment !== null, true),
  ];
}

/** EC 17070.54(d) master-plan inventory on the school record. */
function masterPlanInventoryFields({ facts }: PacketTemplateSource): PacketFieldCheck[] {
  const { facility } = facts;
  const scope = PacketFieldScopes.FACILITY;
  return [
    fieldCheck(scope, facility, 'cds_school_code', 'CDS school code', isPresent(facility.cds_school_code), true),
    fieldCheck(scope, facility, 'pupil_capacity', 'Pupil capacity', facility.pupil_capacity !== null, true),
    fieldCheck(scope, facility, 'has_cafeteria_mpr', 'Cafeteria or multipurpose room (yes or no)', facility.has_cafeteria_mpr !== null, true),
    fieldCheck(scope, facility, 'has_library', 'Library (yes or no)', facility.has_library !== null, true),
    fieldCheck(scope, facility, 'has_gymnasium', 'Gymnasium (yes or no)', facility.has_gymnasium !== null, true),
  ];
}

function inScopeBuildings(facts: GrantFactsSnapshot): SnapshotBuildingFacts[] {
  return facts.buildings.filter((building) => building.in_scope);
}

function hasReferenceYear(building: SnapshotBuildingFacts): boolean {
  return !building.eligibility.missing_fields.includes('year_built');
}

function buildingAgeFields({ facts }: PacketTemplateSource, includeConstructionType: boolean): PacketFieldCheck[] {
  const scope = PacketFieldScopes.BUILDING;
  return inScopeBuildings(facts).flatMap((building) => [
    ...(includeConstructionType
      ? [
          fieldCheck(
            scope,
            building,
            'construction_type',
            'Construction type (permanent, portable, or modular)',
            building.construction_type !== null,
            true
          ),
        ]
      : []),
    fieldCheck(scope, building, 'year_built', 'Year built or construction date', hasReferenceYear(building)),
    fieldCheck(scope, building, 'square_footage', 'Building square footage', building.square_footage !== null),
  ]);
}

function projectFields({ facts }: PacketTemplateSource, includeTargetDate: boolean): PacketFieldCheck[] {
  const { project } = facts;
  const scope = PacketFieldScopes.PROJECT;
  return [
    fieldCheck(scope, project, 'scope_buildings', 'At least one building in scope', inScopeBuildings(facts).length > 0),
    fieldCheck(scope, project, 'scope_summary', 'Scope summary', isPresent(project.scope_summary)),
    fieldCheck(
      scope,
      project,
      'estimated_total_cost',
      'Estimated total cost',
      project.estimated_total_cost !== null && project.estimated_total_cost > 0
    ),
    ...(includeTargetDate
      ? [fieldCheck(scope, project, 'target_application_date', 'Target application date', isPresent(project.target_application_date))]
      : []),
  ];
}

function packetAnswerFields({ facts, answers }: PacketTemplateSource): PacketFieldCheck[] {
  const { project } = facts;
  const scope = PacketFieldScopes.PACKET;
  return [
    fieldCheck(
      scope,
      project,
      'need_narrative',
      `Need narrative (at least ${MIN_NEED_NARRATIVE_CHARACTERS} characters)`,
      hasNeedNarrative(answers)
    ),
    fieldCheck(scope, project, 'budget_lines', 'Budget with at least one amount', hasBudget(answers)),
  ];
}

// ---------------------------------------------------------------------------
// Evidence checklist
// ---------------------------------------------------------------------------

interface ExhibitDefinition {
  key: PacketExhibitKey;
  label: string;
  roles: ExhibitRole[];
  /** When set, only these kinds of record count. */
  link_types?: ProjectLinkType[];
}

const EXHIBIT_DEFINITIONS: Record<PacketExhibitKey, ExhibitDefinition> = {
  [PacketExhibitKeys.DEFICIENCY_PHOTOS]: {
    key: PacketExhibitKeys.DEFICIENCY_PHOTOS,
    label: 'Deficiency photos',
    roles: [ExhibitRoles.DEFICIENCY_PHOTO],
    link_types: [ProjectLinkTypes.FACILITY_PHOTO, ProjectLinkTypes.BUILDING_PHOTO],
  },
  [PacketExhibitKeys.CONDITION_EVIDENCE]: {
    key: PacketExhibitKeys.CONDITION_EVIDENCE,
    label: 'Condition notes or work orders',
    roles: [ExhibitRoles.CONDITION_EVIDENCE, ExhibitRoles.WORK_ORDER],
  },
  [PacketExhibitKeys.COST_ESTIMATE]: {
    key: PacketExhibitKeys.COST_ESTIMATE,
    label: 'Cost estimate',
    roles: [ExhibitRoles.COST_ESTIMATE],
  },
  [PacketExhibitKeys.SITE_DIAGRAM]: {
    key: PacketExhibitKeys.SITE_DIAGRAM,
    label: 'Site diagram',
    roles: [ExhibitRoles.SITE_DIAGRAM],
  },
  [PacketExhibitKeys.BOARD_RESOLUTION]: {
    key: PacketExhibitKeys.BOARD_RESOLUTION,
    label: 'Board resolution',
    roles: [ExhibitRoles.BOARD_RESOLUTION],
  },
  [PacketExhibitKeys.MATCH_LETTER]: {
    key: PacketExhibitKeys.MATCH_LETTER,
    label: 'Local match letter',
    roles: [ExhibitRoles.MATCH_LETTER],
  },
};

interface ExhibitRule {
  key: PacketExhibitKey;
  description: string;
  /** Null means required. */
  optional_reason: string | null;
}

function exhibitChecks(source: PacketTemplateSource, rules: ExhibitRule[]): PacketExhibitCheck[] {
  return rules.map((rule) => {
    const definition = EXHIBIT_DEFINITIONS[rule.key];
    const attachedCount = source.exhibits.filter(
      (exhibit) =>
        exhibit.is_available &&
        definition.roles.includes(exhibit.exhibit_role) &&
        (!definition.link_types || definition.link_types.includes(exhibit.link_type))
    ).length;
    return {
      key: rule.key,
      label: definition.label,
      description: rule.description,
      roles: definition.roles,
      is_required: rule.optional_reason === null,
      optional_reason: rule.optional_reason,
      attached_count: attachedCount,
      is_complete: attachedCount > 0,
    };
  });
}

const DEFICIENCY_PHOTOS_DESCRIPTION =
  'Photos from the school or building record that show what is wrong today.';
const CONDITION_EVIDENCE_DESCRIPTION =
  'Building system records, inspection documents, renovation records, or work orders that back up the need.';
const COST_ESTIMATE_DESCRIPTION = 'A document that shows how the estimated cost was worked out.';
const SITE_DIAGRAM_DESCRIPTION = 'A site plan or diagram that shows where the work happens.';

// ---------------------------------------------------------------------------
// Shared pieces
// ---------------------------------------------------------------------------

/** A local match counts once it has both an amount and a named source. */
export function hasRecordedLocalMatch(project: SnapshotProjectFacts): boolean {
  return (
    project.local_match_amount !== null && project.local_match_amount > 0 && isPresent(project.local_match_source)
  );
}

function isPublished(publication: PacketPublicationFact | null): boolean {
  if (!publication || !publication.published_at) return false;
  return (
    publication.status === PublicationStatuses.PUBLISHED || publication.status === PublicationStatuses.CLOSED
  );
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

const caSfpReadiness: GrantPacketTemplate = {
  key: GrantTemplateKeys.CA_SFP_READINESS,
  name: 'California School Facility Program readiness',
  short_name: 'CA SFP readiness',
  description:
    'Gets a modernization or new construction project ready for the School Facility Program: the master-plan inventory, building age hints, the Proposition 2 match estimate, and the exhibits OPSC asks for.',
  submission_note:
    'This is a readiness packet, not Form SAB 50-04. The district files the application in OPSC Online.',
  shows_sfp_hints: true,
  requiredFields: (source) => [
    ...districtFundingFields(source),
    ...schoolIdentityFields(source),
    ...masterPlanInventoryFields(source),
    ...buildingAgeFields(source, true),
    ...projectFields(source, true),
    ...packetAnswerFields(source),
  ],
  exhibits: (source) => {
    const needsMasterPlanForm = source.facts.master_plan.requirement === MasterPlanRequirements.SAB_50_MP;
    return exhibitChecks(source, [
      { key: PacketExhibitKeys.DEFICIENCY_PHOTOS, description: DEFICIENCY_PHOTOS_DESCRIPTION, optional_reason: null },
      { key: PacketExhibitKeys.CONDITION_EVIDENCE, description: CONDITION_EVIDENCE_DESCRIPTION, optional_reason: null },
      { key: PacketExhibitKeys.COST_ESTIMATE, description: COST_ESTIMATE_DESCRIPTION, optional_reason: null },
      { key: PacketExhibitKeys.SITE_DIAGRAM, description: SITE_DIAGRAM_DESCRIPTION, optional_reason: null },
      {
        key: PacketExhibitKeys.BOARD_RESOLUTION,
        description: needsMasterPlanForm
          ? 'The board action for this application. From May 5, 2027 the board-approved Form SAB 50-MP is filed with Form SAB 50-04.'
          : 'The board resolution acknowledging the school facility master plan requirement, filed with Form SAB 50-04.',
        optional_reason: null,
      },
      {
        key: PacketExhibitKeys.MATCH_LETTER,
        description: 'A letter or board action that commits the local match funds.',
        optional_reason: source.facts.project.financial_hardship
          ? 'Not required: the project is flagged as a financial hardship application.'
          : null,
      },
    ]);
  },
  communityEngagement: ({ publication }) => ({
    label: 'Community engagement',
    definition:
      'Counts once the public page for this project has been published, so the community can read the facts and send feedback.',
    is_complete: isPublished(publication),
  }),
};

const genericFacilities: GrantPacketTemplate = {
  key: GrantTemplateKeys.GENERIC_FACILITIES,
  name: 'Generic facilities grant',
  short_name: 'Generic facilities',
  description:
    'For foundations, USDA Rural Development preparation, and other funders that ask for the same core material: the need, the scope, a budget, photos, and condition evidence.',
  submission_note: 'The district submits in the funder\'s own portal. Check the funder\'s list of required exhibits.',
  shows_sfp_hints: false,
  requiredFields: (source) => [
    ...schoolIdentityFields(source),
    ...buildingAgeFields(source, false),
    ...projectFields(source, false),
    ...packetAnswerFields(source),
  ],
  exhibits: (source) => {
    const optionalReason = 'Optional: attach it when the funder asks for it.';
    return exhibitChecks(source, [
      { key: PacketExhibitKeys.DEFICIENCY_PHOTOS, description: DEFICIENCY_PHOTOS_DESCRIPTION, optional_reason: null },
      { key: PacketExhibitKeys.CONDITION_EVIDENCE, description: CONDITION_EVIDENCE_DESCRIPTION, optional_reason: null },
      { key: PacketExhibitKeys.COST_ESTIMATE, description: COST_ESTIMATE_DESCRIPTION, optional_reason: null },
      { key: PacketExhibitKeys.SITE_DIAGRAM, description: SITE_DIAGRAM_DESCRIPTION, optional_reason: optionalReason },
      {
        key: PacketExhibitKeys.BOARD_RESOLUTION,
        description: 'A board resolution that authorizes the application.',
        optional_reason: optionalReason,
      },
      {
        key: PacketExhibitKeys.MATCH_LETTER,
        description: 'A letter or board action that commits the local match funds.',
        optional_reason: optionalReason,
      },
    ]);
  },
  communityEngagement: ({ publication }) => ({
    label: 'Community engagement',
    definition:
      'Counts once the public page for this project has been published and a What We Heard summary has been published, because funders commonly ask how community input was gathered and used.',
    is_complete: isPublished(publication) && Boolean(publication?.what_we_heard_published_at),
  }),
};

export const GRANT_PACKET_TEMPLATES: Record<GrantTemplateKey, GrantPacketTemplate> = {
  [GrantTemplateKeys.CA_SFP_READINESS]: caSfpReadiness,
  [GrantTemplateKeys.GENERIC_FACILITIES]: genericFacilities,
};

/** Templates in the order the workspace shows them. */
export const GRANT_PACKET_TEMPLATE_ORDER: GrantTemplateKey[] = [
  GrantTemplateKeys.CA_SFP_READINESS,
  GrantTemplateKeys.GENERIC_FACILITIES,
];

export function isGrantTemplateKey(value: unknown): value is GrantTemplateKey {
  return typeof value === 'string' && (GRANT_PACKET_TEMPLATE_ORDER as string[]).includes(value);
}

export function getGrantPacketTemplate(key: GrantTemplateKey): GrantPacketTemplate {
  return GRANT_PACKET_TEMPLATES[key];
}

/** Runs a template against one project's facts and returns the checks plus the 0 to 100 score. */
export function evaluatePacketTemplate(
  template: GrantPacketTemplate,
  source: PacketTemplateSource
): PacketEvaluation {
  const fields = template.requiredFields(source);
  const exhibits = template.exhibits(source);
  const engagement = template.communityEngagement(source);
  const { project } = source.facts;
  const hasLocalMatch = hasRecordedLocalMatch(project);

  const readiness = computePacketReadiness({
    funding_path: project.funding_path,
    required_fields: fields,
    required_exhibits: exhibits.filter((exhibit) => exhibit.is_required),
    has_local_match: hasLocalMatch,
    has_financial_hardship: project.financial_hardship,
    has_community_engagement: engagement.is_complete,
  });

  return {
    template_key: template.key,
    readiness,
    fields,
    exhibits,
    engagement,
    has_local_match: hasLocalMatch,
    has_financial_hardship: project.financial_hardship,
  };
}
