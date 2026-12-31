import { describe, expect, it } from 'vitest';
import {
  NOT_RECORDED,
  TriStates,
  buildingGrantDataSchema,
  buildingGrantFormFromRow,
  buildingGrantInputFromForm,
  changedFields,
  facilityGrantDataSchema,
  facilityGrantFormFromRow,
  facilityGrantInputFromForm,
  grantDataIssue,
} from './statutorySchemas';

describe('facility grant data form', () => {
  it('maps an empty row to blank, not-recorded form values', () => {
    const form = facilityGrantFormFromRow({});
    expect(form.enrollment).toBe('');
    expect(form.has_library).toBe(TriStates.UNKNOWN);
    expect(form.fit_rating).toBe(NOT_RECORDED);
    expect(form.on_military_installation).toBe(false);
  });

  it('turns a blank form into nulls, never zeros or false', () => {
    const input = facilityGrantInputFromForm(facilityGrantFormFromRow({}));
    expect(input.enrollment).toBeNull();
    expect(input.pupil_capacity).toBeNull();
    expect(input.has_cafeteria_mpr).toBeNull();
    expect(input.has_library).toBeNull();
    expect(input.has_gymnasium).toBeNull();
    expect(input.fit_rating).toBeNull();
    expect(input.deferred_maintenance_certified_at).toBeNull();
    expect(facilityGrantDataSchema.safeParse(input).success).toBe(true);
  });

  it('round-trips a filled row', () => {
    const row = {
      cds_school_code: '1234567',
      grade_span: 'K-5',
      enrollment: 412,
      pupil_capacity: 500,
      enrollment_5yr_projection: 430,
      has_cafeteria_mpr: true,
      has_library: false,
      has_gymnasium: null,
      on_military_installation: true,
      fit_score: 87.5,
      fit_inspection_date: '2026-03-14',
      fit_rating: 'good',
      lcap_priority1_narrative: 'Facilities in good repair.',
      deferred_maintenance_certified_at: '2026-06-30T12:00:00.000Z',
    };
    const input = facilityGrantInputFromForm(facilityGrantFormFromRow(row));
    expect(input).toEqual(row);
    expect(facilityGrantDataSchema.safeParse(input).success).toBe(true);
  });

  it('accepts thousands separators in counts', () => {
    const form = { ...facilityGrantFormFromRow({}), enrollment: '1,250' };
    expect(facilityGrantInputFromForm(form).enrollment).toBe(1250);
  });

  it('reports a mistyped number instead of dropping it', () => {
    const form = { ...facilityGrantFormFromRow({}), enrollment: 'about 400' };
    const result = facilityGrantDataSchema.safeParse(facilityGrantInputFromForm(form));
    expect(result.success).toBe(false);
    if (!result.success) expect(result.error.issues[0].message).toBe('Enter a whole number');
  });

  it('rejects a FIT score outside 0 to 100 and a fractional head count', () => {
    expect(facilityGrantDataSchema.safeParse({ fit_score: 101 }).success).toBe(false);
    expect(facilityGrantDataSchema.safeParse({ enrollment: 12.5 }).success).toBe(false);
    expect(facilityGrantDataSchema.safeParse({ enrollment: -1 }).success).toBe(false);
  });

  it('rejects columns that are not grant data', () => {
    expect(facilityGrantDataSchema.safeParse({ district_id: 'x' }).success).toBe(false);
    expect(facilityGrantDataSchema.safeParse({ name: 'Renamed' }).success).toBe(false);
    expect(facilityGrantDataSchema.safeParse({}).success).toBe(false);
  });
});

describe('building grant data form', () => {
  it('maps a missing construction type to not recorded, and back to null', () => {
    const form = buildingGrantFormFromRow({ construction_type: null });
    expect(form.construction_type).toBe(NOT_RECORDED);
    expect(buildingGrantInputFromForm(form).construction_type).toBeNull();
  });

  it('ignores a stored construction type outside the allowed list', () => {
    expect(buildingGrantFormFromRow({ construction_type: 'tilt-up' }).construction_type).toBe(NOT_RECORDED);
  });

  it('round-trips a filled row, keeping only the loading categories that have a count', () => {
    const row = {
      construction_type: 'portable',
      is_instructional: true,
      last_modernization_date: '2001-08-15',
      last_modernization_opsc_app: '57/12345-00-001',
      dsa_closeout_status: 'certified',
      dsa_certification_date: '2002-01-10',
      loaded_classroom_count: 6,
      classroom_loading_breakdown: { k_6: 4, severe_sdc: 2 },
    };
    const input = buildingGrantInputFromForm(buildingGrantFormFromRow(row));
    expect(input).toEqual(row);
    expect(buildingGrantDataSchema.safeParse(input).success).toBe(true);
  });

  it('stores no breakdown when every category is blank', () => {
    const input = buildingGrantInputFromForm(buildingGrantFormFromRow({ classroom_loading_breakdown: null }));
    expect(input.classroom_loading_breakdown).toBeNull();
  });

  it('rejects an impossible date and an unknown loading category', () => {
    expect(buildingGrantDataSchema.safeParse({ last_modernization_date: '2026-13-40' }).success).toBe(false);
    expect(
      buildingGrantDataSchema.safeParse({ classroom_loading_breakdown: { preschool: 2 } }).success
    ).toBe(false);
    expect(buildingGrantDataSchema.safeParse({ year_built: 1990 }).success).toBe(false);
  });
});

describe('changedFields', () => {
  it('returns nothing when the form was not touched', () => {
    const before = buildingGrantInputFromForm(buildingGrantFormFromRow({ construction_type: 'permanent' }));
    expect(changedFields(before, { ...before })).toEqual({});
  });

  it('returns only the edited fields', () => {
    const form = buildingGrantFormFromRow({ construction_type: null, loaded_classroom_count: 3 });
    const before = buildingGrantInputFromForm(form);
    const after = buildingGrantInputFromForm({ ...form, construction_type: 'modular' });
    expect(changedFields(before, after)).toEqual({ construction_type: 'modular' });
  });

  it('sees a cleared value and a changed breakdown', () => {
    const form = buildingGrantFormFromRow({
      loaded_classroom_count: 3,
      classroom_loading_breakdown: { k_6: 3 },
    });
    const before = buildingGrantInputFromForm(form);
    const after = buildingGrantInputFromForm({
      ...form,
      loaded_classroom_count: '',
      classroom_loading: { ...form.classroom_loading, k_6: '2' },
    });
    expect(changedFields(before, after)).toEqual({
      loaded_classroom_count: null,
      classroom_loading_breakdown: { k_6: 2 },
    });
  });

  it('keeps a mistyped number so validation can report it', () => {
    const form = facilityGrantFormFromRow({});
    const before = facilityGrantInputFromForm(form);
    const after = facilityGrantInputFromForm({ ...form, pupil_capacity: 'lots' });
    const changes = changedFields(before, after);
    expect(Object.keys(changes)).toEqual(['pupil_capacity']);
    expect(facilityGrantDataSchema.safeParse(changes).success).toBe(false);
  });
});

describe('grantDataIssue', () => {
  function issueFor(schema: typeof facilityGrantDataSchema | typeof buildingGrantDataSchema, input: unknown) {
    const result = schema.safeParse(input);
    return result.success ? null : grantDataIssue(result.error);
  }

  it('names the field the way the form labels it', () => {
    expect(issueFor(facilityGrantDataSchema, { enrollment: 99_999_999 })).toBe(
      'Current enrollment: Enter a number up to 10,000,000'
    );
    expect(issueFor(facilityGrantDataSchema, { fit_score: 140 })).toBe('FIT score: Enter a number from 0 to 100');
    expect(issueFor(buildingGrantDataSchema, { loaded_classroom_count: 2.5 })).toBe(
      'Loaded classrooms: Enter a whole number'
    );
  });

  it('names the loading category inside the breakdown', () => {
    expect(issueFor(buildingGrantDataSchema, { classroom_loading_breakdown: { k_6: -1 } })).toBe(
      'Classrooms, Grades K-6: Cannot be negative'
    );
  });
});
