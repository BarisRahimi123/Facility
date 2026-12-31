// The facts a packet stored when it was created or last refreshed, and whether
// the live school records have moved on since then. Pure functions.

import { FACTS_SNAPSHOT_VERSION, type GrantFactsSnapshot } from './snapshot';

/** Reads `grant_packets.facts_snapshot`. Null for `{}` or a snapshot from another version. */
export function readStoredSnapshot(raw: unknown): GrantFactsSnapshot | null {
  if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Partial<GrantFactsSnapshot>;
  const hasShape =
    candidate.version === FACTS_SNAPSHOT_VERSION &&
    typeof candidate.project === 'object' &&
    candidate.project !== null &&
    typeof candidate.district === 'object' &&
    candidate.district !== null &&
    typeof candidate.facility === 'object' &&
    candidate.facility !== null &&
    Array.isArray(candidate.buildings) &&
    Array.isArray(candidate.gaps) &&
    typeof candidate.prop2_match === 'object' &&
    candidate.prop2_match !== null &&
    typeof candidate.master_plan === 'object' &&
    candidate.master_plan !== null;
  return hasShape ? (candidate as GrantFactsSnapshot) : null;
}

// JSONB does not keep key order, so compare with sorted keys.
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(record).sort()) {
      if (record[key] !== undefined) sorted[key] = canonical(record[key]);
    }
    return sorted;
  }
  return value;
}

/** The snapshot without its capture time, in a form that compares equal for equal facts. */
export function snapshotFingerprint(snapshot: GrantFactsSnapshot): string {
  return JSON.stringify(canonical({ ...snapshot, captured_at: undefined, as_of_date: undefined }));
}

/** True when the stored facts no longer match the live records, or nothing usable is stored. */
export function isSnapshotStale(stored: GrantFactsSnapshot | null, live: GrantFactsSnapshot): boolean {
  if (!stored) return true;
  return snapshotFingerprint(stored) !== snapshotFingerprint(live);
}
