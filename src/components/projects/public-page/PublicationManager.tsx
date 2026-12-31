'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import {
  changePublicationStatus,
  createNewPublicLink,
  publishProjectPage,
  savePublicationContent,
} from '@/app/actions/project-publications';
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
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { lintAdvocacy } from '@/lib/grants/advocacyLint';
import { formatPacificDateTime, isoToPacificInput, pacificInputToIso } from '@/lib/grants/pacificTime';
import { ED_CODE_7054_ATTESTATION, TAX_LINE_STAFF_HINT } from '@/lib/grants/publicPageText';
import {
  PUBLICATION_BODY_MAX,
  PUBLICATION_HEADLINE_MAX,
  PUBLICATION_SUMMARY_MAX,
  PUBLICATION_TAX_NOTE_MAX,
  PublicationStatusActions,
  type PublicationContentInput,
  type PublicationStatusAction,
} from '@/lib/grants/publicationSchemas';
import {
  PUBLIC_PAGE_PHASE_DESCRIPTIONS,
  PUBLIC_PAGE_PHASE_LABELS,
  PublicPagePhases,
  type PublicPagePhase,
} from '@/lib/grants/publicationWindow';
import type { PublicationView } from '@/lib/grants/publicationWorkspace';
import { PublicationStatuses } from '@/types/grants';
import { AdvocacyWarnings } from './AdvocacyWarnings';

interface PublicationManagerProps {
  projectId: string;
  projectName: string;
  publication: PublicationView | null;
  phase: PublicPagePhase;
  canWrite: boolean;
}

const ConfirmActions = {
  TAKE_DOWN: 'take_down',
  NEW_LINK: 'new_link',
} as const;
type ConfirmAction = typeof ConfirmActions[keyof typeof ConfirmActions];

function emptyToNull(value: string): string | null {
  return value.trim() === '' ? null : value;
}

/** Page content, the comment window, the Education Code 7054 attestation, and the publish controls. */
export function PublicationManager({ projectId, projectName, publication, phase, canWrite }: PublicationManagerProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [headline, setHeadline] = useState(publication?.headline ?? '');
  const [summary, setSummary] = useState(publication?.summary ?? '');
  const [body, setBody] = useState(publication?.body ?? '');
  const [taxNote, setTaxNote] = useState(publication?.tax_impact_note ?? '');
  const [opensAt, setOpensAt] = useState(isoToPacificInput(publication?.opens_at));
  const [closesAt, setClosesAt] = useState(isoToPacificInput(publication?.closes_at));
  const [isAttested, setIsAttested] = useState(false);
  const [pendingAction, setPendingAction] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<ConfirmAction | null>(null);
  /** Full address of a link that was just created. Held in memory only; it cannot be read back. */
  const [newLink, setNewLink] = useState<string | null>(null);

  const isLive = publication !== null && publication.status !== PublicationStatuses.DRAFT;
  const hasBeenPublished = Boolean(publication?.published_at);
  const isBusy = pendingAction !== null || isRefreshing;

  const findings = useMemo(
    () =>
      lintAdvocacy([
        { key: 'headline', label: 'Headline', text: headline },
        { key: 'summary', label: 'Summary', text: summary },
        { key: 'body', label: 'Project story', text: body },
        { key: 'tax_impact_note', label: 'Tax information', text: taxNote },
      ]),
    [headline, summary, body, taxNote]
  );

  function content(): PublicationContentInput {
    return {
      headline: emptyToNull(headline),
      summary: emptyToNull(summary),
      body: emptyToNull(body),
      tax_impact_note: emptyToNull(taxNote),
      opens_at: pacificInputToIso(opensAt),
      closes_at: pacificInputToIso(closesAt),
    };
  }

  function showNewLink(path: string | null) {
    if (path) setNewLink(`${window.location.origin}${path}`);
  }

  function refresh() {
    startRefresh(() => router.refresh());
  }

  async function handleSave() {
    setPendingAction('save');
    const result = await savePublicationContent(projectId, { content: content(), attested: isAttested });
    setPendingAction(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(isLive ? 'Changes saved. The public page is updated.' : 'Draft saved');
    setIsAttested(false);
    refresh();
  }

  async function handlePublish() {
    setPendingAction('publish');
    const result = await publishProjectPage(projectId, { content: content(), attested: isAttested });
    setPendingAction(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('The page is published');
    setIsAttested(false);
    showNewLink(result.data.public_path);
    refresh();
  }

  async function handleStatus(action: PublicationStatusAction, message: string) {
    setConfirming(null);
    setPendingAction(action);
    const result = await changePublicationStatus(projectId, action);
    setPendingAction(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(message);
    setIsAttested(false);
    refresh();
  }

  async function handleNewLink() {
    setConfirming(null);
    setPendingAction('new_link');
    const result = await createNewPublicLink(projectId);
    setPendingAction(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('New link created. The old link no longer works.');
    showNewLink(result.data.public_path);
    refresh();
  }

  async function handleCopy() {
    if (!newLink) return;
    try {
      await navigator.clipboard.writeText(newLink);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy. Select the link and copy it by hand.');
    }
  }

  return (
    <div className="space-y-6">
      <Card className="bg-card border-border">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-3">
            <CardTitle className="text-xl">Page status</CardTitle>
            <Badge variant={phase === PublicPagePhases.OPEN ? 'default' : 'secondary'}>
              {PUBLIC_PAGE_PHASE_LABELS[phase]}
            </Badge>
          </div>
          <CardDescription>{PUBLIC_PAGE_PHASE_DESCRIPTIONS[phase]}</CardDescription>
        </CardHeader>
        {(hasBeenPublished || newLink) && (
          <CardContent className="space-y-4 text-sm">
            {publication && isLive && (
              <dl className="grid grid-cols-1 gap-x-8 gap-y-2 sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Comments open</dt>
                  <dd className="text-foreground">
                    {formatPacificDateTime(publication.opens_at) ?? 'As soon as the page was published'}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Comments close</dt>
                  <dd className="text-foreground">{formatPacificDateTime(publication.closes_at) ?? 'Not set'}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Education Code 7054 statement confirmed</dt>
                  <dd className="text-foreground">
                    {formatPacificDateTime(publication.ed_code_7054_attested_at) ?? 'Not confirmed'}
                  </dd>
                </div>
              </dl>
            )}

            {newLink && (
              <div className="space-y-3 rounded-md border border-primary bg-background p-4" role="status">
                <p className="font-semibold text-foreground">Public link. Copy it now.</p>
                <p className="text-muted-foreground">
                  This link is shown once. Only a one-way fingerprint of it is stored, so it cannot be shown again
                  after you leave this page. If it is lost, create a new link; the old one then stops working.
                </p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Input
                    readOnly
                    value={newLink}
                    aria-label="Public link"
                    onFocus={(event) => event.currentTarget.select()}
                    className="font-mono text-sm"
                  />
                  <Button type="button" variant="outline" onClick={handleCopy}>
                    Copy link
                  </Button>
                  <Button type="button" variant="outline" asChild>
                    <a href={newLink} target="_blank" rel="noopener noreferrer">
                      Open page
                    </a>
                  </Button>
                </div>
              </div>
            )}

            {hasBeenPublished && !newLink && (
              <p className="text-muted-foreground">
                The public link was shown when the page was first published and is not stored in readable form.
                {canWrite && ' If it is lost, create a new link below.'}
              </p>
            )}

            {canWrite && publication && (isLive || hasBeenPublished) && (
              <div className="flex flex-wrap gap-2">
                {publication.status === PublicationStatuses.PUBLISHED && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => handleStatus(PublicationStatusActions.CLOSE, 'Comments are closed')}
                  >
                    {pendingAction === PublicationStatusActions.CLOSE ? 'Closing...' : 'Close comments now'}
                  </Button>
                )}
                {publication.status === PublicationStatuses.CLOSED && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => handleStatus(PublicationStatusActions.REOPEN, 'Comments are open again')}
                  >
                    {pendingAction === PublicationStatusActions.REOPEN ? 'Reopening...' : 'Reopen comments'}
                  </Button>
                )}
                {isLive && (
                  <Button
                    type="button"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => setConfirming(ConfirmActions.TAKE_DOWN)}
                  >
                    {pendingAction === PublicationStatusActions.TAKE_DOWN ? 'Taking down...' : 'Take page down'}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  disabled={isBusy}
                  onClick={() => setConfirming(ConfirmActions.NEW_LINK)}
                >
                  {pendingAction === 'new_link' ? 'Creating...' : 'Create new link'}
                </Button>
              </div>
            )}
          </CardContent>
        )}
      </Card>

      <Card className="bg-card border-border">
        <CardHeader>
          <CardTitle className="text-xl">Page content</CardTitle>
          <CardDescription>
            Facts about {projectName} for the public. Write what the project is, why it is needed, and what happens
            next. Keep it factual and impartial.
            {!canWrite && ' You can view this page but not change it.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label htmlFor="publication-headline">Headline</Label>
            <Input
              id="publication-headline"
              value={headline}
              maxLength={PUBLICATION_HEADLINE_MAX}
              onChange={(event) => setHeadline(event.target.value)}
              disabled={!canWrite || isBusy}
              aria-describedby="publication-headline-hint"
            />
            <p id="publication-headline-hint" className="text-sm text-muted-foreground">
              Optional. When left empty, the project name is used.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="publication-summary">Summary</Label>
            <Textarea
              id="publication-summary"
              rows={3}
              value={summary}
              maxLength={PUBLICATION_SUMMARY_MAX}
              onChange={(event) => setSummary(event.target.value)}
              disabled={!canWrite || isBusy}
              aria-describedby="publication-summary-hint"
            />
            <p id="publication-summary-hint" className="text-sm text-muted-foreground">
              Optional. One or two sentences shown under the headline.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="publication-body">Project story</Label>
            <Textarea
              id="publication-body"
              rows={12}
              value={body}
              maxLength={PUBLICATION_BODY_MAX}
              onChange={(event) => setBody(event.target.value)}
              disabled={!canWrite || isBusy}
              aria-describedby="publication-body-hint"
            />
            <p id="publication-body-hint" className="text-sm text-muted-foreground">
              Required to publish. Leave an empty line between paragraphs. The school name, grades served, and
              whole-school enrollment are added from the school record. No cost, staff name, or student-level
              information is shown.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="publication-tax">Tax information (optional)</Label>
            <Textarea
              id="publication-tax"
              rows={3}
              value={taxNote}
              maxLength={PUBLICATION_TAX_NOTE_MAX}
              onChange={(event) => setTaxNote(event.target.value)}
              disabled={!canWrite || isBusy}
              aria-describedby="publication-tax-hint"
            />
            <p id="publication-tax-hint" className="text-sm text-muted-foreground">
              {TAX_LINE_STAFF_HINT}
            </p>
          </div>

          <fieldset className="space-y-3">
            <legend className="text-sm font-medium text-foreground">Comment period (Pacific time)</legend>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="publication-opens">Opens</Label>
                <Input
                  id="publication-opens"
                  type="datetime-local"
                  value={opensAt}
                  onChange={(event) => setOpensAt(event.target.value)}
                  disabled={!canWrite || isBusy}
                  aria-describedby="publication-opens-hint"
                />
                <p id="publication-opens-hint" className="text-sm text-muted-foreground">
                  Optional. When left empty, the page opens as soon as it is published.
                </p>
              </div>
              <div className="space-y-2">
                <Label htmlFor="publication-closes">Closes</Label>
                <Input
                  id="publication-closes"
                  type="datetime-local"
                  value={closesAt}
                  onChange={(event) => setClosesAt(event.target.value)}
                  disabled={!canWrite || isBusy}
                  aria-describedby="publication-closes-hint"
                />
                <p id="publication-closes-hint" className="text-sm text-muted-foreground">
                  Required to publish. After this time the page stays readable and the forms are removed.
                </p>
              </div>
            </div>
          </fieldset>

          <AdvocacyWarnings findings={findings} />

          {canWrite && (
            <div className="space-y-4 border-t border-border pt-5">
              <div className="flex items-start gap-3">
                <Checkbox
                  id="publication-attestation"
                  checked={isAttested}
                  onCheckedChange={(checked) => setIsAttested(checked === true)}
                  disabled={isBusy}
                  className="mt-0.5"
                  aria-describedby="publication-attestation-hint"
                />
                <div className="space-y-1">
                  <Label htmlFor="publication-attestation" className="text-sm font-medium leading-relaxed">
                    {ED_CODE_7054_ATTESTATION}
                  </Label>
                  <p id="publication-attestation-hint" className="text-sm text-muted-foreground">
                    {isLive
                      ? 'This page is live, so every change needs this confirmation. Your name and the time are recorded.'
                      : 'Required to publish. Not needed to save a draft. Your name and the time are recorded.'}
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {isLive ? (
                  <Button type="button" onClick={handleSave} disabled={isBusy || !isAttested}>
                    {pendingAction === 'save' ? 'Saving...' : 'Save changes to the live page'}
                  </Button>
                ) : (
                  <>
                    <Button type="button" variant="outline" onClick={handleSave} disabled={isBusy}>
                      {pendingAction === 'save' ? 'Saving...' : 'Save draft'}
                    </Button>
                    <Button type="button" onClick={handlePublish} disabled={isBusy || !isAttested}>
                      {pendingAction === 'publish' ? 'Publishing...' : 'Publish page'}
                    </Button>
                  </>
                )}
              </div>
              {!isAttested && (
                <p className="text-sm text-muted-foreground">
                  {isLive
                    ? 'Confirm the statement above to save changes.'
                    : 'Confirm the statement above to publish.'}
                </p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={confirming !== null} onOpenChange={(open) => !open && setConfirming(null)}>
        <AlertDialogContent className="bg-background text-foreground border border-border">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {confirming === ConfirmActions.NEW_LINK ? 'Create a new public link?' : 'Take the public page down?'}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {confirming === ConfirmActions.NEW_LINK
                ? 'The current link stops working at once, including anywhere it was already shared or printed. The page content and all feedback stay as they are.'
                : 'The public link will show "This page is not available". Nothing is deleted: the content, comments, and questions are kept, and the same link works again when you publish again.'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() =>
                confirming === ConfirmActions.NEW_LINK
                  ? handleNewLink()
                  : handleStatus(PublicationStatusActions.TAKE_DOWN, 'The page is taken down')
              }
            >
              {confirming === ConfirmActions.NEW_LINK ? 'Create new link' : 'Take page down'}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
