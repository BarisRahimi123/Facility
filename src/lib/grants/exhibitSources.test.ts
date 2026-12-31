import { describe, expect, it } from 'vitest';
import { ExhibitRoles, ProjectLinkTypes, type CapitalProjectLink } from '@/types/grants';
import {
  buildingItem,
  buildingPhotoItem,
  buildingSystemItem,
  documentItem,
  facilityPhotoItem,
  loadExhibitSources,
  maintenanceTaskItem,
  renovationItem,
  resolveProjectLinks,
} from './exhibitSources';
import type { SnapshotClient, SnapshotRow } from './snapshot';

const FACILITY_ID = '11111111-1111-4111-8111-111111111111';
const BUILDING_ID = '22222222-2222-4222-8222-222222222222';
const OTHER_FACILITY_ID = '99999999-9999-4999-8999-999999999999';

interface TableResult {
  data: SnapshotRow[] | null;
  error: { message: string } | null;
}

/** Minimal stand-in for the query builder: every filter returns the same canned table result. */
function fakeClient(tables: Record<string, TableResult>): { client: SnapshotClient; read: string[] } {
  const read: string[] = [];
  const client = {
    from(table: string) {
      read.push(table);
      const result = tables[table] ?? { data: [], error: null };
      const builder: Record<string, unknown> = {};
      for (const method of ['select', 'eq', 'in', 'or', 'order']) builder[method] = () => builder;
      builder.then = (resolve: (value: TableResult) => unknown) => Promise.resolve(result).then(resolve);
      return builder;
    },
  };
  return { client: client as unknown as SnapshotClient, read };
}

function link(overrides: Partial<CapitalProjectLink>): CapitalProjectLink {
  return {
    id: 'link-1',
    district_id: 'district-1',
    project_id: 'project-1',
    link_type: ProjectLinkTypes.DOCUMENT,
    linked_id: 'doc-1',
    exhibit_role: ExhibitRoles.COST_ESTIMATE,
    title: null,
    alt_text: null,
    notes: null,
    sort_order: 0,
    public_safe_attested: false,
    public_safe_attested_by: null,
    public_safe_attested_at: null,
    created_by: null,
    created_at: '2026-12-01T00:00:00.000Z',
    ...overrides,
  } as CapitalProjectLink;
}

describe('exhibit source mappers', () => {
  it('labels a photo by its description, then its file name', () => {
    expect(facilityPhotoItem({ id: 'p1', description: 'Roof ponding', file_name: 'a.jpg', url: 'u' })).toMatchObject({
      link_type: ProjectLinkTypes.FACILITY_PHOTO,
      label: 'Roof ponding',
      detail: 'a.jpg',
      image_url: 'u',
      href: 'u',
    });
    expect(facilityPhotoItem({ id: 'p2', description: '', file_name: 'b.jpg', url: 'u' }).label).toBe('b.jpg');
    expect(facilityPhotoItem({ id: 'p3' }).label).toBe('Site photo');
  });

  it('carries the building name on building rows', () => {
    const photo = buildingPhotoItem({ id: 'bp', building_id: BUILDING_ID, file_name: 'c.jpg', url: 'u' }, 'Wing A');
    expect(photo.detail).toBe('Wing A');
    expect(photo.building_id).toBe(BUILDING_ID);

    const doc = documentItem({ id: 'd', name: 'Estimate', category: 'Budget', file_url: 'f' }, 'Wing A');
    expect(doc).toMatchObject({ label: 'Estimate', detail: 'Budget · Wing A', href: 'f', image_url: null });
  });

  it('links work orders, renovations, systems, and buildings to in-app pages', () => {
    expect(maintenanceTaskItem({ id: 't', title: 'Leak', status: 'in_progress', priority: 'high' }, null)).toMatchObject({
      label: 'Leak',
      detail: 'in progress · high',
      href: '/maintenance',
    });
    expect(
      renovationItem({ id: 'r', building_id: BUILDING_ID, scope_of_work: 'Reroof', status: 'completed' }, FACILITY_ID, 'Wing A')
    ).toMatchObject({ label: 'Reroof', href: `/facility/${FACILITY_ID}/buildings/${BUILDING_ID}` });
    expect(
      buildingSystemItem({ id: 's', building_id: BUILDING_ID, name: 'Boiler', system_type: 'HVAC', condition: 'Poor' }, FACILITY_ID, 'Wing A')
    ).toMatchObject({ label: 'Boiler', detail: 'HVAC · Poor · Wing A' });
    expect(buildingItem({ id: BUILDING_ID, name: 'Wing A', building_number: '3' }, FACILITY_ID)).toMatchObject({
      label: 'Wing A',
      detail: '3',
      href: `/facility/${FACILITY_ID}/buildings/${BUILDING_ID}`,
    });
  });
});

describe('loadExhibitSources', () => {
  const buildings = [{ id: BUILDING_ID, name: 'Wing A' }];

  it('reads the five live source tables and maps their rows', async () => {
    const { client, read } = fakeClient({
      facility_photos: { data: [{ id: 'p1', facility_id: FACILITY_ID, file_name: 'a.jpg', url: 'u' }], error: null },
      building_photos: { data: [{ id: 'bp1', building_id: BUILDING_ID, file_name: 'b.jpg', url: 'u' }], error: null },
      documents: { data: [{ id: 'd1', facility_id: FACILITY_ID, name: 'Estimate', file_url: 'f' }], error: null },
      maintenance_tasks: { data: [{ id: 't1', building_id: BUILDING_ID, title: 'Leak' }], error: null },
      renovations: { data: [{ id: 'r1', building_id: BUILDING_ID, scope_of_work: 'Reroof' }], error: null },
    });

    const sources = await loadExhibitSources(client, FACILITY_ID, buildings);

    expect([...read].sort()).toEqual([
      'building_photos',
      'documents',
      'facility_photos',
      'maintenance_tasks',
      'renovations',
    ]);
    expect(sources.unavailable).toEqual([]);
    expect(sources.items.map((item) => item.id).sort()).toEqual(['bp1', 'd1', 'p1', 'r1', 't1']);
  });

  it('reports a table it cannot read and substitutes nothing for it', async () => {
    const { client } = fakeClient({
      maintenance_tasks: { data: null, error: { message: 'relation "maintenance_tasks" does not exist' } },
      documents: { data: [{ id: 'd1', facility_id: FACILITY_ID, name: 'Estimate' }], error: null },
    });

    const sources = await loadExhibitSources(client, FACILITY_ID, buildings);

    expect(sources.unavailable).toEqual([ProjectLinkTypes.MAINTENANCE_TASK]);
    expect(sources.items.some((item) => item.link_type === ProjectLinkTypes.MAINTENANCE_TASK)).toBe(false);
    expect(sources.items.map((item) => item.id)).toEqual(['d1']);
  });

  it('drops a row that belongs to another school', async () => {
    const { client } = fakeClient({
      documents: {
        data: [
          { id: 'mine', facility_id: FACILITY_ID, name: 'Ours' },
          { id: 'theirs', facility_id: OTHER_FACILITY_ID, building_id: null, name: 'Not ours' },
        ],
        error: null,
      },
    });

    const sources = await loadExhibitSources(client, FACILITY_ID, buildings);
    expect(sources.items.map((item) => item.id)).toEqual(['mine']);
  });

  it('does not read building tables when the school has no buildings', async () => {
    const { client, read } = fakeClient({});
    await loadExhibitSources(client, FACILITY_ID, []);
    expect(read).not.toContain('building_photos');
    expect(read).not.toContain('renovations');
  });
});

describe('resolveProjectLinks', () => {
  const sources = [
    documentItem({ id: 'doc-1', name: 'Estimate' }, null),
    facilityPhotoItem({ id: 'doc-1', file_name: 'same-id.jpg' }),
  ];

  it('pairs a link with the live row of the same kind and id', () => {
    const [resolved] = resolveProjectLinks([link({})], sources);
    expect(resolved.source?.label).toBe('Estimate');
  });

  it('does not match a row of another kind that shares the id', () => {
    const [resolved] = resolveProjectLinks(
      [link({ link_type: ProjectLinkTypes.FACILITY_PHOTO, exhibit_role: ExhibitRoles.DEFICIENCY_PHOTO })],
      sources
    );
    expect(resolved.source?.label).toBe('same-id.jpg');
  });

  it('leaves the source empty when the linked row is gone', () => {
    const [resolved] = resolveProjectLinks([link({ linked_id: 'deleted' })], sources);
    expect(resolved.source).toBeNull();
  });
});
