'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { moderatePublicInput } from '@/app/actions/project-publications';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { MODERATION_POLICY_NOTE } from '@/lib/grants/publicPageText';
import {
  MODERATION_NOTE_MAX,
  MODERATION_REASON_LABELS,
  ModerationActions,
  PublicInputKinds,
  type PublicInputKind,
} from '@/lib/grants/publicationSchemas';
import { ModerationReasons, type ModerationReason } from '@/types/grants';

export interface ModerationTarget {
  kind: PublicInputKind;
  id: string;
  /** The submission as written, shown so staff can confirm which one they are hiding. */
  text: string | null;
}

interface ModerationDialogProps {
  target: ModerationTarget;
  onClose: () => void;
}

const REASON_HINTS: Record<ModerationReason, string> = {
  [ModerationReasons.SPAM]: 'Advertising, repeated automated text, or content unrelated to the project.',
  [ModerationReasons.PII]: 'Names a student, or gives a phone number, address, or other personal details.',
  [ModerationReasons.SAFETY]: 'A threat, or content that puts a person at risk.',
};

/** Hides one comment or question. A reason is required. The original text is kept. */
export function ModerationDialog({ target, onClose }: ModerationDialogProps) {
  const router = useRouter();
  const [, startRefresh] = useTransition();
  const [reason, setReason] = useState<ModerationReason | null>(null);
  const [note, setNote] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const noun = target.kind === PublicInputKinds.QUESTION ? 'question' : 'comment';

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!reason) {
      setError('Choose the reason for hiding this submission.');
      return;
    }
    setIsSaving(true);
    setError(null);
    const result = await moderatePublicInput(target.kind, target.id, {
      action: ModerationActions.HIDE,
      reason,
      note: note.trim() === '' ? null : note,
    });
    setIsSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success(`The ${noun} is hidden. Its original text is kept.`);
    onClose();
    startRefresh(() => router.refresh());
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto bg-background text-foreground sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Hide this {noun}?</DialogTitle>
          <DialogDescription>{MODERATION_POLICY_NOTE}</DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {target.text && (
            <blockquote className="max-h-40 overflow-y-auto whitespace-pre-line rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground">
              {target.text}
            </blockquote>
          )}

          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">Reason (required)</legend>
            {Object.values(ModerationReasons).map((value) => {
              const inputId = `moderation-reason-${value}`;
              return (
                <label
                  key={value}
                  htmlFor={inputId}
                  className="flex cursor-pointer items-start gap-3 rounded-md border border-border px-3 py-2 text-sm has-[:checked]:border-primary has-[:checked]:ring-1 has-[:checked]:ring-primary"
                >
                  <input
                    id={inputId}
                    type="radio"
                    name="moderation-reason"
                    value={value}
                    checked={reason === value}
                    onChange={() => setReason(value)}
                    disabled={isSaving}
                    className="mt-0.5 h-4 w-4 flex-shrink-0 accent-primary"
                  />
                  <span>
                    <span className="block font-medium text-foreground">{MODERATION_REASON_LABELS[value]}</span>
                    <span className="block text-muted-foreground">{REASON_HINTS[value]}</span>
                  </span>
                </label>
              );
            })}
          </fieldset>

          <div className="space-y-2">
            <Label htmlFor="moderation-note">Note for the record (optional)</Label>
            <Textarea
              id="moderation-note"
              rows={2}
              value={note}
              maxLength={MODERATION_NOTE_MAX}
              onChange={(event) => setNote(event.target.value)}
              disabled={isSaving}
            />
          </div>

          <div role="alert">
            {error && (
              <p className="rounded-md border border-destructive px-3 py-2 text-sm text-foreground">
                <span className="font-semibold">There is a problem: </span>
                {error}
              </p>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Hiding...' : `Hide ${noun}`}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
