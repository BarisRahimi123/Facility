'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { refreshGrantPacketSnapshot } from '@/app/actions/capital-projects';
import { Button } from '@/components/ui/button';
import { formatCalendarDate } from '@/lib/grants/labels';

interface StalePacketFactsBannerProps {
  packetId: string;
  capturedAt: string | null;
  /** False when the packet holds no usable facts yet. */
  hasStoredFacts: boolean;
  canWrite: boolean;
  /** True on the print view, which shows the stored facts itself. */
  isPrintView?: boolean;
}

/**
 * The print view and the export use the facts stored in the packet. This
 * banner appears when the live records have changed since they were stored.
 */
export function StalePacketFactsBanner({
  packetId,
  capturedAt,
  hasStoredFacts,
  canWrite,
  isPrintView = false,
}: StalePacketFactsBannerProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const capturedDate = formatCalendarDate(capturedAt);

  function handleRefresh() {
    setError(null);
    startTransition(async () => {
      const result = await refreshGrantPacketSnapshot(packetId);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success('Packet facts updated');
      router.refresh();
    });
  }

  return (
    <section
      aria-label="Packet facts are out of date"
      className="flex flex-col gap-3 rounded-md border border-warning/50 bg-warning/10 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="space-y-1 text-sm">
        <p className="font-semibold text-foreground">
          {hasStoredFacts
            ? 'The school records have changed since this packet stored its facts'
            : 'This packet has not stored its facts yet'}
        </p>
        <p className="text-muted-foreground">
          {isPrintView
            ? 'The readiness score uses the live records. The facts printed below are the ones stored in the packet'
            : 'This page and the readiness score use the live records. The print view and the export use the facts stored in the packet'}
          {capturedDate ? `, last updated ${capturedDate}` : ''}.
          {!canWrite && ' A district admin or site manager can update them.'}
        </p>
        {error && (
          <p role="alert" className="text-destructive">
            {error}
          </p>
        )}
      </div>
      {canWrite && (
        <Button type="button" variant="outline" onClick={handleRefresh} disabled={isPending} className="shrink-0">
          {isPending ? 'Updating…' : 'Update packet facts'}
        </Button>
      )}
    </section>
  );
}
