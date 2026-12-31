'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { createGrantPacket } from '@/app/actions/capital-projects';
import { Button } from '@/components/ui/button';
import type { GrantTemplateKey } from '@/types/grants';

interface StartPacketButtonProps {
  projectId: string;
  templateKey: GrantTemplateKey;
}

export function StartPacketButton({ projectId, templateKey }: StartPacketButtonProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function handleStart() {
    setError(null);
    startTransition(async () => {
      const result = await createGrantPacket(projectId, templateKey);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      toast.success('Packet started');
      router.refresh();
    });
  }

  return (
    <div className="space-y-3">
      {error && (
        <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
      <Button type="button" onClick={handleStart} disabled={isPending}>
        {isPending ? 'Starting…' : 'Start this packet'}
      </Button>
    </div>
  );
}
