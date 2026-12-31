// Display text for grant packets. Pure data: safe to import from server or client code.

import type { Prop2MissingField } from '@/lib/grants/eligibility';
import { GrantPacketStatuses, type GrantPacketStatus } from '@/types/grants';

export const GRANT_PACKET_STATUS_LABELS: Record<GrantPacketStatus, string> = {
  [GrantPacketStatuses.DRAFT]: 'Draft',
  [GrantPacketStatuses.READY]: 'Ready to submit',
  [GrantPacketStatuses.EXPORTED]: 'Exported',
};

export const PROP2_INPUT_LABELS: Record<Prop2MissingField, string> = {
  gross_bonding_capacity: 'Gross bonding capacity',
  total_enrollment: 'District total enrollment',
  lcff_upp_pct: 'LCFF unduplicated pupil percentage',
};

const countFormat = new Intl.NumberFormat('en-US');
const percentFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 2 });

export function formatCount(value: number | null | undefined): string | null {
  return value === null || value === undefined ? null : countFormat.format(value);
}

export function formatPercent(value: number | null | undefined): string | null {
  return value === null || value === undefined ? null : `${percentFormat.format(value)}%`;
}

export function formatYesNo(value: boolean | null | undefined): string | null {
  return value === null || value === undefined ? null : value ? 'Yes' : 'No';
}

/** State share first, for example "62% state / 38% local". */
export function formatShare(share: { state_pct: number; local_pct: number }): string {
  return `${share.state_pct}% state / ${share.local_pct}% local`;
}
