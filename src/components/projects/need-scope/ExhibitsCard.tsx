'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { removeCapitalProjectLink } from '@/app/actions/capital-projects';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ExhibitSourceItem, ResolvedProjectLink } from '@/lib/grants/exhibitSources';
import { EXHIBIT_ROLE_LABELS, LINK_TYPE_LABELS } from '@/lib/grants/labels';
import type { ProjectLinkType } from '@/types/grants';
import { ExhibitDialog } from './ExhibitDialog';

interface ExhibitsCardProps {
  projectId: string;
  facilityId: string;
  /** Exhibit links only. Scope buildings and building systems have their own pickers. */
  exhibits: ResolvedProjectLink[];
  attachable: ExhibitSourceItem[];
  /** Kinds of record whose table could not be read. */
  unavailable: ProjectLinkType[];
  canWrite: boolean;
}

interface DialogState {
  editing: ResolvedProjectLink | null;
}

function isInternalHref(href: string): boolean {
  return href.startsWith('/');
}

/** Exhibit links: live photos, documents, work orders, and renovation records attached to the project. */
export function ExhibitsCard({
  projectId,
  facilityId,
  exhibits,
  attachable,
  unavailable,
  canWrite,
}: ExhibitsCardProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [confirmingRemoval, setConfirmingRemoval] = useState<ResolvedProjectLink | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const isBusy = isRefreshing || removingId !== null;

  async function handleRemove(exhibit: ResolvedProjectLink) {
    setConfirmingRemoval(null);
    setRemovingId(exhibit.link.id);
    const result = await removeCapitalProjectLink(exhibit.link.id);
    setRemovingId(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('Exhibit removed');
    startRefresh(() => router.refresh());
  }

  return (
    <Card className="bg-card border-border">
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0">
        <div className="space-y-1.5">
          <CardTitle className="text-xl">Exhibits</CardTitle>
          <CardDescription>
            Photos, documents, work orders, and renovation records from this school that support the need.
          </CardDescription>
        </div>
        {canWrite && attachable.length > 0 && (
          <Button type="button" variant="outline" onClick={() => setDialog({ editing: null })}>
            <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
            Attach exhibit
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {unavailable.length > 0 && (
          <p role="status" className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            These records could not be loaded, so they cannot be attached right now:{' '}
            {unavailable.map((linkType) => LINK_TYPE_LABELS[linkType]).join(', ')}.
          </p>
        )}

        {exhibits.length === 0 && (
          <p className="text-sm text-muted-foreground">
            {attachable.length > 0 ? (
              canWrite ? (
                'No exhibits attached yet. Use Attach exhibit to add the first one.'
              ) : (
                'No exhibits attached yet.'
              )
            ) : (
              <>
                This school has no photos, documents, work orders, or renovation records to attach yet.{' '}
                <Link
                  href={`/facility/${facilityId}`}
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  Add them on the school record
                </Link>
              </>
            )}
          </p>
        )}

        {exhibits.length > 0 && (
          <ul className="divide-y divide-border rounded-md border border-border">
            {exhibits.map((exhibit) => {
              const { link, source } = exhibit;
              const title = link.title ?? source?.label ?? 'Source record not available';
              return (
                <li key={link.id} className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-start">
                  {source?.image_url && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={source.image_url}
                      alt={link.alt_text ?? ''}
                      className="h-16 w-24 flex-shrink-0 rounded border border-border object-cover"
                    />
                  )}
                  <div className="min-w-0 flex-1 space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">{title}</span>
                      <Badge variant="secondary">{EXHIBIT_ROLE_LABELS[link.exhibit_role]}</Badge>
                    </div>
                    <p className="text-muted-foreground">
                      {[LINK_TYPE_LABELS[link.link_type], source?.detail].filter(Boolean).join(' · ')}
                    </p>
                    {!source && (
                      <p className="text-destructive">
                        The record this exhibit points to is no longer available. Remove it or attach another.
                      </p>
                    )}
                    {link.notes && <p className="whitespace-pre-line text-foreground">{link.notes}</p>}
                    {source?.href &&
                      (isInternalHref(source.href) ? (
                        <Link
                          href={source.href}
                          className="font-medium text-primary underline-offset-4 hover:underline"
                        >
                          Open the source record
                        </Link>
                      ) : (
                        <a
                          href={source.href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-primary underline-offset-4 hover:underline"
                        >
                          Open the file in a new tab
                        </a>
                      ))}
                  </div>
                  {canWrite && (
                    <div className="flex flex-shrink-0 gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setDialog({ editing: exhibit })}
                        disabled={isBusy}
                        aria-label={`Edit exhibit ${title}`}
                      >
                        Edit
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setConfirmingRemoval(exhibit)}
                        disabled={isBusy}
                        aria-label={`Remove exhibit ${title}`}
                      >
                        {removingId === link.id ? 'Removing...' : 'Remove'}
                      </Button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      <AlertDialog
        open={confirmingRemoval !== null}
        onOpenChange={(open) => !open && setConfirmingRemoval(null)}
      >
        <AlertDialogContent className="bg-background text-foreground border border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this exhibit?</AlertDialogTitle>
            <AlertDialogDescription>
              {confirmingRemoval?.link.title ?? confirmingRemoval?.source?.label ?? 'This exhibit'} will be
              detached from the project, and its title, description, and notes here will be lost. The
              original record stays on the school.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep exhibit</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmingRemoval && handleRemove(confirmingRemoval)}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
            >
              Remove exhibit
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {dialog && (
        <ExhibitDialog
          projectId={projectId}
          attachable={attachable}
          editing={dialog.editing}
          onClose={() => setDialog(null)}
        />
      )}
    </Card>
  );
}
