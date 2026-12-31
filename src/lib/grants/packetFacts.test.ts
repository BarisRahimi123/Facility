import { describe, expect, it } from 'vitest';
import { isSnapshotStale, readStoredSnapshot, snapshotFingerprint } from './packetFacts';
import { assembleFactsSnapshot, type SnapshotRow, type SnapshotSourceRows } from './snapshot';

function rows(building: SnapshotRow = {}): SnapshotSourceRows {
  return {
    project: {
      id: 'project-1',
      district_id: 'district-1',
      facility_id: 'facility-1',
      name: 'Lincoln roof',
      project_type: 'modernization',
      status: 'draft',
      funding_path: 'grant',
      financial_hardship: false,
    },
    district: { id: 'district-1', name: 'Lincoln Unified', total_enrollment: 10000 },
    facility: { id: 'facility-1', district_id: 'district-1', name: 'Lincoln Elementary', enrollment: 410 },
    buildings: [
      { id: 'building-1', facility_id: 'facility-1', name: 'Building A', construction_type: 'permanent', year_built: 1990, ...building },
    ],
    systems: [],
    links: [],
  };
}

const capturedJune = new Date('2026-06-15T19:00:00Z');
const capturedJuly = new Date('2026-07-20T19:00:00Z');

/** What PostgreSQL JSONB hands back: the same data, with keys in a different order. */
function reorderKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(reorderKeys);
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .reverse()
        .map(([key, child]) => [key, reorderKeys(child)])
    );
  }
  return value;
}

describe('readStoredSnapshot', () => {
  it('returns null for an empty or malformed column', () => {
    for (const raw of [null, undefined, {}, [], 'text', { version: 1 }, { version: 1, project: {}, district: {} }]) {
      expect(readStoredSnapshot(raw)).toBeNull();
    }
  });

  it('returns null for a snapshot written by another version', () => {
    const snapshot = assembleFactsSnapshot(rows(), capturedJune);
    expect(readStoredSnapshot({ ...snapshot, version: 999 })).toBeNull();
  });

  it('reads a snapshot that went through JSON', () => {
    const snapshot = assembleFactsSnapshot(rows(), capturedJune);
    const stored = JSON.parse(JSON.stringify(snapshot));
    expect(readStoredSnapshot(stored)).toEqual(stored);
  });
});

describe('isSnapshotStale', () => {
  it('is stale when nothing usable is stored', () => {
    expect(isSnapshotStale(null, assembleFactsSnapshot(rows(), capturedJune))).toBe(true);
  });

  it('is not stale when only the capture time differs', () => {
    const stored = assembleFactsSnapshot(rows(), capturedJune);
    const live = assembleFactsSnapshot(rows(), capturedJuly);
    expect(stored.captured_at).not.toBe(live.captured_at);
    expect(isSnapshotStale(stored, live)).toBe(false);
  });

  it('is not stale when the stored JSON comes back with keys in another order', () => {
    const live = assembleFactsSnapshot(rows(), capturedJune);
    const stored = readStoredSnapshot(reorderKeys(JSON.parse(JSON.stringify(live))));
    expect(stored).not.toBeNull();
    expect(isSnapshotStale(stored, live)).toBe(false);
  });

  it('is stale when a school or building value has changed', () => {
    const stored = assembleFactsSnapshot(rows(), capturedJune);
    expect(isSnapshotStale(stored, assembleFactsSnapshot(rows({ year_built: 1991 }), capturedJune))).toBe(true);
    expect(isSnapshotStale(stored, assembleFactsSnapshot(rows({ construction_type: 'portable' }), capturedJune))).toBe(true);
  });

  it('is stale when a new year changes a building age hint', () => {
    const stored = assembleFactsSnapshot(rows({ year_built: 2001 }), new Date('2026-06-15T19:00:00Z'));
    const live = assembleFactsSnapshot(rows({ year_built: 2001 }), new Date('2027-06-15T19:00:00Z'));
    expect(stored.buildings[0].eligibility.status).not.toBe(live.buildings[0].eligibility.status);
    expect(isSnapshotStale(stored, live)).toBe(true);
  });
});

describe('snapshotFingerprint', () => {
  it('ignores undefined values, which JSON storage drops', () => {
    const snapshot = assembleFactsSnapshot(rows(), capturedJune);
    const withUndefined = { ...snapshot, project: { ...snapshot.project, extra: undefined } };
    expect(snapshotFingerprint(withUndefined as typeof snapshot)).toBe(snapshotFingerprint(snapshot));
  });
});
