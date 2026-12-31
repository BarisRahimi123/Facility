'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { setPhotoPublicAttestation } from '@/app/actions/project-publications';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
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
import { Textarea } from '@/components/ui/textarea';
import { formatPacificDateTime } from '@/lib/grants/pacificTime';
import type { ProjectPhoto } from '@/lib/grants/projectPhotos';
import { FERPA_PHOTO_ATTESTATION } from '@/lib/grants/publicPageText';
import { PHOTO_ALT_TEXT_MAX, PHOTO_CAPTION_MAX } from '@/lib/grants/publicationSchemas';

interface PhotoApprovalCardProps {
  projectId: string;
  photos: ProjectPhoto[];
  canWrite: boolean;
}

/** Photo exhibits of the project. Only a photo a staff member approved here appears on the public page. */
export function PhotoApprovalCard({ projectId, photos, canWrite }: PhotoApprovalCardProps) {
  const [reviewing, setReviewing] = useState<ProjectPhoto | null>(null);
  const approvedCount = photos.filter((photo) => photo.public_safe_attested && photo.image_url).length;

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-xl">Photos</CardTitle>
        <CardDescription>
          A photo appears on the public page only after a staff member reviews it and confirms it shows no
          identifiable student. {approvedCount} of {photos.length} {photos.length === 1 ? 'photo is' : 'photos are'}{' '}
          approved.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {photos.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This project has no photo exhibits.{' '}
            <Link
              href={`/projects/${projectId}`}
              className="font-medium text-primary underline-offset-4 hover:underline"
            >
              Attach photos in Need and Scope
            </Link>
            , then review them here.
          </p>
        ) : (
          <ul className="divide-y divide-border rounded-md border border-border">
            {photos.map((photo) => {
              const name = photo.title ?? photo.alt_text ?? 'Photo without a caption';
              return (
                <li key={photo.link_id} className="flex flex-col gap-3 px-3 py-3 sm:flex-row sm:items-start">
                  {photo.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={photo.image_url}
                      alt={photo.alt_text ?? ''}
                      className="h-20 w-28 flex-shrink-0 rounded border border-border object-cover"
                    />
                  ) : (
                    <div className="flex h-20 w-28 flex-shrink-0 items-center justify-center rounded border border-border bg-muted px-2 text-center text-xs text-foreground">
                      Photo not available
                    </div>
                  )}
                  <div className="min-w-0 flex-1 space-y-1 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-medium text-foreground">{name}</span>
                      {photo.public_safe_attested ? (
                        <Badge>Approved for the public page</Badge>
                      ) : (
                        <Badge variant="secondary">Not on the public page</Badge>
                      )}
                    </div>
                    <p className="text-muted-foreground">
                      {photo.alt_text ? `Description: ${photo.alt_text}` : 'No description yet. One is required to approve.'}
                    </p>
                    {photo.public_safe_attested && photo.public_safe_attested_at && (
                      <p className="text-muted-foreground">
                        Approved {formatPacificDateTime(photo.public_safe_attested_at)}
                      </p>
                    )}
                    {!photo.image_url && (
                      <p className="text-foreground">
                        The photo this exhibit points to is no longer on the school record, so it cannot be shown.
                      </p>
                    )}
                  </div>
                  {canWrite && photo.image_url && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="flex-shrink-0"
                      onClick={() => setReviewing(photo)}
                      aria-label={`Review photo: ${name}`}
                    >
                      Review
                    </Button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>

      {reviewing && <PhotoReviewDialog photo={reviewing} onClose={() => setReviewing(null)} />}
    </Card>
  );
}

interface PhotoReviewDialogProps {
  photo: ProjectPhoto;
  onClose: () => void;
}

function PhotoReviewDialog({ photo, onClose }: PhotoReviewDialogProps) {
  const router = useRouter();
  const [, startRefresh] = useTransition();
  const [altText, setAltText] = useState(photo.alt_text ?? '');
  const [caption, setCaption] = useState(photo.title ?? '');
  const [isAttested, setIsAttested] = useState(photo.public_safe_attested);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isAttested && altText.trim() === '') {
      setError('Describe the photo before approving it.');
      return;
    }
    setIsSaving(true);
    setError(null);
    const result = await setPhotoPublicAttestation(photo.link_id, {
      attested: isAttested,
      alt_text: altText.trim() === '' ? null : altText,
      caption: caption.trim() === '' ? null : caption,
    });
    setIsSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    toast.success(
      isAttested
        ? 'Photo approved for the public page'
        : photo.public_safe_attested
          ? 'Photo removed from the public page'
          : 'Photo details saved'
    );
    onClose();
    startRefresh(() => router.refresh());
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto bg-background text-foreground sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Review photo for the public page</DialogTitle>
          <DialogDescription>
            Look at the whole photo, including the background, before you approve it.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          {photo.image_url && (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={photo.image_url}
              alt={altText.trim() === '' ? 'Photo being reviewed. No description entered yet.' : altText}
              className="max-h-72 w-full rounded border border-border object-contain"
            />
          )}

          <div className="space-y-2">
            <Label htmlFor="photo-alt-text">Description of the photo</Label>
            <Textarea
              id="photo-alt-text"
              rows={3}
              value={altText}
              maxLength={PHOTO_ALT_TEXT_MAX}
              onChange={(event) => setAltText(event.target.value)}
              disabled={isSaving}
              aria-describedby="photo-alt-text-hint"
            />
            <p id="photo-alt-text-hint" className="text-sm text-muted-foreground">
              Required to approve. Screen readers read this in place of the photo. Say what the photo shows, for
              example &ldquo;Water-stained ceiling tiles above the library shelves&rdquo;.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="photo-caption">Caption (optional)</Label>
            <Input
              id="photo-caption"
              value={caption}
              maxLength={PHOTO_CAPTION_MAX}
              onChange={(event) => setCaption(event.target.value)}
              disabled={isSaving}
              aria-describedby="photo-caption-hint"
            />
            <p id="photo-caption-hint" className="text-sm text-muted-foreground">
              Shown under the photo. This is also the exhibit title in Need and Scope.
            </p>
          </div>

          <div className="flex items-start gap-3 rounded-md border border-border p-3">
            <Checkbox
              id="photo-attestation"
              checked={isAttested}
              onCheckedChange={(checked) => setIsAttested(checked === true)}
              disabled={isSaving}
              className="mt-0.5"
            />
            <Label htmlFor="photo-attestation" className="text-sm font-medium leading-relaxed">
              {FERPA_PHOTO_ATTESTATION}
            </Label>
          </div>
          {photo.public_safe_attested && !isAttested && (
            <p className="text-sm text-foreground">Saving will remove this photo from the public page.</p>
          )}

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
              {isSaving ? 'Saving...' : isAttested ? 'Save and approve' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
