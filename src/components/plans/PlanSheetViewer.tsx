'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import {
  exportWatermarkedPdf,
  getPlanSheetView,
  setSheetScale,
  type PlanSheetView,
} from '@/app/actions/planVault';
import {
  createSheetPin,
  createSheetShareLink,
  listSheetMarkups,
  listSheetPins,
  saveSheetMarkup,
  type SheetMarkup,
  type SheetPin,
} from '@/app/actions/planTools';

interface PlanSheetViewerProps {
  sheet: PlanSheetView;
  onClose: () => void;
}

type Tool = 'pan' | 'pen' | 'line' | 'rect' | 'text' | 'cloud' | 'distance' | 'pin';

export function PlanSheetViewer({ sheet, onClose }: PlanSheetViewerProps) {
  const mapRef = useRef<HTMLDivElement>(null);
  const mapInstance = useRef<import('leaflet').Map | null>(null);
  const [view, setView] = useState(sheet);
  const [tool, setTool] = useState<Tool>('pan');
  const [markups, setMarkups] = useState<SheetMarkup[]>([]);
  const [pins, setPins] = useState<SheetPin[]>([]);
  const [draft, setDraft] = useState<{ x: number; y: number }[]>([]);
  const [compare, setCompare] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const proLocked = view.planTier === 'free_pilot';

  async function reloadTools(sheetId: string) {
    const [nextMarkups, nextPins] = await Promise.all([listSheetMarkups(sheetId), listSheetPins(sheetId)]);
    setMarkups(nextMarkups);
    setPins(nextPins);
  }

  useEffect(() => {
    setView(sheet);
    reloadTools(sheet.sheetId).catch(() => undefined);
  }, [sheet]);

  useEffect(() => {
    let cancelled = false;

    async function mountMap() {
      const L = await import('leaflet');
      await import('leaflet/dist/leaflet.css');
      if (!mapRef.current || cancelled) return;
      mapInstance.current?.remove();

      const map = L.map(mapRef.current, {
        crs: L.CRS.Simple,
        minZoom: 0,
        maxZoom: Math.max(view.maxZoom, 2),
        zoomControl: true,
        attributionControl: false,
      });
      mapInstance.current = map;

      const bounds = L.latLngBounds(
        map.unproject([0, view.height], view.maxZoom),
        map.unproject([view.width, 0], view.maxZoom)
      );

      if (view.tileUrl) {
        L.tileLayer(view.tileUrl, {
          tileSize: 256,
          minZoom: 0,
          maxZoom: Math.max(view.maxZoom, 2),
          maxNativeZoom: view.maxZoom,
          noWrap: true,
          bounds,
        }).addTo(map);
      } else {
        L.imageOverlay(view.imageUrl, [[0, 0], [view.height, view.width]]).addTo(map);
      }

      if (compare && view.previousImageUrl) {
        L.imageOverlay(view.previousImageUrl, bounds, { opacity: 0.45 }).addTo(map);
      }

      map.fitBounds(bounds);
      map.on('click', (event) => {
        if (tool === 'pan') return;
        const point = map.project(event.latlng, view.maxZoom);
        const next = { x: point.x / view.width, y: point.y / view.height };
        setDraft((current) => [...current, next]);
      });
    }

    mountMap();
    return () => {
      cancelled = true;
      mapInstance.current?.remove();
      mapInstance.current = null;
    };
  }, [view, compare, tool]);

  useEffect(() => {
    if (draft.length < 2 && tool !== 'text' && tool !== 'pin') return;
    if ((tool === 'text' || tool === 'pin') && draft.length < 1) return;
    if (tool !== 'pen' && tool !== 'text' && tool !== 'pin' && draft.length < 2) return;

    async function commit() {
      if (tool === 'pin') {
        const point = draft[0];
        await createSheetPin({ sheetId: view.sheetId, x: point.x, y: point.y, title: 'Plan pin' });
      } else if (tool === 'distance' && view.pixelsPerFoot) {
        const [start, end] = draft;
        const dx = (end.x - start.x) * view.width;
        const dy = (end.y - start.y) * view.height;
        const feet = Math.hypot(dx, dy) / view.pixelsPerFoot;
        await saveSheetMarkup({
          sheetId: view.sheetId,
          revisionId: view.revisionId,
          markupType: 'distance',
          geometry: { points: draft.slice(0, 2) },
          visibility: 'public',
          measuredValue: feet,
          measuredUnit: 'ft',
        });
      } else if (tool !== 'pan' && tool !== 'distance') {
        await saveSheetMarkup({
          sheetId: view.sheetId,
          revisionId: view.revisionId,
          markupType: tool,
          geometry: { points: tool === 'text' ? draft.slice(0, 1) : draft, text: tool === 'text' ? 'Note' : undefined },
          visibility: 'public',
        });
      }
      setDraft([]);
      await reloadTools(view.sheetId);
    }

    if (tool === 'pen') return;
    commit().catch((error) => setMessage(error instanceof Error ? error.message : 'Could not save markup'));
  }, [draft, tool, view]);

  async function finishPen() {
    if (tool !== 'pen' || draft.length < 2) return;
    await saveSheetMarkup({
      sheetId: view.sheetId,
      revisionId: view.revisionId,
      markupType: 'pen',
      geometry: { points: draft },
      visibility: 'private',
    });
    setDraft([]);
    await reloadTools(view.sheetId);
  }

  async function switchRevision(revisionId: string) {
    setView(await getPlanSheetView(view.sheetId, revisionId));
  }

  async function downloadPdf() {
    const exported = await exportWatermarkedPdf(view.revisionId);
    const link = document.createElement('a');
    link.href = `data:application/pdf;base64,${exported.base64}`;
    link.download = exported.fileName;
    link.click();
  }

  async function calibrate() {
    const raw = window.prompt('Pixels per foot for this sheet');
    const value = Number(raw);
    if (!value) return;
    await setSheetScale(view.revisionId, value);
    setView(await getPlanSheetView(view.sheetId, view.revisionId));
  }

  async function share() {
    const result = await createSheetShareLink(view.sheetId);
    setMessage(result.error || result.url || 'Share link created');
  }

  const watermark = `${view.districtName} • ${view.userEmail} • ${new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' })} • CONFIDENTIAL — FOR DISTRICT O&M USE ONLY`;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-muted-foreground">Plan sheet</p>
          <h3 className="text-lg font-semibold text-foreground">{view.sheetNumber} — {view.title}</h3>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            className="rounded-md border border-border bg-background px-2 py-1 text-sm"
            value={view.revisionId}
            onChange={(event) => switchRevision(event.target.value)}
          >
            {view.revisions.map((revision) => (
              <option key={revision.id} value={revision.id}>{revision.label}{revision.isCurrent ? ' (current)' : ''}</option>
            ))}
          </select>
          <Button variant="outline" onClick={downloadPdf}>Export PDF</Button>
          <Button variant="outline" onClick={() => setCompare((value) => !value)} disabled={!view.previousImageUrl || proLocked}>
            {proLocked ? 'Compare locked' : 'Compare'}
          </Button>
          <Button variant="outline" onClick={share}>{proLocked ? 'Share locked' : 'Share'}</Button>
          <Button variant="outline" onClick={onClose}>Back to sheets</Button>
        </div>
      </div>

      <div className="flex flex-wrap gap-2">
        {(['pan', 'pen', 'line', 'rect', 'text', 'cloud', 'distance', 'pin'] as Tool[]).map((item) => (
          <Button key={item} size="sm" variant={tool === item ? 'default' : 'outline'} onClick={() => { setTool(item); setDraft([]); }}>
            {item}
          </Button>
        ))}
        <Button size="sm" variant="outline" onClick={finishPen}>Finish pen</Button>
        <Button size="sm" variant="outline" onClick={calibrate}>Set scale</Button>
      </div>

      {!view.isCurrent && (
        <div className="rounded-md border border-destructive/40 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          Viewing a superseded revision.
        </div>
      )}
      {message && <p className="text-sm text-muted-foreground">{message}</p>}
      {tool === 'distance' && !view.pixelsPerFoot && (
        <p className="text-sm text-muted-foreground">Set the sheet scale before measuring.</p>
      )}

      <div className="relative h-[70vh] overflow-hidden rounded-lg border border-border bg-muted">
        <div ref={mapRef} className="h-full w-full" />
        <svg className="pointer-events-none absolute inset-0 h-full w-full" viewBox="0 0 1 1" preserveAspectRatio="none">
          {markups.map((markup) => (
            <polyline
              key={markup.id}
              fill="none"
              stroke="#ef4444"
              strokeWidth="0.004"
              points={markup.geometry.points.map((point) => `${point.x},${point.y}`).join(' ')}
            />
          ))}
          {pins.map((pin) => (
            <circle key={pin.id} cx={pin.x} cy={pin.y} r="0.012" fill="#2563eb" />
          ))}
        </svg>
        {!view.isCurrent && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <span className="rotate-[-24deg] text-5xl font-bold tracking-widest text-destructive/30">SUPERSEDED</span>
          </div>
        )}
        <div className="pointer-events-none absolute inset-0 overflow-hidden opacity-[0.08]">
          <div className="flex h-full w-full flex-wrap content-start gap-8 p-6 text-xs text-foreground">
            {Array.from({ length: 12 }).map((_, index) => (
              <span key={index}>{watermark}</span>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
