'use client';

import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { getFacilityPlanGap, requestFacilityScan } from '@/app/actions/planTools';

export function FacilityPlanGap({ facilityId }: { facilityId: string }) {
  const [missing, setMissing] = useState<string[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    getFacilityPlanGap(facilityId)
      .then((gap) => {
        setMissing(gap.missing);
        setCounts(gap.counts);
      })
      .catch(() => setMissing([]));
  }, [facilityId]);

  async function requestScan() {
    await requestFacilityScan(facilityId);
    setMessage('Scan request saved.');
  }

  return (
    <div className="rounded-lg border border-border bg-card p-4">
      <h3 className="font-semibold text-foreground">Plan coverage</h3>
      <p className="mt-1 text-sm text-muted-foreground">
        {Object.entries(counts).map(([discipline, count]) => `${discipline}: ${count}`).join(' · ') || 'No sheets uploaded yet.'}
      </p>
      {missing.length > 0 && (
        <p className="mt-2 text-sm text-foreground">Missing disciplines: {missing.join(', ')}</p>
      )}
      <Button className="mt-3" variant="outline" onClick={requestScan}>Request scan</Button>
      {message && <p className="mt-2 text-sm text-muted-foreground">{message}</p>}
    </div>
  );
}
