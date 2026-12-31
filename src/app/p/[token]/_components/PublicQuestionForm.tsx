'use client';

import { useEffect, useRef, useState } from 'react';
import { Button } from '@/components/ui/button';
import { HONEYPOT_FIELD, PUBLIC_QUESTION_MAX_LENGTH } from '@/lib/grants/publicationSchemas';
import {
  FormConfirmation,
  FormError,
  HoneypotField,
  postPublicForm,
  PUBLIC_TEXTAREA_CLASS,
} from './PublicFormParts';

interface PublicQuestionFormProps {
  token: string;
}

/** Question box. District staff answer; the question and its answer may then appear on the page. */
export function PublicQuestionForm({ token }: PublicQuestionFormProps) {
  const [question, setQuestion] = useState('');
  const [honeypot, setHoneypot] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [sentCount, setSentCount] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const confirmationRef = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    if (sentCount > 0) confirmationRef.current?.focus();
  }, [sentCount]);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (question.trim() === '') {
      setError('Write your question.');
      return;
    }
    setIsSending(true);
    setError(null);

    const outcome = await postPublicForm(`/api/public/projects/${encodeURIComponent(token)}/questions`, {
      question,
      [HONEYPOT_FIELD]: honeypot,
    });

    setIsSending(false);
    if (!outcome.ok) {
      setError(outcome.error);
      return;
    }
    setQuestion('');
    setSentCount((count) => count + 1);
  }

  const charactersLeft = PUBLIC_QUESTION_MAX_LENGTH - question.length;

  return (
    <div className="space-y-6">
      <FormConfirmation
        headingRef={confirmationRef}
        title={sentCount > 0 ? 'Thank you. Your question was sent.' : null}
        detail="District staff will review it. Questions and their answers may be posted on this page."
      />

      <form onSubmit={handleSubmit} noValidate className="relative space-y-4">
        <div className="space-y-2">
          <label htmlFor="question-text" className="block text-base font-semibold text-foreground">
            Your question
          </label>
          <p id="question-text-hint" className="text-sm leading-relaxed text-muted-foreground">
            District staff answer questions. Your question and the answer may be posted on this page, so do not
            include names or personal details. {charactersLeft.toLocaleString('en-US')} of{' '}
            {PUBLIC_QUESTION_MAX_LENGTH.toLocaleString('en-US')} characters left.
          </p>
          <textarea
            id="question-text"
            name="question"
            rows={4}
            maxLength={PUBLIC_QUESTION_MAX_LENGTH}
            value={question}
            onChange={(event) => setQuestion(event.target.value)}
            disabled={isSending}
            aria-describedby="question-text-hint question-error"
            aria-invalid={error !== null}
            className={PUBLIC_TEXTAREA_CLASS}
          />
        </div>

        <HoneypotField id="question-website" value={honeypot} onChange={setHoneypot} />
        <FormError id="question-error" message={error} />

        <Button type="submit" size="lg" disabled={isSending}>
          {isSending ? 'Sending...' : 'Send question'}
        </Button>
      </form>
    </div>
  );
}
