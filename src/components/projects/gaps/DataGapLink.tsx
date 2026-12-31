'use client';

import { useState } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import type { SnapshotRow } from '@/lib/grants/snapshot';
import type { Facility } from '@/types/facility';

// The real editors from the facility and building pages. Loaded only when a
// gap link is used, so the workspace does not ship them up front.
const EditFacilityModal = dynamic(() => import('@/components/facility/EditFacilityModal'), { ssr: false });
const EditBuildingModal = dynamic(() => import('@/components/building/EditBuildingModal'), { ssr: false });

export const DataGapKinds = {
  FACILITY: 'facility',
  BUILDING: 'building',
} as const;
export type DataGapKind = typeof DataGapKinds[keyof typeof DataGapKinds];

interface DataGapLinkProps {
  kind: DataGapKind;
  /** Live `facilities` or `buildings` row, exactly as the editor expects it. */
  row: SnapshotRow | null;
  /** Visible link text, for example "Add construction type". */
  label: string;
  /** Name of the school or building, for screen readers. */
  recordName: string;
  /** True when the missing value lives in the grant and master-plan section of the editor. */
  focusGrantData?: boolean;
}

/**
 * A missing source value, shown as a link that opens the real editor for the
 * record. The value is then saved on the school or building itself, and the
 * workspace reloads from the database. Renders nothing without a row to edit.
 */
export function DataGapLink({ kind, row, label, recordName, focusGrantData = false }: DataGapLinkProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);

  if (!row) return null;

  function handleClose() {
    setIsOpen(false);
    router.refresh();
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-label={`${label} for ${recordName}`}
        className="text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm"
      >
        {label}
      </button>
      {isOpen && kind === DataGapKinds.FACILITY && (
        <EditFacilityModal
          facility={row as unknown as Facility}
          isOpen
          onClose={handleClose}
          onUpdate={() => undefined}
          focusGrantData={focusGrantData}
        />
      )}
      {isOpen && kind === DataGapKinds.BUILDING && (
        <EditBuildingModal building={row} isOpen onClose={handleClose} focusGrantData={focusGrantData} />
      )}
    </>
  );
}
