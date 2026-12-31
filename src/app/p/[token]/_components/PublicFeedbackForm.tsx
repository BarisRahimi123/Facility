'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { PRIVACY_NOTE } from '@/lib/grants/publicPageText';
import {
  HONEYPOT_FIELD,
  PUBLIC_COMMENT_MAX_LENGTH,
  SURVEY_CLARITY_LABELS,
  SURVEY_CONNECTION_LABELS,
  SurveyClarityAnswers,
  SurveyConnections,
} from '@/lib/grants/publicationSchemas';
import { SupportLevels } from '@/types/grants';
import {
  ChoiceGroup,
  FormConfirmation,
  FormError,
  HoneypotField,
  postPublicForm,
  PUBLIC_TEXTAREA_CLASS,
  type ChoiceOption,
} from './PublicFormParts';

interface PublicFeedbackFormProps {
  token: string;
}

const SUPPORT_OPTIONS: ChoiceOption[] = [
  { value: SupportLevels.SUPPORT, label: 'I support it' },
  { value: SupportLevels.NEUTRAL, label: 'I am neutral or undecided' },
  { value: SupportLevels.OPPOSE, label: 'I oppose it' },
];

const CONNECTION_OPTIONS: ChoiceOption[] = Object.values(SurveyConnections).map((value) => ({
  value,
  label: SURVEY_CONNECTION_LABELS[value],
}));

const CLARITY_OPTIONS: ChoiceOption[] = Object.values(SurveyClarityAnswers).map((value) => ({
  value,
  label: SURVEY_CLARITY_LABELS[value],
}));

/** Short survey: three single-choice questions and an optional comment. No name or email is asked. */
export function PublicFeedbackForm({ token }: PublicFeedbackFormProps) {
  const [supportLevel, setSupportLevel] = useState<string | null>(null);
  const [connection, setConnection] = useState<string | null>(null);
  const [clarity, setClarity] = useState<string | null>(null);
  const [comment, setComment] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [isSent, setIsSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmationRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (isSent) confirmationRef.current?.focus();
  }, [isSent]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supportLevel && comment.trim() === '') {
      setError('Choose an answer to the first question or write a comment.');
      return;
    }
    setIsSending(true);
    setError(null);

    const outcome = await postPublicForm(`/api/public/projects/${encodeURIComponent(token)}/feedback`, {
      support_level: supportLevel,
      connection,
      clarity,
      comment: comment === '' ? null : comment,
      [HONEYPOT_FIELD]: honeypot,
    });

    setIsSending(false);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    setIsSent(true);
  }

  const charactersLeft = PUBLIC_COMMENT_MAX_LENGTH - comment.length;

  return (
    <div className="space-y-6">
      <FormConfirmation
        headingRef={confirmationRef}
        title={isSent ? 'Thank you. Your feedback was received.' : null}
        detail="District staff will read it and include it in the summary of what the public said."
      />

      {!isSent && (
        <form onSubmit={handleSubmit} noValidate className="relative space-y-6" aria-describedby="feedback-privacy">
          <p id="feedback-privacy" className="text-sm leading-relaxed text-muted-foreground">
            {PRIVACY_NOTE}
          </p>

          <ChoiceGroup
            name="support"
            legend="Based on the information on this page, what is your view of this project?"
            options={SUPPORT_OPTIONS}
            value={supportLevel}
            onChange={setSupportLevel}
            disabled={isSending}
          />
          <ChoiceGroup
            name="connection"
            legend="What is your connection to the school? (optional)"
            options={CONNECTION_OPTIONS}
            value={connection}
            onChange={setConnection}
            disabled={isSending}
          />
          <ChoiceGroup
            name="clarity"
            legend="Was the information on this page clear? (optional)"
            options={CLARITY_OPTIONS}
            value={clarity}
            onChange={setClarity}
            disabled={isSending}
          />

          <div className="space-y-2">
            <label htmlFor="feedback-comment" className="block text-base font-semibold text-foreground">
              Comments (optional)
            </label>
            <textarea
              id="feedback-comment"
              name="comment"
              rows={5}
              maxLength={PUBLIC_COMMENT_MAX_LENGTH}
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              disabled={isSending}
              aria-describedby="feedback-comment-hint"
              className={PUBLIC_TEXTAREA_CLASS}
            />
            <p id="feedback-comment-hint" className="text-sm text-muted-foreground">
              {charactersLeft.toLocaleString('en-US')} of {PUBLIC_COMMENT_MAX_LENGTH.toLocaleString('en-US')}{' '}
              characters left.
            </p>
          </div>

          <HoneypotField id="feedback-website" value={honeypot} onChange={setHoneypot} />
          <FormError id="feedback-error" message={error} />

          <Button type="submit" size="lg" disabled={isSending}>
            {isSending ? 'Sending...' : 'Send feedback'}
          </Button>
        </form>
      )}
    </div>
  );
}
