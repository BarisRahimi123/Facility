import { describe, expect, it } from 'vitest';
import {
  MODERNIZATION_DISCLAIMER,
  SAB_50_MP_REQUIRED_FROM,
  computeBuildingModEligibility,
  computeMasterPlanBanner,
  computePacketReadiness,
  computeProp2MatchShare,
  pacificDate,
  prop2ShareForPoints,
  type PacketReadinessInput,
  type ReadinessCheck,
} from './eligibility';

// Mid-year so the Pacific calendar year is unambiguous.
const asOf2026 = new Date('2026-06-15T19:00:00Z');

function checks(complete: number, total: number): ReadinessCheck[] {
  return Array.from({ length: total }, (_, index) => ({
    key: `item_${index}`,
    label: `Item ${index}`,
    is_complete: index < complete,
  }));
}

describe('computeBuildingModEligibility (EC 17073.15)', () => {
  it('permanent age 25: not yet eligible', () => {
    const result = computeBuildingModEligibility({ construction_type: 'permanent', year_built: 2001 }, asOf2026);
    expect(result.age_years).toBe(25);
    expect(result.status).toBe('not_yet_eligible');
    expect(result.rule).toBe('permanent_over_25');
    expect(result.eligible_year).toBe(2027);
    expect(result.years_until_eligible).toBe(1);
  });

  it('permanent age 26: eligible', () => {
    const result = computeBuildingModEligibility({ construction_type: 'permanent', year_built: 2000 }, asOf2026);
    expect(result.age_years).toBe(26);
    expect(result.status).toBe('eligible');
    expect(result.years_until_eligible).toBe(0);
  });

  it('portable age 20: eligible', () => {
    const result = computeBuildingModEligibility({ construction_type: 'portable', year_built: 2006 }, asOf2026);
    expect(result.age_years).toBe(20);
    expect(result.status).toBe('eligible');
    expect(result.rule).toBe('portable_at_least_20');
  });

  it('portable age 19: not yet eligible', () => {
    const result = computeBuildingModEligibility({ construction_type: 'portable', year_built: 2007 }, asOf2026);
    expect(result.status).toBe('not_yet_eligible');
    expect(result.eligible_year).toBe(2027);
  });

  it('treats modular like portable', () => {
    const eligible = computeBuildingModEligibility({ construction_type: 'modular', year_built: 2006 }, asOf2026);
    const notYet = computeBuildingModEligibility({ construction_type: 'modular', year_built: 2007 }, asOf2026);
    expect(eligible.status).toBe('eligible');
    expect(eligible.rule).toBe('portable_at_least_20');
    expect(notYet.status).toBe('not_yet_eligible');
  });

  it('a recent last_modernization_date resets the clock', () => {
    const result = computeBuildingModEligibility(
      { construction_type: 'permanent', year_built: 1960, last_modernization_date: '2010-08-01' },
      asOf2026
    );
    expect(result.reference_source).toBe('last_modernization_date');
    expect(result.reference_year).toBe(2010);
    expect(result.age_years).toBe(16);
    expect(result.status).toBe('not_yet_eligible');
    expect(result.eligible_year).toBe(2036);
  });

  it('becomes eligible again more than 25 years after the last modernization', () => {
    const result = computeBuildingModEligibility(
      { construction_type: 'permanent', year_built: 1960, last_modernization_date: '2000-03-15' },
      asOf2026
    );
    expect(result.age_years).toBe(26);
    expect(result.status).toBe('eligible');
  });

  it('military installation: 10-year threshold, inclusive', () => {
    const atTen = computeBuildingModEligibility(
      { construction_type: 'permanent', year_built: 2016, on_military_installation: true },
      asOf2026
    );
    const atNine = computeBuildingModEligibility(
      { construction_type: 'permanent', year_built: 2017, on_military_installation: true },
      asOf2026
    );
    expect(atTen.status).toBe('eligible');
    expect(atTen.rule).toBe('military_at_least_10');
    expect(atTen.threshold_years).toBe(10);
    expect(atTen.notes.join(' ')).toContain('federal facilities modernization grant');
    expect(atNine.status).toBe('not_yet_eligible');
    expect(atNine.eligible_year).toBe(2027);
  });

  it('military installation: the 10-year clock also restarts at the last modernization', () => {
    const result = computeBuildingModEligibility(
      {
        construction_type: 'portable',
        year_built: 1990,
        last_modernization_date: '2020-01-01',
        on_military_installation: true,
      },
      asOf2026
    );
    expect(result.status).toBe('not_yet_eligible');
    expect(result.eligible_year).toBe(2030);
  });

  it('the same 10-year-old permanent building off a military installation is not eligible', () => {
    const result = computeBuildingModEligibility({ construction_type: 'permanent', year_built: 2016 }, asOf2026);
    expect(result.status).toBe('not_yet_eligible');
  });

  it('uses year_built before the year of construction_date', () => {
    const result = computeBuildingModEligibility(
      { construction_type: 'permanent', year_built: 1990, construction_date: '2015-01-01' },
      asOf2026
    );
    expect(result.reference_source).toBe('year_built');
    expect(result.reference_year).toBe(1990);
  });

  it('falls back to the year of construction_date', () => {
    const result = computeBuildingModEligibility(
      { construction_type: 'permanent', construction_date: '1998-09-01' },
      asOf2026
    );
    expect(result.reference_source).toBe('construction_date');
    expect(result.age_years).toBe(28);
    expect(result.status).toBe('eligible');
  });

  it('accepts year_built stored as text', () => {
    const result = computeBuildingModEligibility({ construction_type: 'permanent', year_built: '1998' }, asOf2026);
    expect(result.reference_year).toBe(1998);
  });

  it('missing construction_type returns missing_data', () => {
    const result = computeBuildingModEligibility({ construction_type: null, year_built: 1980 }, asOf2026);
    expect(result.status).toBe('missing_data');
    expect(result.missing_fields).toEqual(['construction_type']);
    expect(result.age_years).toBeNull();
  });

  it('missing construction_type returns missing_data even on a military installation', () => {
    const result = computeBuildingModEligibility({ year_built: 1980, on_military_installation: true }, asOf2026);
    expect(result.status).toBe('missing_data');
  });

  it('missing age returns missing_data', () => {
    const result = computeBuildingModEligibility({ construction_type: 'permanent' }, asOf2026);
    expect(result.status).toBe('missing_data');
    expect(result.missing_fields).toEqual(['year_built']);
  });

  it('lists both gaps when nothing is recorded', () => {
    const result = computeBuildingModEligibility({}, asOf2026);
    expect(result.missing_fields).toEqual(['construction_type', 'year_built']);
  });

  it('treats an unknown construction type or a future year as missing data', () => {
    expect(computeBuildingModEligibility({ construction_type: 'tent', year_built: 1980 }, asOf2026).status).toBe(
      'missing_data'
    );
    expect(computeBuildingModEligibility({ construction_type: 'permanent', year_built: 2090 }, asOf2026).status).toBe(
      'missing_data'
    );
    expect(
      computeBuildingModEligibility({ construction_type: 'permanent', construction_date: 'not a date' }, asOf2026).status
    ).toBe('missing_data');
  });

  it('permanent original age 75 or more: supplemental hint', () => {
    const at75 = computeBuildingModEligibility({ construction_type: 'permanent', year_built: 1951 }, asOf2026);
    const at74 = computeBuildingModEligibility({ construction_type: 'permanent', year_built: 1952 }, asOf2026);
    expect(at75.original_age_years).toBe(75);
    expect(at75.supplemental_75_year_hint).toBe(true);
    expect(at74.supplemental_75_year_hint).toBe(false);
  });

  it('the 75-year hint uses original age, not the last modernization', () => {
    const result = computeBuildingModEligibility(
      { construction_type: 'permanent', year_built: 1940, last_modernization_date: '2015-06-01' },
      asOf2026
    );
    expect(result.status).toBe('not_yet_eligible');
    expect(result.original_age_years).toBe(86);
    expect(result.supplemental_75_year_hint).toBe(true);
  });

  it('never gives the 75-year hint to portables', () => {
    const result = computeBuildingModEligibility({ construction_type: 'portable', year_built: 1940 }, asOf2026);
    expect(result.supplemental_75_year_hint).toBe(false);
  });

  it('always carries the SAB 50-03 disclaimer', () => {
    const inputs = [
      {},
      { construction_type: 'permanent', year_built: 2001 },
      { construction_type: 'permanent', year_built: 1950 },
      { construction_type: 'portable', year_built: 2020, on_military_installation: true },
    ];
    for (const input of inputs) {
      const result = computeBuildingModEligibility(input, asOf2026);
      expect(result.disclaimer).toBe(MODERNIZATION_DISCLAIMER);
      expect(result.disclaimer).toContain('SAB 50-03');
    }
  });
});

describe('computeProp2MatchShare (EC 17070.59)', () => {
  it('fewer than 6 points maps to 60/40 modernization', () => {
    // $60,000 per pupil = 1 point, 20% UPP = 2 points, large district, no PLA.
    const result = computeProp2MatchShare({
      gross_bonding_capacity: 600_000_000,
      total_enrollment: 10_000,
      lcff_upp_pct: 20,
      uses_pla: false,
    });
    expect(result.status).toBe('computed');
    expect(result.points).toEqual({
      bonding_capacity: 1,
      unduplicated_pupils: 2,
      small_enrollment: 0,
      project_labor_agreement: 0,
    });
    expect(result.total_points).toBe(3);
    expect(result.modernization).toEqual({ state_pct: 60, local_pct: 40 });
    expect(result.new_construction).toEqual({ state_pct: 50, local_pct: 50 });
  });

  it('more than 10 points maps to 65/35 modernization', () => {
    // $5,000 per pupil = 4 points, 80% UPP = 8 points.
    const result = computeProp2MatchShare({
      gross_bonding_capacity: 25_000_000,
      total_enrollment: 5_000,
      lcff_upp_pct: 80,
    });
    expect(result.total_points).toBe(12);
    expect(result.modernization).toEqual({ state_pct: 65, local_pct: 35 });
    expect(result.new_construction).toEqual({ state_pct: 55, local_pct: 45 });
  });

  it('exactly 10 points is not "more than 10"', () => {
    // 4 + 6 = 10
    const result = computeProp2MatchShare({
      gross_bonding_capacity: 25_000_000,
      total_enrollment: 5_000,
      lcff_upp_pct: 60,
    });
    expect(result.total_points).toBe(10);
    expect(result.modernization).toEqual({ state_pct: 63, local_pct: 37 });
  });

  it.each([
    [3, 60, 50],
    [5, 60, 50],
    [6, 61, 51],
    [7, 61, 51],
    [8, 62, 52],
    [9, 63, 53],
    [10, 63, 53],
    [11, 65, 55],
    [16, 65, 55],
  ])('%i points: %i%% modernization, %i%% new construction state share', (points, modernization, newConstruction) => {
    expect(prop2ShareForPoints(points, 'modernization')).toEqual({
      state_pct: modernization,
      local_pct: 100 - modernization,
    });
    expect(prop2ShareForPoints(points, 'new_construction')).toEqual({
      state_pct: newConstruction,
      local_pct: 100 - newConstruction,
    });
  });

  it.each([
    [9_999, 4],
    [10_000, 3],
    [19_999, 3],
    [20_000, 2],
    [54_999, 2],
    [55_000, 1],
  ])('bonding capacity of $%i per pupil earns %i points', (perPupil, expected) => {
    const result = computeProp2MatchShare({
      gross_bonding_capacity: perPupil * 1_000,
      total_enrollment: 1_000,
      lcff_upp_pct: 50,
    });
    expect(result.bonding_capacity_per_pupil).toBe(perPupil);
    expect(result.points.bonding_capacity).toBe(expected);
  });

  it.each([
    [100, 8],
    [75, 8],
    [74.99, 6],
    [50, 6],
    [49.99, 4],
    [25, 4],
    [24.99, 2],
    [0, 2],
  ])('an unduplicated pupil percentage of %d earns %i points', (upp, expected) => {
    const result = computeProp2MatchShare({
      gross_bonding_capacity: 1_000_000,
      total_enrollment: 1_000,
      lcff_upp_pct: upp,
    });
    expect(result.points.unduplicated_pupils).toBe(expected);
  });

  it('enrollment of 200 or fewer earns 2 points; 201 earns none', () => {
    const small = computeProp2MatchShare({ gross_bonding_capacity: 1, total_enrollment: 200, lcff_upp_pct: 10 });
    const larger = computeProp2MatchShare({ gross_bonding_capacity: 1, total_enrollment: 201, lcff_upp_pct: 10 });
    expect(small.points.small_enrollment).toBe(2);
    expect(larger.points.small_enrollment).toBe(0);
  });

  it('a project labor agreement earns 2 points and can change the tier', () => {
    const base = { gross_bonding_capacity: 25_000_000, total_enrollment: 5_000, lcff_upp_pct: 60 };
    const withoutPla = computeProp2MatchShare({ ...base, uses_pla: false });
    const withPla = computeProp2MatchShare({ ...base, uses_pla: true });
    expect(withoutPla.total_points).toBe(10);
    expect(withPla.points.project_labor_agreement).toBe(2);
    expect(withPla.total_points).toBe(12);
    expect(withPla.modernization).toEqual({ state_pct: 65, local_pct: 35 });
  });

  it('reaches the 16-point maximum', () => {
    const result = computeProp2MatchShare({
      gross_bonding_capacity: 100_000,
      total_enrollment: 150,
      lcff_upp_pct: 90,
      uses_pla: true,
    });
    expect(result.total_points).toBe(16);
  });

  it('fills project_share for the project type and leaves it empty for other work', () => {
    const base = { gross_bonding_capacity: 25_000_000, total_enrollment: 5_000, lcff_upp_pct: 80 };
    expect(computeProp2MatchShare({ ...base, project_type: 'modernization' }).project_share).toEqual({
      state_pct: 65,
      local_pct: 35,
    });
    expect(computeProp2MatchShare({ ...base, project_type: 'new_construction' }).project_share).toEqual({
      state_pct: 55,
      local_pct: 45,
    });
    expect(computeProp2MatchShare({ ...base, project_type: 'other' }).project_share).toBeNull();
  });

  it('shows the Small School District Program badge at 2,500 pupils or fewer', () => {
    const base = { gross_bonding_capacity: 1_000_000, lcff_upp_pct: 50 };
    expect(computeProp2MatchShare({ ...base, total_enrollment: 2_500 }).small_school_district_program).toBe(true);
    expect(computeProp2MatchShare({ ...base, total_enrollment: 2_501 }).small_school_district_program).toBe(false);
    expect(computeProp2MatchShare({ ...base }).small_school_district_program).toBeNull();
  });

  it('reports missing district data instead of guessing a share', () => {
    const result = computeProp2MatchShare({ lcff_upp_pct: 80, uses_pla: true });
    expect(result.status).toBe('missing_data');
    expect(result.missing_fields).toEqual(['gross_bonding_capacity', 'total_enrollment']);
    expect(result.points.unduplicated_pupils).toBe(8);
    expect(result.total_points).toBeNull();
    expect(result.modernization).toBeNull();
    expect(result.new_construction).toBeNull();
  });

  it('treats zero enrollment and out-of-range percentages as missing', () => {
    const result = computeProp2MatchShare({ gross_bonding_capacity: 1_000, total_enrollment: 0, lcff_upp_pct: 140 });
    expect(result.missing_fields).toEqual(['total_enrollment', 'lcff_upp_pct']);
    expect(result.bonding_capacity_per_pupil).toBeNull();
  });
});

describe('computeMasterPlanBanner (Form SAB 50-MP)', () => {
  const before = new Date('2026-12-31T20:00:00Z');
  const after = new Date('2027-08-01T20:00:00Z');

  it('target date on or before May 4, 2027: board resolution', () => {
    const result = computeMasterPlanBanner('2027-05-04', before);
    expect(result.requirement).toBe('board_resolution');
    expect(result.basis).toBe('target_date');
    expect(result.needs_target_date).toBe(false);
    expect(result.detail).toContain('within 90 days');
  });

  it('target date on May 5, 2027: SAB 50-MP with SAB 50-04', () => {
    const result = computeMasterPlanBanner('2027-05-05', before);
    expect(result.requirement).toBe('sab_50_mp');
    expect(result.headline).toContain('SAB 50-MP');
    expect(result.headline).toContain('SAB 50-04');
    expect(result.required_from).toBe(SAB_50_MP_REQUIRED_FROM);
  });

  it('a later target date still requires SAB 50-MP', () => {
    expect(computeMasterPlanBanner('2028-01-15', before).requirement).toBe('sab_50_mp');
  });

  it('the target date wins over today', () => {
    expect(computeMasterPlanBanner('2027-03-01', after).requirement).toBe('board_resolution');
    expect(computeMasterPlanBanner('2027-09-01', before).requirement).toBe('sab_50_mp');
  });

  it('unset target date after the cutover: SAB 50-MP', () => {
    const result = computeMasterPlanBanner(null, after);
    expect(result.requirement).toBe('sab_50_mp');
    expect(result.basis).toBe('current_date');
    expect(result.needs_target_date).toBe(true);
  });

  it('unset target date before the cutover: board resolution, and asks for a date', () => {
    const result = computeMasterPlanBanner(undefined, before);
    expect(result.requirement).toBe('board_resolution');
    expect(result.needs_target_date).toBe(true);
    expect(result.detail).toContain('May 5, 2027');
  });

  it('switches at midnight Pacific time, not UTC', () => {
    // 2027-05-05 03:00 UTC is still May 4 in California.
    const stillMay4 = new Date('2027-05-05T03:00:00Z');
    const nowMay5 = new Date('2027-05-05T08:00:00Z');
    expect(pacificDate(stillMay4)).toBe('2027-05-04');
    expect(computeMasterPlanBanner(null, stillMay4).requirement).toBe('board_resolution');
    expect(pacificDate(nowMay5)).toBe('2027-05-05');
    expect(computeMasterPlanBanner(null, nowMay5).requirement).toBe('sab_50_mp');
  });

  it('accepts timestamps and ignores unusable dates', () => {
    expect(computeMasterPlanBanner('2027-05-05T00:00:00Z', before).requirement).toBe('sab_50_mp');
    const result = computeMasterPlanBanner('next spring', before);
    expect(result.needs_target_date).toBe(true);
    expect(result.target_application_date).toBeNull();
  });
});

describe('computePacketReadiness', () => {
  const complete: PacketReadinessInput = {
    funding_path: 'bond',
    required_fields: checks(4, 4),
    required_exhibits: checks(6, 6),
    has_local_match: true,
    has_financial_hardship: false,
    has_community_engagement: true,
  };

  it('scores 100 when everything is in place', () => {
    expect(computePacketReadiness(complete).score).toBe(100);
  });

  it('scores 0 for an empty packet', () => {
    const result = computePacketReadiness({
      funding_path: 'grant',
      required_fields: checks(0, 4),
      required_exhibits: checks(0, 6),
      has_local_match: false,
      has_financial_hardship: false,
      has_community_engagement: false,
    });
    expect(result.score).toBe(0);
    expect(result.missing_fields).toHaveLength(4);
    expect(result.missing_exhibits).toHaveLength(6);
  });

  it('weights bond projects 35 / 35 / 15 / 15', () => {
    const result = computePacketReadiness(complete);
    expect(result.community_engagement_applies).toBe(true);
    expect(result.components.map((component) => [component.key, component.weight])).toEqual([
      ['source_fields', 35],
      ['exhibits', 35],
      ['local_match', 15],
      ['community_engagement', 15],
    ]);
  });

  it.each(['bond', 'both'] as const)('withholds 15 points from a %s project with no community engagement', (path) => {
    const result = computePacketReadiness({ ...complete, funding_path: path, has_community_engagement: false });
    expect(result.score).toBe(85);
  });

  it('moves the engagement weight to exhibits for grant-only projects', () => {
    const result = computePacketReadiness({ ...complete, funding_path: 'grant', has_community_engagement: false });
    expect(result.community_engagement_applies).toBe(false);
    expect(result.score).toBe(100);
    expect(result.components.find((component) => component.key === 'exhibits')?.weight).toBe(50);
    expect(result.components.find((component) => component.key === 'community_engagement')?.weight).toBe(0);
  });

  it('ignores community engagement on a grant-only project', () => {
    const withEngagement = computePacketReadiness({
      ...complete,
      funding_path: 'grant',
      required_exhibits: checks(3, 6),
    });
    // 35 + 50 * 3/6 + 15
    expect(withEngagement.score).toBe(75);
  });

  it('gives partial credit in proportion to completed fields and exhibits', () => {
    const result = computePacketReadiness({
      ...complete,
      required_fields: checks(2, 4),
      required_exhibits: checks(3, 6),
    });
    // 35 * 2/4 + 35 * 3/6 + 15 + 15
    expect(result.score).toBe(65);
    expect(result.missing_fields.map((check) => check.key)).toEqual(['item_2', 'item_3']);
  });

  it('counts financial hardship in place of a local match', () => {
    const hardship = computePacketReadiness({ ...complete, has_local_match: false, has_financial_hardship: true });
    const neither = computePacketReadiness({ ...complete, has_local_match: false, has_financial_hardship: false });
    expect(hardship.score).toBe(100);
    expect(neither.score).toBe(85);
  });

  it('gives no credit for a requirement list that is empty', () => {
    const result = computePacketReadiness({ ...complete, required_fields: [], required_exhibits: [] });
    expect(result.score).toBe(30);
  });

  it('treats an unset funding path as grant-only', () => {
    const result = computePacketReadiness({ ...complete, funding_path: null, has_community_engagement: false });
    expect(result.community_engagement_applies).toBe(false);
    expect(result.score).toBe(100);
  });

  it('rounds to a whole number between 0 and 100', () => {
    const result = computePacketReadiness({
      ...complete,
      required_fields: checks(1, 3),
      required_exhibits: checks(1, 3),
    });
    // 35/3 + 35/3 + 30 = 53.33
    expect(result.score).toBe(53);
    expect(Number.isInteger(result.score)).toBe(true);
  });
});
