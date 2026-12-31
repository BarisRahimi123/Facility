'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { addCapitalProjectLink, updateCapitalProjectLink } from '@/app/actions/capital-projects';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import type { ExhibitSourceItem, ResolvedProjectLink } from '@/lib/grants/exhibitSources';
import { EXHIBIT_ROLES_BY_LINK_TYPE, EXHIBIT_ROLE_LABELS, LINK_TYPE_LABELS } from '@/lib/grants/labels';
import { ProjectLinkTypes, type ExhibitRole, type ProjectLinkType } from '@/types/grants';

interface ExhibitDialogProps {
  projectId: string;
  /** Live rows that can be attached. Used when adding. */
  attachable: ExhibitSourceItem[];
  /** The exhibit being edited. Null when adding a new one. */
  editing: ResolvedProjectLink | null;
  onClose: () => void;
}

const ALL_KINDS = 'all';

function sourceKey(item: ExhibitSourceItem): string {
  return `${item.link_type}:${item.id}`;
}

function isPhoto(linkType: ProjectLinkType): boolean {
  return linkType === ProjectLinkTypes.FACILITY_PHOTO || linkType === ProjectLinkTypes.BUILDING_PHOTO;
}

/** Attaches a live photo, document, work order, or renovation record as an exhibit, or edits one. */
export function ExhibitDialog({ projectId, attachable, editing, onClose }: ExhibitDialogProps) {
  const router = useRouter();
  const [kind, setKind] = useState<string>(ALL_KINDS);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [role, setRole] = useState<ExhibitRole | null>(editing?.link.exhibit_role ?? null);
  const [title, setTitle] = useState(editing?.link.title ?? '');
  const [altText, setAltText] = useState(editing?.link.alt_text ?? '');
  const [notes, setNotes] = useState(editing?.link.notes ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const kinds = Array.from(new Set(attachable.map((item) => item.link_type)));
  const visibleItems = kind === ALL_KINDS ? attachable : attachable.filter((item) => item.link_type === kind);
  const selected = attachable.find((item) => sourceKey(item) === selectedKey) ?? null;
  const linkType = editing?.link.link_type ?? selected?.link_type ?? null;
  const roleOptions = linkType ? EXHIBIT_ROLES_BY_LINK_TYPE[linkType] : [];

  function handleSelect(item: ExhibitSourceItem) {
    setSelectedKey(sourceKey(item));
    // The most likely role for this kind of record comes first in the list.
    setRole(EXHIBIT_ROLES_BY_LINK_TYPE[item.link_type][0]);
    setError(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editing && !selected) {
      setError('Choose the record to attach.');
      return;
    }
    if (!role) {
      setError('Choose what this exhibit shows.');
      return;
    }
    setIsSaving(true);
    setError(null);

    const details = {
      exhibit_role: role,
      title: title.trim() || null,
      alt_text: altText.trim() || null,
      notes: notes.trim() || null,
    };
    const result = editing
      ? await updateCapitalProjectLink(editing.link.id, details)
      : await addCapitalProjectLink(projectId, {
          link_type: selected!.link_type,
          linked_id: selected!.id,
          ...details,
        });

    setIsSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success(editing ? 'Exhibit updated' : 'Exhibit attached');
    router.refresh();
    onClose();
  }

  return (
    <Dialog open onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent className="bg-background text-foreground border border-border sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <form onSubmit={handleSubmit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>{editing ? 'Edit exhibit' : 'Attach an exhibit'}</DialogTitle>
            <DialogDescription>
              {editing
                ? 'Change what this exhibit shows and how it is described.'
                : 'Exhibits are records already on this school: photos, documents, work orders, and renovation records.'}
            </DialogDescription>
          </DialogHeader>

          {!editing && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="exhibit-kind">Kind of record</Label>
                <Select value={kind} onValueChange={setKind} disabled={isSaving}>
                  <SelectTrigger id="exhibit-kind">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ALL_KINDS}>All kinds</SelectItem>
                    {kinds.map((linkKind) => (
                      <SelectItem key={linkKind} value={linkKind}>
                        {LINK_TYPE_LABELS[linkKind]}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <fieldset className="space-y-1.5">
                <legend className="text-sm font-medium text-foreground">Record to attach</legend>
                <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-md border border-border">
                  {visibleItems.map((item) => {
                    const key = sourceKey(item);
                    const inputId = `exhibit-source-${key}`;
                    return (
                      <li key={key}>
                        <label
                          htmlFor={inputId}
                          className="flex cursor-pointer items-center gap-3 px-3 py-2.5 hover:bg-accent has-[:checked]:bg-accent"
                        >
                          <input
                            id={inputId}
                            type="radio"
                            name="exhibit-source"
                            className="h-4 w-4 accent-primary"
                            checked={selectedKey === key}
                            onChange={() => handleSelect(item)}
                            disabled={isSaving}
                          />
                          {item.image_url && (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.image_url}
                              alt=""
                              className="h-10 w-14 flex-shrink-0 rounded border border-border object-cover"
                            />
                          )}
                          <span className="min-w-0 flex-1 text-sm">
                            <span className="block truncate font-medium text-foreground">{item.label}</span>
                            <span className="block truncate text-muted-foreground">
                              {[LINK_TYPE_LABELS[item.link_type], item.detail].filter(Boolean).join(' · ')}
                            </span>
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </fieldset>
            </div>
          )}

          {editing && (
            <p className="text-sm text-muted-foreground">
              {LINK_TYPE_LABELS[editing.link.link_type]}:{' '}
              <span className="font-medium text-foreground">
                {editing.source?.label ?? 'The source record is no longer available'}
              </span>
            </p>
          )}

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="exhibit-role">What it shows</Label>
              <Select
                // Remounted per kind of record, so the value and its options always arrive together.
                key={linkType ?? 'none'}
                value={role ?? undefined}
                // Radix reports '' when a select inside a form gets new options. That is not a choice.
                onValueChange={(value) => value && setRole(value as ExhibitRole)}
                disabled={isSaving || roleOptions.length === 0}
              >
                <SelectTrigger id="exhibit-role">
                  <SelectValue placeholder={editing ? undefined : 'Choose a record first'} />
                </SelectTrigger>
                <SelectContent>
                  {roleOptions.map((option) => (
                    <SelectItem key={option} value={option}>
                      {EXHIBIT_ROLE_LABELS[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="exhibit-title">Title (optional)</Label>
              <Input
                id="exhibit-title"
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                maxLength={300}
                disabled={isSaving}
                aria-describedby="exhibit-title-hint"
              />
              <p id="exhibit-title-hint" className="text-sm text-muted-foreground">
                Left blank, the exhibit uses the name of the record.
              </p>
            </div>
          </div>

          {linkType && isPhoto(linkType) && (
            <div className="space-y-1.5">
              <Label htmlFor="exhibit-alt">Photo description</Label>
              <Input
                id="exhibit-alt"
                value={altText}
                onChange={(event) => setAltText(event.target.value)}
                placeholder="Example: Water-stained ceiling tiles above the library stacks"
                maxLength={500}
                disabled={isSaving}
              />
              <p className="text-sm text-muted-foreground">
                Read aloud by screen readers in place of the photo. Say what the photo shows.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="exhibit-notes">Notes (optional)</Label>
            <Textarea
              id="exhibit-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              className="min-h-[80px]"
              disabled={isSaving}
            />
          </div>

          {error && (
            <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Saving...' : editing ? 'Save exhibit' : 'Attach exhibit'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
