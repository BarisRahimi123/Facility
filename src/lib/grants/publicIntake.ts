// Public intake of comments and questions for a project page.
//
// Order of checks, none of which can be skipped:
//   1. The request is small JSON and passes the schema.
//   2. The token matches a publication (SHA-256 against token_hash).
//   3. The page is published and inside its window.
//   4. The honeypot field is empty. A filled honeypot is answered as a success
//      and nothing is stored.
//   5. The SQL function submit_project_public_input stores the row with the
//      service role, or refuses when the same network address has already sent
//      five submissions to this page in the last hour.
//
// Only a keyed hash of the network address is stored. The hash is keyed per
// page, so one person's submissions to two pages cannot be matched up.
// Server only: uses node:crypto.

import { createHmac } from 'crypto';
import type { z } from 'zod';
import { getServiceRoleClient } from '@/lib/supabase/server';
import { findPublicationByToken } from './publicPage';
import { isPublicPageAcceptingInput, isPublicPageVisible, resolvePublicPagePhase } from './publicationWindow';
import {
  isHoneypotFilled,
  PUBLIC_BODY_MAX_BYTES,
  PUBLIC_RATE_LIMIT_WINDOW_SECONDS,
  PublicInputKinds,
  publicFeedbackSchema,
  publicQuestionSchema,
  type PublicInputKind,
} from './publicationSchemas';

export interface PublicApiResult {
  status: number;
  body: { ok: true } | { error: string };
  headers?: Record<string, string>;
}

export const PUBLIC_API_MESSAGES = {
  NOT_AVAILABLE: 'This page is not available.',
  CLOSED: 'The comment period for this page has ended.',
  RATE_LIMITED:
    'You have reached the limit of 5 submissions per hour for this page. Please try again later.',
  INVALID_JSON: 'Send the form as JSON.',
  TOO_LARGE: 'That submission is too long.',
  UNAVAILABLE: 'We could not save your submission. Please try again.',
} as const;

/**
 * The address of the visitor as reported by the hosting proxy. Vercel sets
 * x-forwarded-for itself; behind another proxy, make sure it overwrites the
 * header, or visitors can choose their own rate-limit bucket.
 */
export function clientIpFromHeaders(headers: Headers): string {
  const forwarded = headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return forwarded || headers.get('x-real-ip')?.trim() || 'unknown';
}

function ipHashKey(): string {
  const key = process.env.PUBLIC_FEEDBACK_IP_SALT || process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error('Public feedback is not configured');
  return key;
}

/** Keyed, per-page hash of a network address. The address itself is never stored or logged. */
export function hashSubmitterIp(ip: string, publicationId: string, key: string = ipHashKey()): string {
  return createHmac('sha256', key).update(`${publicationId}:${ip}`).digest('hex');
}

interface IntakeRpcClient {
  rpc(
    name: 'submit_project_public_input',
    args: Record<string, unknown>
  ): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

function firstMessage(error: z.ZodError): string {
  return error.issues[0]?.message ?? 'Check the form and try again.';
}

function result(status: number, body: PublicApiResult['body'], headers?: Record<string, string>): PublicApiResult {
  return { status, body, headers };
}

/** Handles POST /api/public/projects/[token]/feedback and /questions. */
export async function handlePublicSubmission(
  request: Request,
  token: string,
  kind: PublicInputKind
): Promise<PublicApiResult> {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().includes('application/json')) {
    return result(415, { error: PUBLIC_API_MESSAGES.INVALID_JSON });
  }

  const raw = await request.text();
  if (Buffer.byteLength(raw, 'utf8') > PUBLIC_BODY_MAX_BYTES) {
    return result(413, { error: PUBLIC_API_MESSAGES.TOO_LARGE });
  }
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return result(400, { error: PUBLIC_API_MESSAGES.INVALID_JSON });
  }

  const parsedFeedback = kind === PublicInputKinds.FEEDBACK ? publicFeedbackSchema.safeParse(json) : null;
  const parsedQuestion = kind === PublicInputKinds.QUESTION ? publicQuestionSchema.safeParse(json) : null;
  const parsed = parsedFeedback ?? parsedQuestion;
  if (!parsed || !parsed.success) {
    return result(400, { error: parsed ? firstMessage(parsed.error) : 'Check the form and try again.' });
  }

  const admin = getServiceRoleClient();
  const publication = await findPublicationByToken(admin, token);
  const phase = publication ? resolvePublicPagePhase(publication) : null;
  if (!publication || !phase || !isPublicPageVisible(phase)) {
    return result(404, { error: PUBLIC_API_MESSAGES.NOT_AVAILABLE });
  }
  if (!isPublicPageAcceptingInput(phase)) {
    return result(403, { error: PUBLIC_API_MESSAGES.CLOSED });
  }

  // Answered like a saved submission, so automated senders learn nothing.
  if (isHoneypotFilled(parsed.data)) return result(201, { ok: true });

  const feedback = parsedFeedback?.success ? parsedFeedback.data : null;
  const question = parsedQuestion?.success ? parsedQuestion.data : null;
  const comment = feedback?.comment && feedback.comment.trim() !== '' ? feedback.comment : null;
  const surveyAnswers: Record<string, string> = {};
  if (feedback?.connection) surveyAnswers.connection = feedback.connection;
  if (feedback?.clarity) surveyAnswers.clarity = feedback.clarity;

  // The function is not in the generated database types, so the call is typed here.
  const { data, error } = await (admin as unknown as IntakeRpcClient).rpc('submit_project_public_input', {
    p_publication_id: publication.id,
    p_ip_hash: hashSubmitterIp(clientIpFromHeaders(request.headers), publication.id),
    p_kind: kind,
    p_text: kind === PublicInputKinds.FEEDBACK ? comment : (question?.question ?? null),
    p_support_level: feedback?.support_level ?? null,
    p_survey_answers: surveyAnswers,
  });
  if (error) {
    console.error('Public project intake failed:', error.message);
    return result(500, { error: PUBLIC_API_MESSAGES.UNAVAILABLE });
  }

  if (data === 'accepted') return result(201, { ok: true });
  if (data === 'rate_limited') {
    return result(
      429,
      { error: PUBLIC_API_MESSAGES.RATE_LIMITED },
      { 'Retry-After': String(PUBLIC_RATE_LIMIT_WINDOW_SECONDS) }
    );
  }
  return result(403, { error: PUBLIC_API_MESSAGES.CLOSED });
}
