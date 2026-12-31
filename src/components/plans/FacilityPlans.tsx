'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  getPlanSheetView,
  listFacilitySheets,
  uploadPlanSet,
  type PlanSheetCard,
  type PlanSheetView,
} from '@/app/actions/planVault';
import { PlanSheetViewer } from '@/components/plans/PlanSheetViewer';

interface FacilityPlansProps {
  facilityId: string;
}

export function FacilityPlans({ facilityId }: FacilityPlansProps) {
  const [sheets, setSheets] = useState<PlanSheetCard[]>([]);
  const [query, setQuery] = useState('');
  const [activeSheet, setActiveSheet] = useState<PlanSheetView | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isUploading, setIsUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedFileName, setSelectedFileName] = useState('');
  const fileInputRef = useRef<HTMLInputElement>(null);

  async function loadSheets() {
    setIsLoading(true);
    setError(null);
    try {
      setSheets(await listFacilitySheets(facilityId));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : 'Could not load sheets');
    } finally {
      setIsLoading(false);
    }
  }

  useEffect(() => {
    loadSheets();
  }, [facilityId]);

  async function handleUpload(formData: FormData) {
    setIsUploading(true);
    setError(null);
    formData.set('facility_id', facilityId);
    try {
      const result = await uploadPlanSet(formData);
      if (result.error) {
        setError(result.error);
        return;
      }
      await loadSheets();
      setSelectedFileName('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    } catch (uploadError) {
      setError(uploadError instanceof Error ? uploadError.message : 'Plan upload failed');
    } finally {
      setIsUploading(false);
    }
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const file = fileInputRef.current?.files?.[0];
    if (!file) {
      fileInputRef.current?.click();
      return;
    }
    await handleUpload(new FormData(event.currentTarget));
  }

  async function openSheet(sheetId: string) {
    setError(null);
    try {
      setActiveSheet(await getPlanSheetView(sheetId));
    } catch (openError) {
      setError(openError instanceof Error ? openError.message : 'Could not open sheet');
    }
  }

  if (activeSheet) {
    return <PlanSheetViewer sheet={activeSheet} onClose={() => setActiveSheet(null)} />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-semibold text-foreground">Plans</h2>
        <p className="text-muted-foreground mt-1">Upload a plan set to split it into sheets and open them in the plan viewer.</p>
      </div>

      <form onSubmit={handleSubmit} className="grid gap-4 rounded-lg border border-border bg-card p-4 md:grid-cols-[1fr_1fr_auto] md:items-end">
        <div className="space-y-2">
          <Label htmlFor="set_name">Sheet set name</Label>
          <Input id="set_name" name="set_name" placeholder="1998 As-Builts" />
        </div>
        <div className="space-y-2">
          <Label htmlFor="file">Plan PDF</Label>
          <input
            ref={fileInputRef}
            id="file"
            name="file"
            type="file"
            accept="application/pdf,.pdf"
            className="sr-only"
            onChange={(event) => setSelectedFileName(event.target.files?.[0]?.name || '')}
          />
          <Button type="button" variant="outline" className="w-full justify-start" onClick={() => fileInputRef.current?.click()}>
            {selectedFileName || 'Choose PDF'}
          </Button>
        </div>
        <Button type="submit" disabled={isUploading}>
          {isUploading ? 'Processing…' : 'Upload plan set'}
        </Button>
      </form>

      <Input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Filter by sheet number" />

      {error && <p className="text-sm text-destructive">{error}</p>}
      {isLoading && <p className="text-sm text-muted-foreground">Loading sheets…</p>}

      {!isLoading && sheets.length === 0 && (
        <p className="text-sm text-muted-foreground">No sheets yet. Upload a PDF plan set to start the vault.</p>
      )}

      {Array.from(new Set(sheets.map((sheet) => sheet.discipline))).sort().map((discipline) => (
        <div key={discipline} className="space-y-3">
          <h3 className="text-sm font-semibold text-foreground">Discipline {discipline}</h3>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {sheets.filter((sheet) => sheet.discipline === discipline && sheet.sheetNumber.toLowerCase().includes(query.toLowerCase())).map((sheet) => (
          <button
            key={sheet.id}
            type="button"
            onClick={() => openSheet(sheet.id)}
            className="overflow-hidden rounded-lg border border-border bg-card text-left hover:border-primary"
          >
            <div className="flex h-40 items-center justify-center bg-muted">
              {sheet.thumbnailUrl ? (
                // Signed URLs are short-lived and not a Next image host.
                <img src={sheet.thumbnailUrl} alt="" className="h-full w-full object-contain" />
              ) : (
                <span className="text-sm text-muted-foreground">No preview</span>
              )}
            </div>
            <div className="space-y-1 p-3">
              <p className="font-semibold text-foreground">{sheet.sheetNumber}</p>
              <p className="truncate text-sm text-muted-foreground">{sheet.title}</p>
              <p className="text-xs text-muted-foreground">{sheet.discipline} • {sheet.revisionLabel}</p>
            </div>
          </button>
        ))}
          </div>
        </div>
      ))}
    </div>
  );
}
