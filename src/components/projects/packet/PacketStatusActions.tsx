'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Download, Printer } from 'lucide-react';
import toast from 'react-hot-toast';
import { setGrantPacketStatus } from '@/app/actions/grant-packets';
import { Button } from '@/components/ui/button';
import { GrantPacketStatuses, type GrantPacketStatus } from '@/types/grants';

interface PacketStatusActionsProps {
  packetId: string;
  status: GrantPacketStatus;
  /** Readiness is at or above the minimum, as computed on the server. */
  canBeReady: boolean;
  canWrite: boolean;
  printHref: string;
  exportHref: string;
}

/** Print, download, and the ready / draft switch for one packet. */
export function PacketStatusActions({
  packetId,
  status,
  canBeReady,
  canWrite,
  printHref,
  exportHref,
}: PacketStatusActionsProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const isDraft = status === GrantPacketStatuses.DRAFT;

  function changeStatus(next: typeof GrantPacketStatuses.DRAFT | typeof GrantPacketStatuses.READY) {
    setError(null);
    startTransition(async () => {
      const result = await setGrantPacketStatus(packetId, next);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success(next === GrantPacketStatuses.READY ? 'Packet marked ready to submit' : 'Packet reopened as a draft');
      router.refresh();
    });
  }

  function handleDownload() {
    // A ready packet becomes "exported" when a writer downloads it; show that once the download has started.
    if (canWrite && status === GrantPacketStatuses.READY) window.setTimeout(() => router.refresh(), 4000);
  }

  return (
    <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
      {error && (
        <p role="alert" className="w-full text-sm text-destructive sm:w-auto">
          {error}
        </p>
      )}
      <Button asChild variant="outline">
        <a href={printHref} target="_blank" rel="noopener">
          <Printer aria-hidden="true" className="mr-2 h-4 w-4" />
          Print view
        </a>
      </Button>
      <Button asChild variant="outline">
        <a href={exportHref} download onClick={handleDownload}>
          <Download aria-hidden="true" className="mr-2 h-4 w-4" />
          Download exhibits (ZIP)
        </a>
      </Button>
      {canWrite && isDraft && (
        <Button
          type="button"
          onClick={() => changeStatus(GrantPacketStatuses.READY)}
          disabled={isPending || !canBeReady}
          title={canBeReady ? undefined : 'Readiness is below the minimum'}
        >
          {isPending ? 'Saving…' : 'Mark ready to submit'}
        </Button>
      )}
      {canWrite && !isDraft && (
        <Button
          type="button"
          variant="outline"
          onClick={() => changeStatus(GrantPacketStatuses.DRAFT)}
          disabled={isPending}
        >
          {isPending ? 'Saving…' : 'Reopen as draft'}
        </Button>
      )}
    </div>
  );
}
