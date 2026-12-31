'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { answerProjectQuestion, moderatePublicInput } from '@/app/actions/project-publications';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { lintAdvocacy } from '@/lib/grants/advocacyLint';
import { formatPacificDateTime } from '@/lib/grants/pacificTime';
import { STAFF_BROWN_ACT_NOTE } from '@/lib/grants/publicPageText';
import {
  MODERATION_REASON_LABELS,
  ModerationActions,
  PublicInputKinds,
  QUESTION_ANSWER_MAX,
} from '@/lib/grants/publicationSchemas';
import type { InboxQuestionItem } from '@/lib/grants/publicationWorkspace';
import { ModerationStatuses } from '@/types/grants';
import { AdvocacyWarnings } from './AdvocacyWarnings';
import { ModerationDialog, type ModerationTarget } from './ModerationDialog';

interface QuestionsInboxProps {
  questions: InboxQuestionItem[];
  canWrite: boolean;
}

const PAGE_SIZE = 25;

function isAnswered(question: InboxQuestionItem): boolean {
  return typeof question.answer === 'string' && question.answer.trim() !== '';
}

/** Public questions. Only district staff answer; an answered question that is not hidden appears on the public page. */
export function QuestionsInbox({ questions, canWrite }: QuestionsInboxProps) {
  const [shown, setShown] = useState(PAGE_SIZE);
  const [moderating, setModerating] = useState<ModerationTarget | null>(null);
  const visible = questions.slice(0, shown);

  return (
    <div className="space-y-6">
      <Card className="bg-card border-border">
        <CardHeader>
          <CardTitle className="text-xl">Questions from the public</CardTitle>
          <CardDescription>
            A question appears on the public page, with its answer, once staff answer it. Unanswered and hidden
            questions are not shown publicly. Questions cannot be edited or deleted.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="rounded-md border border-border bg-muted px-4 py-3 text-sm text-foreground" role="note">
            <p className="font-semibold">Staff answers only (Brown Act)</p>
            <p>{STAFF_BROWN_ACT_NOTE}</p>
          </div>

          {questions.length === 0 ? (
            <p className="text-sm text-muted-foreground">No questions have been received.</p>
          ) : (
            <ul className="divide-y divide-border rounded-md border border-border">
              {visible.map((question) => (
                <QuestionRow
                  key={question.id}
                  question={question}
                  canWrite={canWrite}
                  onHide={() =>
                    setModerating({ kind: PublicInputKinds.QUESTION, id: question.id, text: question.question })
                  }
                />
              ))}
            </ul>
          )}

          {questions.length > visible.length && (
            <Button type="button" variant="outline" onClick={() => setShown((count) => count + PAGE_SIZE)}>
              Show {Math.min(PAGE_SIZE, questions.length - visible.length)} more
            </Button>
          )}
        </CardContent>
      </Card>

      {moderating && <ModerationDialog target={moderating} onClose={() => setModerating(null)} />}
    </div>
  );
}

interface QuestionRowProps {
  question: InboxQuestionItem;
  canWrite: boolean;
  onHide: () => void;
}

function QuestionRow({ question, canWrite, onHide }: QuestionRowProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(question.answer ?? '');
  const [pending, setPending] = useState<string | null>(null);
  const isHidden = question.moderation_status === ModerationStatuses.HIDDEN;
  const answered = isAnswered(question);
  const isBusy = pending !== null || isRefreshing;
  const answerFieldId = `question-answer-${question.id}`;
  const warningsId = `question-answer-warnings-${question.id}`;

  const findings = useMemo(
    () => (isEditing ? lintAdvocacy([{ key: 'answer', label: 'Answer', text: draft }]) : []),
    [isEditing, draft]
  );

  async function saveAnswer(answer: string | null) {
    setPending(answer === null ? 'remove' : 'save');
    const result = await answerProjectQuestion(question.id, { answer });
    setPending(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success(answer === null ? 'Answer removed. The question is off the public page.' : 'Answer saved');
    setIsEditing(false);
    if (answer === null) setDraft('');
    startRefresh(() => router.refresh());
  }

  async function handleRestore() {
    setPending('restore');
    const result = await moderatePublicInput(PublicInputKinds.QUESTION, question.id, {
      action: ModerationActions.RESTORE,
    });
    setPending(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('The question is restored');
    startRefresh(() => router.refresh());
  }

  return (
    <li className="space-y-3 px-3 py-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {isHidden ? (
          <Badge variant="outline">
            Hidden{question.moderation_reason ? `: ${MODERATION_REASON_LABELS[question.moderation_reason]}` : ''}
          </Badge>
        ) : answered ? (
          <Badge>Answered, on the public page</Badge>
        ) : (
          <Badge variant="secondary">Waiting for an answer</Badge>
        )}
        <span className="text-muted-foreground">{formatPacificDateTime(question.created_at)}</span>
      </div>

      {question.is_withheld ? (
        <p className="text-muted-foreground">
          The text of this hidden question is available to district admins and site managers.
        </p>
      ) : (
        <p className="whitespace-pre-line break-words font-medium text-foreground">{question.question}</p>
      )}

      {isHidden && question.moderation_note && (
        <p className="text-muted-foreground">Note for the record: {question.moderation_note}</p>
      )}

      {answered && !isEditing && (
        <div className="space-y-1 rounded-md border border-border bg-background px-3 py-2">
          <p className="text-muted-foreground">
            Staff answer{question.answered_at ? `, ${formatPacificDateTime(question.answered_at)}` : ''}
            {isHidden ? ' (not shown publicly while the question is hidden)' : ''}
          </p>
          <p className="whitespace-pre-line break-words text-foreground">{question.answer}</p>
        </div>
      )}

      {isEditing && (
        <div className="space-y-2">
          <Label htmlFor={answerFieldId}>Staff answer</Label>
          <Textarea
            id={answerFieldId}
            rows={4}
            value={draft}
            maxLength={QUESTION_ANSWER_MAX}
            onChange={(event) => setDraft(event.target.value)}
            disabled={isBusy}
            aria-describedby={`${answerFieldId}-hint ${warningsId}`}
          />
          <p id={`${answerFieldId}-hint`} className="text-sm text-muted-foreground">
            The answer appears on the public page as soon as it is saved. Keep it factual and impartial.
          </p>
          <AdvocacyWarnings id={warningsId} findings={findings} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="sm" disabled={isBusy || draft.trim() === ''} onClick={() => saveAnswer(draft)}>
              {pending === 'save' ? 'Saving...' : 'Save answer'}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isBusy}
              onClick={() => {
                setIsEditing(false);
                setDraft(question.answer ?? '');
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      )}

      {canWrite && !isEditing && (
        <div className="flex flex-wrap gap-2">
          {!isHidden && (
            <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={() => setIsEditing(true)}>
              {answered ? 'Edit answer' : 'Answer'}
            </Button>
          )}
          {answered && (
            <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={() => saveAnswer(null)}>
              {pending === 'remove' ? 'Removing...' : 'Remove answer'}
            </Button>
          )}
          {isHidden ? (
            <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={handleRestore}>
              {pending === 'restore' ? 'Restoring...' : 'Restore'}
            </Button>
          ) : (
            <Button type="button" size="sm" variant="outline" disabled={isBusy} onClick={onHide}>
              Hide
            </Button>
          )}
        </div>
      )}
    </li>
  );
}
