import { describe, expect, it } from 'vitest';
import { ExhibitRoles, GrantTemplateKeys, ProjectLinkTypes, PublicationStatuses } from '@/types/grants';
import { EMPTY_PACKET_ANSWERS, MIN_NEED_NARRATIVE_CHARACTERS, type PacketAnswers } from './packetAnswers';
import { assembleFactsSnapshot, type SnapshotRow, type SnapshotSourceRows } from './snapshot';
import {
  GRANT_PACKET_TEMPLATES,
  GRANT_PACKET_TEMPLATE_ORDER,
  PacketExhibitKeys,
  READY_TO_SUBMIT_MIN_SCORE,
  evaluatePacketTemplate,
  hasRecordedLocalMatch,
  isGrantTemplateKey,
  type PacketExhibitFact,
  type PacketPublicationFact,
  type PacketTemplateSource,
} from './templates';

const asOf = new Date('2026-06-15T19:00:00Z');
const caSfp = GRANT_PACKET_TEMPLATES[GrantTemplateKeys.CA_SFP_READINESS];
const generic = GRANT_PACKET_TEMPLATES[GrantTemplateKeys.GENERIC_FACILITIES];

interface RowOverrides {
  project?: SnapshotRow;
  district?: SnapshotRow;
  facility?: SnapshotRow;
  building?: SnapshotRow;
  /** Set false to leave the building out of the project scope. */
  inScope?: boolean;
}

/** A project whose district, school, and building records are complete. */
function completeRows(overrides: RowOverrides = {}): SnapshotSourceRows {
  return {
    project: {
      id: 'project-1',
      district_id: 'district-1',
      facility_id: 'facility-1',
      name: 'Lincoln roof and HVAC',
      project_type: 'modernization',
      status: 'active',
      funding_path: 'grant',
      scope_summary: 'Replace the roof and the rooftop units on Building A.',
      estimated_total_cost: '2500000.00',
      local_match_amount: '1000000.00',
      local_match_source: 'Measure K bond proceeds',
      financial_hardship: false,
      uses_pla: null,
      target_application_date: '2026-11-01',
      ...overrides.project,
    },
    district: {
      id: 'district-1',
      name: 'Lincoln Unified',
      gross_bonding_capacity: '50000000.00',
      lcff_upp_pct: '82.50',
      total_enrollment: 10000,
      uses_pla_default: false,
      ...overrides.district,
    },
    facility: {
      id: 'facility-1',
      district_id: 'district-1',
      name: 'Lincoln Elementary',
      cds_school_code: '6001234',
      grade_span: 'K-5',
      enrollment: 410,
      pupil_capacity: 500,
      has_cafeteria_mpr: true,
      has_library: true,
      has_gymnasium: false,
      ...overrides.facility,
    },
    buildings: [
      {
        id: 'building-1',
        facility_id: 'facility-1',
        name: 'Building A',
        construction_type: 'permanent',
        year_built: 1990,
        gross_sq_ft: '12000.00',
        ...overrides.building,
      },
    ],
    systems: [],
    links:
      overrides.inScope === false
        ? []
        : [
            {
              id: 'link-scope',
              district_id: 'district-1',
              project_id: 'project-1',
              link_type: 'building',
              linked_id: 'building-1',
              exhibit_role: 'scope',
            },
          ],
  };
}

const completeAnswers: PacketAnswers = {
  need_narrative: 'x'.repeat(MIN_NEED_NARRATIVE_CHARACTERS),
  budget_lines: [{ id: 'line-1', label: 'Construction', amount: 2_500_000 }],
  budget_notes: null,
};

function exhibit(
  role: PacketExhibitFact['exhibit_role'],
  linkType: PacketExhibitFact['link_type'] = ProjectLinkTypes.DOCUMENT,
  isAvailable = true
): PacketExhibitFact {
  return { exhibit_role: role, link_type: linkType, is_available: isAvailable };
}

/** Real photos and documents for every exhibit the CA SFP template asks for. */
const allExhibits: PacketExhibitFact[] = [
  exhibit(ExhibitRoles.DEFICIENCY_PHOTO, ProjectLinkTypes.BUILDING_PHOTO),
  exhibit(ExhibitRoles.CONDITION_EVIDENCE, ProjectLinkTypes.BUILDING_SYSTEM),
  exhibit(ExhibitRoles.COST_ESTIMATE),
  exhibit(ExhibitRoles.SITE_DIAGRAM),
  exhibit(ExhibitRoles.BOARD_RESOLUTION),
  exhibit(ExhibitRoles.MATCH_LETTER),
];

const published: PacketPublicationFact = {
  status: PublicationStatuses.PUBLISHED,
  published_at: '2026-05-01T17:00:00Z',
  what_we_heard_published_at: null,
};

function source(overrides: Partial<PacketTemplateSource> & { rows?: RowOverrides } = {}): PacketTemplateSource {
  const { rows, ...rest } = overrides;
  return {
    facts: assembleFactsSnapshot(completeRows(rows), asOf),
    answers: completeAnswers,
    exhibits: allExhibits,
    publication: null,
    ...rest,
  };
}

function missingFieldNames(evaluation: ReturnType<typeof evaluatePacketTemplate>): string[] {
  return evaluation.fields.filter((check) => !check.is_complete).map((check) => check.field);
}

describe('template registry', () => {
  it('has one template for each template key', () => {
    expect([...GRANT_PACKET_TEMPLATE_ORDER].sort()).toEqual(Object.values(GrantTemplateKeys).sort());
    for (const key of GRANT_PACKET_TEMPLATE_ORDER) expect(GRANT_PACKET_TEMPLATES[key].key).toBe(key);
  });

  it('recognises only known template keys', () => {
    expect(isGrantTemplateKey('ca_sfp_readiness')).toBe(true);
    expect(isGrantTemplateKey('generic_facilities')).toBe(true);
    expect(isGrantTemplateKey('something_else')).toBe(false);
    expect(isGrantTemplateKey(undefined)).toBe(false);
    expect(isGrantTemplateKey(['ca_sfp_readiness'])).toBe(false);
  });

  it('shows School Facility Program hints only on the CA SFP template', () => {
    expect(caSfp.shows_sfp_hints).toBe(true);
    expect(generic.shows_sfp_hints).toBe(false);
  });
});

describe('CA SFP readiness template', () => {
  it('reaches 100 for a grant-only project with complete records, answers, exhibits, and match', () => {
    const evaluation = evaluatePacketTemplate(caSfp, source());
    expect(missingFieldNames(evaluation)).toEqual([]);
    expect(evaluation.readiness.score).toBe(100);
    expect(evaluation.readiness.community_engagement_applies).toBe(false);
  });

  it('reaches exactly the ready threshold for a bond project before the public page is published', () => {
    const evaluation = evaluatePacketTemplate(caSfp, source({ rows: { project: { funding_path: 'both' } } }));
    expect(evaluation.readiness.community_engagement_applies).toBe(true);
    expect(evaluation.engagement.is_complete).toBe(false);
    expect(evaluation.readiness.score).toBe(85);
    expect(evaluation.readiness.score).toBeGreaterThanOrEqual(READY_TO_SUBMIT_MIN_SCORE);
  });

  it('counts community engagement once the public page is published', () => {
    const evaluation = evaluatePacketTemplate(
      caSfp,
      source({ rows: { project: { funding_path: 'bond' } }, publication: published })
    );
    expect(evaluation.engagement.is_complete).toBe(true);
    expect(evaluation.readiness.score).toBe(100);
  });

  it('does not count a draft public page, or one with no publish time', () => {
    const drafts: PacketPublicationFact[] = [
      { status: PublicationStatuses.DRAFT, published_at: null, what_we_heard_published_at: null },
      { status: PublicationStatuses.PUBLISHED, published_at: null, what_we_heard_published_at: null },
    ];
    for (const publication of drafts) {
      const evaluation = evaluatePacketTemplate(
        caSfp,
        source({ rows: { project: { funding_path: 'bond' } }, publication })
      );
      expect(evaluation.engagement.is_complete).toBe(false);
    }
  });

  it('lists each missing district, school, and building value as its own check', () => {
    const evaluation = evaluatePacketTemplate(
      caSfp,
      source({
        rows: {
          district: { gross_bonding_capacity: null, lcff_upp_pct: null },
          facility: { grade_span: null, has_library: null, cds_school_code: '' },
          building: { construction_type: null, year_built: null, gross_sq_ft: null },
        },
      })
    );
    expect(missingFieldNames(evaluation).sort()).toEqual(
      [
        'cds_school_code',
        'construction_type',
        'grade_span',
        'gross_bonding_capacity',
        'has_library',
        'lcff_upp_pct',
        'square_footage',
        'year_built',
      ].sort()
    );
    const constructionType = evaluation.fields.find((check) => check.field === 'construction_type');
    expect(constructionType).toMatchObject({
      scope: 'building',
      record_id: 'building-1',
      record_name: 'Building A',
      focus_grant_data: true,
    });
    expect(evaluation.readiness.score).toBeLessThan(100);
  });

  it('treats a recorded "No" for a school space as answered', () => {
    const evaluation = evaluatePacketTemplate(caSfp, source());
    const gym = evaluation.fields.find((check) => check.field === 'has_gymnasium');
    expect(gym?.is_complete).toBe(true);
  });

  it('checks building fields only for buildings in scope, and asks for a scope when there is none', () => {
    const evaluation = evaluatePacketTemplate(caSfp, source({ rows: { inScope: false } }));
    expect(evaluation.fields.some((check) => check.scope === 'building')).toBe(false);
    expect(missingFieldNames(evaluation)).toEqual(['scope_buildings']);
  });

  it('needs a narrative of the minimum length and a budget amount above zero', () => {
    const evaluation = evaluatePacketTemplate(
      caSfp,
      source({
        answers: {
          need_narrative: 'Too short.',
          budget_lines: [{ id: 'line-1', label: 'Construction', amount: 0 }],
          budget_notes: null,
        },
      })
    );
    expect(missingFieldNames(evaluation)).toEqual(['need_narrative', 'budget_lines']);
    expect(missingFieldNames(evaluatePacketTemplate(caSfp, source({ answers: EMPTY_PACKET_ANSWERS })))).toEqual([
      'need_narrative',
      'budget_lines',
    ]);
  });

  it('asks for a target application date', () => {
    const evaluation = evaluatePacketTemplate(
      caSfp,
      source({ rows: { project: { target_application_date: null } } })
    );
    expect(missingFieldNames(evaluation)).toEqual(['target_application_date']);
  });

  it('requires all six exhibits and scores nothing for exhibits with none attached', () => {
    const evaluation = evaluatePacketTemplate(caSfp, source({ exhibits: [] }));
    expect(evaluation.exhibits.map((check) => check.key)).toEqual(Object.values(PacketExhibitKeys));
    expect(evaluation.exhibits.every((check) => check.is_required && !check.is_complete)).toBe(true);
    // Grant-only: fields 35 + match 15, exhibits 0 of 50.
    expect(evaluation.readiness.score).toBe(50);
  });

  it('does not count an exhibit whose source record is gone', () => {
    const exhibits = allExhibits.map((fact) =>
      fact.exhibit_role === ExhibitRoles.COST_ESTIMATE ? { ...fact, is_available: false } : fact
    );
    const evaluation = evaluatePacketTemplate(caSfp, source({ exhibits }));
    const costEstimate = evaluation.exhibits.find((check) => check.key === PacketExhibitKeys.COST_ESTIMATE);
    expect(costEstimate).toMatchObject({ attached_count: 0, is_complete: false });
    expect(evaluation.readiness.score).toBeLessThan(100);
  });

  it('counts deficiency photos only when they are photos', () => {
    const exhibits = [
      ...allExhibits.filter((fact) => fact.exhibit_role !== ExhibitRoles.DEFICIENCY_PHOTO),
      exhibit(ExhibitRoles.DEFICIENCY_PHOTO, ProjectLinkTypes.DOCUMENT),
    ];
    const evaluation = evaluatePacketTemplate(caSfp, source({ exhibits }));
    expect(evaluation.exhibits.find((check) => check.key === PacketExhibitKeys.DEFICIENCY_PHOTOS)?.is_complete).toBe(
      false
    );
  });

  it('accepts a work order as condition evidence', () => {
    const exhibits = [
      ...allExhibits.filter((fact) => fact.exhibit_role !== ExhibitRoles.CONDITION_EVIDENCE),
      exhibit(ExhibitRoles.WORK_ORDER, ProjectLinkTypes.MAINTENANCE_TASK),
    ];
    const evaluation = evaluatePacketTemplate(caSfp, source({ exhibits }));
    expect(evaluation.readiness.score).toBe(100);
  });

  it('makes the match letter optional for a financial hardship project', () => {
    const exhibits = allExhibits.filter((fact) => fact.exhibit_role !== ExhibitRoles.MATCH_LETTER);
    const hardship = evaluatePacketTemplate(
      caSfp,
      source({
        exhibits,
        rows: { project: { financial_hardship: true, local_match_amount: null, local_match_source: null } },
      })
    );
    const matchLetter = hardship.exhibits.find((check) => check.key === PacketExhibitKeys.MATCH_LETTER);
    expect(matchLetter?.is_required).toBe(false);
    expect(matchLetter?.optional_reason).toMatch(/financial hardship/i);
    expect(hardship.has_financial_hardship).toBe(true);
    expect(hardship.readiness.score).toBe(100);

    const notHardship = evaluatePacketTemplate(caSfp, source({ exhibits }));
    expect(notHardship.exhibits.find((check) => check.key === PacketExhibitKeys.MATCH_LETTER)?.is_required).toBe(true);
    expect(notHardship.readiness.score).toBeLessThan(100);
  });

  it('describes the board exhibit by the May 5, 2027 cut-over', () => {
    const before = evaluatePacketTemplate(caSfp, source());
    const after = evaluatePacketTemplate(
      caSfp,
      source({ rows: { project: { target_application_date: '2027-05-05' } } })
    );
    const description = (evaluation: typeof before) =>
      evaluation.exhibits.find((check) => check.key === PacketExhibitKeys.BOARD_RESOLUTION)?.description ?? '';
    expect(description(before)).toMatch(/board resolution/i);
    expect(description(after)).toMatch(/SAB 50-MP/);
  });
});

describe('local match', () => {
  it('needs both an amount above zero and a named source', () => {
    const facts = (project: SnapshotRow) => assembleFactsSnapshot(completeRows({ project }), asOf).project;
    expect(hasRecordedLocalMatch(facts({}))).toBe(true);
    expect(hasRecordedLocalMatch(facts({ local_match_source: null }))).toBe(false);
    expect(hasRecordedLocalMatch(facts({ local_match_source: '   ' }))).toBe(false);
    expect(hasRecordedLocalMatch(facts({ local_match_amount: '0' }))).toBe(false);
    expect(hasRecordedLocalMatch(facts({ local_match_amount: null }))).toBe(false);
  });

  it('loses the 15 match points without a match or a hardship flag', () => {
    const evaluation = evaluatePacketTemplate(
      caSfp,
      source({ rows: { project: { local_match_amount: null, local_match_source: null } } })
    );
    expect(evaluation.has_local_match).toBe(false);
    expect(evaluation.readiness.score).toBe(85);
  });
});

describe('generic facilities template', () => {
  it('does not ask for district funding data, CDS codes, or a target date', () => {
    const evaluation = evaluatePacketTemplate(
      generic,
      source({
        rows: {
          district: { gross_bonding_capacity: null, lcff_upp_pct: null, total_enrollment: null },
          facility: { cds_school_code: null, pupil_capacity: null, has_library: null },
          building: { construction_type: null },
          project: { target_application_date: null },
        },
      })
    );
    expect(missingFieldNames(evaluation)).toEqual([]);
    expect(evaluation.fields.some((check) => check.scope === 'district')).toBe(false);
  });

  it('requires photos, condition evidence, and a cost estimate; the rest are optional', () => {
    const evaluation = evaluatePacketTemplate(generic, source({ exhibits: [] }));
    const required = evaluation.exhibits.filter((check) => check.is_required).map((check) => check.key);
    expect(required).toEqual([
      PacketExhibitKeys.DEFICIENCY_PHOTOS,
      PacketExhibitKeys.CONDITION_EVIDENCE,
      PacketExhibitKeys.COST_ESTIMATE,
    ]);
    for (const check of evaluation.exhibits.filter((candidate) => !candidate.is_required)) {
      expect(check.optional_reason).toBeTruthy();
    }
  });

  it('reaches 100 with real photos and documents and no optional exhibits', () => {
    const exhibits = [
      exhibit(ExhibitRoles.DEFICIENCY_PHOTO, ProjectLinkTypes.FACILITY_PHOTO),
      exhibit(ExhibitRoles.CONDITION_EVIDENCE),
      exhibit(ExhibitRoles.COST_ESTIMATE),
    ];
    expect(evaluatePacketTemplate(generic, source({ exhibits })).readiness.score).toBe(100);
  });

  it('counts community engagement only once a What We Heard summary is published', () => {
    const bond = { project: { funding_path: 'bond' } };
    const pageOnly = evaluatePacketTemplate(generic, source({ rows: bond, publication: published }));
    expect(pageOnly.engagement.is_complete).toBe(false);
    expect(pageOnly.readiness.score).toBe(85);

    const withSummary = evaluatePacketTemplate(
      generic,
      source({
        rows: bond,
        publication: { ...published, status: PublicationStatuses.CLOSED, what_we_heard_published_at: '2026-06-01T17:00:00Z' },
      })
    );
    expect(withSummary.engagement.is_complete).toBe(true);
    expect(withSummary.readiness.score).toBe(100);
  });
});

describe('an empty packet', () => {
  it('scores low and never looks ready', () => {
    const evaluation = evaluatePacketTemplate(
      caSfp,
      source({
        answers: EMPTY_PACKET_ANSWERS,
        exhibits: [],
        rows: {
          inScope: false,
          project: {
            scope_summary: null,
            estimated_total_cost: null,
            local_match_amount: null,
            local_match_source: null,
            target_application_date: null,
          },
          district: { gross_bonding_capacity: null, lcff_upp_pct: null, total_enrollment: null },
          facility: {
            cds_school_code: null,
            grade_span: null,
            enrollment: null,
            pupil_capacity: null,
            has_cafeteria_mpr: null,
            has_library: null,
            has_gymnasium: null,
          },
        },
      })
    );
    expect(evaluation.fields.every((check) => !check.is_complete)).toBe(true);
    expect(evaluation.readiness.score).toBe(0);
  });
});
