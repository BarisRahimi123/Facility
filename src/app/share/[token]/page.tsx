'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';

interface SharedSheet {
  sheetNumber: string;
  title: string;
  imageUrl: string;
  error?: string;
}

export default function SharedSheetPage() {
  const params = useParams<{ token: string }>();
  const [sheet, setSheet] = useState<SharedSheet | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/share/${params.token}`)
      .then(async (response) => {
        const body = await response.json();
        if (!response.ok) throw new Error(body.error || 'Share link unavailable');
        setSheet(body);
      })
      .catch((loadError) => setError(loadError instanceof Error ? loadError.message : 'Share link unavailable'));
  }, [params.token]);

  if (error) return <main className="p-8 text-destructive">{error}</main>;
  if (!sheet) return <main className="p-8 text-muted-foreground">Loading shared sheet…</main>;

  return (
    <main className="min-h-screen bg-background p-6 text-foreground">
      <h1 className="text-xl font-semibold">{sheet.sheetNumber} — {sheet.title}</h1>
      <p className="mt-1 text-sm text-muted-foreground">Read-only shared sheet. Confidential.</p>
      <img src={sheet.imageUrl} alt={sheet.sheetNumber} className="mt-4 max-h-[80vh] w-full object-contain" />
    </main>
  );
}
