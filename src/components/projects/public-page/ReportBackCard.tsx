'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { saveWhatWeHeard } from '@/app/actions/project-publications';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { lintAdvocacy } from '@/lib/grants/advocacyLint';
import { formatPacificDateTime } from '@/lib/grants/pacificTime';
import { ED_CODE_7054_ATTESTATION } from '@/lib/grants/publicPageText';
import { WHAT_WE_HEARD_MAX } from '@/lib/grants/publicationSchemas';
import type { PublicationView } from '@/lib/grants/publicationWorkspace';
import { AdvocacyWarnings } from './AdvocacyWarnings';

interface ReportBackCardProps {
  projectId: string;
  publication: PublicationView;
  canWrite: boolean;
}

/** "What We Heard": the district's report back to the public, and the two downloads. */
export function ReportBackCard({ projectId, publication, canWrite }: ReportBackCardProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [text, setText] = useState(publication.what_we_heard ?? '');
  const [isAttested, setIsAttested] = useState(false);
  const [pending, setPending] = useState<string | null>(null);
  const isPosted = Boolean(publication.what_we_heard_published_at);
  const isBusy = pending !== null || isRefreshing;

  const findings = useMemo(
    () => lintAdvocacy([{ key: 'what_we_heard', label: 'What We Heard', text }]),
    [text]
  );

  async function handleSave(publish: boolean) {
    setPending(publish ? 'publish' : 'draft');
    const result = await saveWhatWeHeard(projectId, {
      text: text.trim() === '' ? null : text,
      publish,
      attested: publish ? isAttested : undefined,
    });
    setPending(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(
      publish
        ? 'What We Heard is posted on the public page'
        : isPosted
          ? 'Saved as a draft and removed from the public page'
          : 'Draft saved'
    );
    setIsAttested(false);
    startRefresh(() => router.refresh());
  }

  return (
    <div className="space-y-6">
      <Card className="bg-card border-border">
        <CardHeader>
          <div className="flex flex-wrap items-center gap-3">
            <CardTitle className="text-xl">What We Heard</CardTitle>
            <Badge variant={isPosted ? 'default' : 'secondary'}>
              {isPosted ? 'Posted on the public page' : 'Not posted'}
            </Badge>
          </div>
          <CardDescription>
            The district&rsquo;s report back to the public: what people said, and how it was considered. This keeps
            the promise made on the public page. Report every view fairly, including views the district does not
            share.
            {isPosted && ` Posted ${formatPacificDateTime(publication.what_we_heard_published_at)}.`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="what-we-heard">Summary of public input</Label>
            <Textarea
              id="what-we-heard"
              rows={10}
              value={text}
              maxLength={WHAT_WE_HEARD_MAX}
              onChange={(event) => setText(event.target.value)}
              disabled={!canWrite || isBusy}
              aria-describedby="what-we-heard-hint"
            />
            <p id="what-we-heard-hint" className="text-sm text-muted-foreground">
              Written by staff. Nothing is generated for you. Leave an empty line between paragraphs. Do not quote
              a comment in a way that identifies the person who wrote it.
            </p>
          </div>

          <AdvocacyWarnings findings={findings} />

          {canWrite && (
            <div className="space-y-4 border-t border-border pt-4">
              <div className="flex items-start gap-3">
                <Checkbox
                  id="what-we-heard-attestation"
                  checked={isAttested}
                  onCheckedChange={(checked) => setIsAttested(checked === true)}
                  disabled={isBusy}
                  className="mt-0.5"
                />
                <Label htmlFor="what-we-heard-attestation" className="text-sm font-medium leading-relaxed">
                  {ED_CODE_7054_ATTESTATION}
                </Label>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button type="button" variant="outline" disabled={isBusy} onClick={() => handleSave(false)}>
                  {pending === 'draft'
                    ? 'Saving...'
                    : isPosted
                      ? 'Save as draft and remove from the public page'
                      : 'Save draft'}
                </Button>
                <Button
                  type="button"
                  disabled={isBusy || !isAttested || text.trim() === ''}
                  onClick={() => handleSave(true)}
                >
                  {pending === 'publish' ? 'Posting...' : isPosted ? 'Post changes' : 'Post to the public page'}
                </Button>
              </div>
              {!isAttested && (
                <p className="text-sm text-muted-foreground">Confirm the statement above to post the summary.</p>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="bg-card border-border">
        <CardHeader>
          <CardTitle className="text-xl">Downloads</CardTitle>
          <CardDescription>Both files are built from the live records at the moment you download them.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 text-sm">
          <div className="space-y-2">
            <p className="font-medium text-foreground">Board summary (PDF)</p>
            <p className="text-muted-foreground">
              Response counts, the support split, keyword themes, What We Heard, answered questions, and the
              comments that are not hidden. Hidden submissions appear only as counts.
            </p>
            <Button variant="outline" asChild>
              <a href={`/projects/${projectId}/public-page/board-summary`} download>
                Download board summary
              </a>
            </Button>
          </div>

          <div className="space-y-2 border-t border-border pt-5">
            <p className="font-medium text-foreground">Public records export (CSV)</p>
            <p className="text-muted-foreground">
              Every comment and question exactly as submitted, for a California Public Records Act request. This
              file includes the original text of hidden submissions, which can hold personal information. Review
              and redact it as the law requires before releasing it. Each download is recorded in the audit log.
            </p>
            {canWrite ? (
              <Button variant="outline" asChild>
                <a href={`/projects/${projectId}/public-page/records-export`} download>
                  Download public records export
                </a>
              </Button>
            ) : (
              <p className="text-foreground">Only district admins and site managers can download this file.</p>
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
