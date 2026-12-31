import { readFile } from 'fs/promises';
import path from 'path';
import { fileURLToPath } from 'url';
import { describe, expect, it } from 'vitest';
import {
  FACTS_SNAPSHOT_VERSION,
  SNAPSHOT_SOURCE_TABLES,
  assembleFactsSnapshot,
  buildFactsSnapshot,
  type SnapshotClient,
  type SnapshotRow,
  type SnapshotSourceRows,
} from './snapshot';

const asOf = new Date('2026-06-15T19:00:00Z');

const districtA = 'district-a';
const districtB = 'district-b';
const facilityA = 'facility-a';
const facilityB = 'facility-b';
const projectA = 'project-a';

interface FakeTables {
  [table: string]: SnapshotRow[];
}

/** Minimal stand-in for the Supabase query builder: filters rows held in memory. */
function fakeClient(tables: FakeTables) {
  const queried: string[] = [];
  const from = (table: string) => {
    queried.push(table);
    let rows = [...(tables[table] ?? [])];
    const builder = {
      select: () => builder,
      eq: (column: string, value: unknown) => {
        rows = rows.filter((row) => row[column] === value);
        return builder;
      },
      in: (column: string, values: unknown[]) => {
        rows = rows.filter((row) => values.includes(row[column]));
        return builder;
      },
      order: (column: string) => {
        rows.sort((a, b) => String(a[column]).localeCompare(String(b[column])));
        return builder;
      },
      maybeSingle: async () => ({ data: rows[0] ?? null, error: null }),
      then: (resolve: (result: { data: SnapshotRow[]; error: null }) => unknown) =>
        resolve({ data: rows, error: null }),
    };
    return builder;
  };
  return { client: { from } as unknown as SnapshotClient, queried };
}

function liveTables(): FakeTables {
  return {
    districts: [
      {
        id: districtA,
        name: 'District A',
        cds_district_code: '01612590000000',
        county: 'Alameda',
        assessed_value: '4000000000.00',
        gross_bonding_capacity: '50000000.00',
        lcff_upp_pct: '82.50',
        total_enrollment: 10000,
        uses_pla_default: true,
      },
      { id: districtB, name: 'District B', gross_bonding_capacity: 1, lcff_upp_pct: 1, total_enrollment: 1 },
    ],
    facilities: [
      {
        id: facilityA,
        district_id: districtA,
        name: 'Lincoln Elementary',
        address: '1 Main St',
        facility_type: 'Elementary School',
        square_footage: null,
        total_square_footage: 48000,
        enrollment: 410,
        pupil_capacity: 500,
        has_cafeteria_mpr: true,
        has_library: null,
        has_gymnasium: false,
        on_military_installation: false,
      },
      { id: facilityB, district_id: districtB, name: 'District B School', square_footage: 9999 },
    ],
    buildings: [
      {
        id: 'building-a1',
        facility_id: facilityA,
        name: 'Building A',
        construction_type: 'permanent',
        year_built: 1998,
        gross_sq_ft: '12000.00',
        square_footage: 11000,
        dsa_application_numbers: ['01-123456'],
        classroom_loading_breakdown: { k_6: 8 },
      },
      {
        id: 'building-a2',
        facility_id: facilityA,
        name: 'Building B',
        construction_type: null,
        year_built: null,
        construction_date: null,
        square_footage: 900,
      },
      {
        id: 'building-b1',
        facility_id: facilityB,
        name: 'District B Building',
        construction_type: 'permanent',
        year_built: 1950,
      },
    ],
    building_systems: [
      { id: 'system-a1', building_id: 'building-a1', system_type: 'HVAC', name: 'Rooftop unit', condition: 'Poor' },
      { id: 'system-b1', building_id: 'building-b1', system_type: 'Roofing', name: 'District B roof' },
    ],
    capital_projects: [
      {
        id: projectA,
        district_id: districtA,
        facility_id: facilityA,
        name: 'Lincoln modernization',
        project_type: 'modernization',
        status: 'draft',
        funding_path: 'both',
        estimated_total_cost: '2500000.00',
        financial_hardship: false,
        uses_pla: null,
        target_application_date: '2027-06-01',
      },
    ],
    capital_project_links: [
      {
        id: 'link-1',
        district_id: districtA,
        project_id: projectA,
        link_type: 'building',
        linked_id: 'building-a1',
        exhibit_role: 'scope',
      },
      // A link that points at another district's building must be ignored.
      {
        id: 'link-2',
        district_id: districtA,
        project_id: projectA,
        link_type: 'building',
        linked_id: 'building-b1',
        exhibit_role: 'scope',
      },
    ],
  };
}

describe('buildFactsSnapshot', () => {
  it('reads only the live source tables', async () => {
    const { client, queried } = fakeClient(liveTables());
    await buildFactsSnapshot(client, projectA, asOf);
    expect(new Set(queried)).toEqual(new Set(SNAPSHOT_SOURCE_TABLES));
  });

  it('never imports mock data', async () => {
    const source = await readFile(
      path.join(path.dirname(fileURLToPath(import.meta.url)), 'snapshot.ts'),
      'utf8'
    );
    const imports = source.split('\n').filter((line) => /^\s*(import|export)\b.*\bfrom\b/.test(line) || /^}\s*from\b/.test(line));
    expect(imports.length).toBeGreaterThan(0);
    expect(imports.join('\n')).not.toMatch(/mock/i);
  });

  it('captures district, facility, and project facts', async () => {
    const { client } = fakeClient(liveTables());
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);

    expect(snapshot.version).toBe(FACTS_SNAPSHOT_VERSION);
    expect(snapshot.captured_at).toBe(asOf.toISOString());
    expect(snapshot.as_of_date).toBe('2026-06-15');
    expect(snapshot.district).toMatchObject({
      id: districtA,
      cds_district_code: '01612590000000',
      gross_bonding_capacity: 50_000_000,
      lcff_upp_pct: 82.5,
      total_enrollment: 10_000,
    });
    expect(snapshot.facility).toMatchObject({ id: facilityA, name: 'Lincoln Elementary', enrollment: 410 });
    expect(snapshot.project).toMatchObject({
      id: projectA,
      funding_path: 'both',
      estimated_total_cost: 2_500_000,
    });
  });

  it('falls back to total_square_footage when square_footage is empty', async () => {
    const { client } = fakeClient(liveTables());
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);
    expect(snapshot.facility.square_footage).toBe(48_000);
  });

  it('prefers facilities.square_footage when it is set', async () => {
    const tables = liveTables();
    tables.facilities[0].square_footage = 51_000;
    const { client } = fakeClient(tables);
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);
    expect(snapshot.facility.square_footage).toBe(51_000);
  });

  it('includes only buildings and systems of the project facility', async () => {
    const { client } = fakeClient(liveTables());
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);

    expect(snapshot.buildings.map((building) => building.id)).toEqual(['building-a1', 'building-a2']);
    expect(snapshot.buildings[0].systems.map((system) => system.id)).toEqual(['system-a1']);
    expect(JSON.stringify(snapshot)).not.toContain('District B');
  });

  it('marks scope buildings and ignores links to buildings outside the facility', async () => {
    const { client } = fakeClient(liveTables());
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);
    expect(snapshot.buildings.map((building) => [building.id, building.in_scope])).toEqual([
      ['building-a1', true],
      ['building-a2', false],
    ]);
  });

  it('computes eligibility per building from live values', async () => {
    const { client } = fakeClient(liveTables());
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);
    const [eligible, unknown] = snapshot.buildings;

    expect(eligible.square_footage).toBe(12_000);
    expect(eligible.eligibility.status).toBe('eligible');
    expect(eligible.eligibility.age_years).toBe(28);
    expect(unknown.eligibility.status).toBe('missing_data');
    expect(unknown.square_footage).toBe(900);
  });

  it('applies the military 10-year rule from the facility', async () => {
    const tables = liveTables();
    tables.facilities[0].on_military_installation = true;
    tables.buildings[0].year_built = 2015;
    const { client } = fakeClient(tables);
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);
    expect(snapshot.buildings[0].eligibility.rule).toBe('military_at_least_10');
    expect(snapshot.buildings[0].eligibility.status).toBe('eligible');
  });

  it('uses the district PLA default when the project leaves it unset', async () => {
    const { client } = fakeClient(liveTables());
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);
    expect(snapshot.project.uses_pla).toBe(true);
    expect(snapshot.project.uses_pla_source).toBe('district_default');
    // $5,000 per pupil (4) + 82.5% UPP (8) + PLA (2)
    expect(snapshot.prop2_match.total_points).toBe(14);
    expect(snapshot.prop2_match.project_share).toEqual({ state_pct: 65, local_pct: 35 });
  });

  it('lets the project override the district PLA default', async () => {
    const tables = liveTables();
    tables.capital_projects[0].uses_pla = false;
    const { client } = fakeClient(tables);
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);
    expect(snapshot.project.uses_pla).toBe(false);
    expect(snapshot.project.uses_pla_source).toBe('project');
    expect(snapshot.prop2_match.total_points).toBe(12);
  });

  it('carries the master plan banner for the target date', async () => {
    const { client } = fakeClient(liveTables());
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);
    expect(snapshot.master_plan.requirement).toBe('sab_50_mp');
  });

  it('lists gaps instead of inventing values', async () => {
    const tables = liveTables();
    tables.districts[0].gross_bonding_capacity = null;
    const { client } = fakeClient(tables);
    const snapshot = await buildFactsSnapshot(client, projectA, asOf);

    expect(snapshot.gaps).toEqual([
      expect.objectContaining({ scope: 'district', record_id: districtA, field: 'gross_bonding_capacity' }),
      expect.objectContaining({ scope: 'facility', record_id: facilityA, field: 'has_library' }),
      expect.objectContaining({ scope: 'building', record_id: 'building-a2', field: 'construction_type' }),
      expect.objectContaining({ scope: 'building', record_id: 'building-a2', field: 'year_built' }),
    ]);
    expect(snapshot.prop2_match.status).toBe('missing_data');
    expect(snapshot.buildings[1].construction_type).toBeNull();
    expect(snapshot.buildings[1].year_built).toBeNull();
  });

  it('fails when the project does not exist', async () => {
    const { client } = fakeClient(liveTables());
    await expect(buildFactsSnapshot(client, 'missing', asOf)).rejects.toThrow('Capital project not found');
  });

  it('fails when the project facility belongs to another district', async () => {
    const tables = liveTables();
    tables.capital_projects[0].facility_id = facilityB;
    const { client } = fakeClient(tables);
    await expect(buildFactsSnapshot(client, projectA, asOf)).rejects.toThrow(
      'The project facility was not found in the project district'
    );
  });
});

describe('assembleFactsSnapshot', () => {
  function sourceRows(): SnapshotSourceRows {
    const tables = liveTables();
    return {
      project: tables.capital_projects[0],
      district: tables.districts[0],
      facility: tables.facilities[0],
      buildings: tables.buildings,
      systems: tables.building_systems,
      links: tables.capital_project_links,
    };
  }

  it('drops buildings and systems from other facilities even if they are passed in', () => {
    const snapshot = assembleFactsSnapshot(sourceRows(), asOf);
    expect(snapshot.buildings.map((building) => building.id)).toEqual(['building-a1', 'building-a2']);
    expect(snapshot.buildings.flatMap((building) => building.systems.map((system) => system.id))).toEqual([
      'system-a1',
    ]);
  });

  it('refuses a facility from another district', () => {
    const rows = sourceRows();
    rows.facility = { ...rows.facility, district_id: districtB };
    expect(() => assembleFactsSnapshot(rows, asOf)).toThrow('does not belong to the project district');
  });

  it('refuses a facility with no district', () => {
    const rows = sourceRows();
    rows.facility = { ...rows.facility, district_id: null };
    expect(() => assembleFactsSnapshot(rows, asOf)).toThrow('does not belong to the project district');
  });

  it('refuses a mismatched district row', () => {
    const rows = sourceRows();
    rows.district = liveTables().districts[1];
    expect(() => assembleFactsSnapshot(rows, asOf)).toThrow('does not match the project district');
  });

  it('is plain JSON, ready for grant_packets.facts_snapshot', () => {
    const snapshot = assembleFactsSnapshot(sourceRows(), asOf);
    expect(JSON.parse(JSON.stringify(snapshot))).toEqual(snapshot);
  });
});
