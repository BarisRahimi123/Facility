// Input validation and value lists for the public page, the public API, and
// src/app/actions/project-publications.ts. Kept out of the 'use server' file
// so client forms can reuse them.

import { z } from 'zod';
import { ModerationReasons, SupportLevels, type ModerationReason, type SupportLevel } from '@/types/grants';

function valuesOf<T extends string>(map: Record<string, T>): [T, ...T[]] {
  return Object.values(map) as [T, ...T[]];
}

// ---------------------------------------------------------------------------
// Public survey
// ---------------------------------------------------------------------------

export const SurveyConnections = {
  PARENT_GUARDIAN: 'parent_guardian',
  STUDENT: 'student',
  STAFF: 'staff',
  NEIGHBOR: 'neighbor',
  COMMUNITY_MEMBER: 'community_member',
  OTHER: 'other',
} as const;
export type SurveyConnection = typeof SurveyConnections[keyof typeof SurveyConnections];

export const SurveyClarityAnswers = {
  YES: 'yes',
  SOMEWHAT: 'somewhat',
  NO: 'no',
} as const;
export type SurveyClarityAnswer = typeof SurveyClarityAnswers[keyof typeof SurveyClarityAnswers];

export const SUPPORT_LEVEL_LABELS: Record<SupportLevel, string> = {
  [SupportLevels.SUPPORT]: 'Support',
  [SupportLevels.NEUTRAL]: 'Neutral or undecided',
  [SupportLevels.OPPOSE]: 'Oppose',
};

export const SURVEY_CONNECTION_LABELS: Record<SurveyConnection, string> = {
  [SurveyConnections.PARENT_GUARDIAN]: 'Parent or guardian of a student',
  [SurveyConnections.STUDENT]: 'Student',
  [SurveyConnections.STAFF]: 'School or district employee',
  [SurveyConnections.NEIGHBOR]: 'Neighbor of the school',
  [SurveyConnections.COMMUNITY_MEMBER]: 'Other community member',
  [SurveyConnections.OTHER]: 'Something else',
};

export const SURVEY_CLARITY_LABELS: Record<SurveyClarityAnswer, string> = {
  [SurveyClarityAnswers.YES]: 'Yes',
  [SurveyClarityAnswers.SOMEWHAT]: 'Somewhat',
  [SurveyClarityAnswers.NO]: 'No',
};

export const MODERATION_REASON_LABELS: Record<ModerationReason, string> = {
  [ModerationReasons.SPAM]: 'Spam',
  [ModerationReasons.PII]: 'Personal information',
  [ModerationReasons.SAFETY]: 'Safety concern',
};

export const PUBLIC_COMMENT_MAX_LENGTH = 2000;
export const PUBLIC_QUESTION_MAX_LENGTH = 1000;
/** Largest request body the public API reads. */
export const PUBLIC_BODY_MAX_BYTES = 16_384;

/** Submissions allowed per network address, per page, per hour. Mirrors the SQL function. */
export const PUBLIC_RATE_LIMIT_COUNT = 5;
export const PUBLIC_RATE_LIMIT_WINDOW_SECONDS = 3600;

/**
 * Name of the form field people never see. A value in it marks the request as
 * automated; the API answers as if it had saved the submission and stores nothing.
 */
export const HONEYPOT_FIELD = 'website';

const honeypot = z.string().max(500).nullable().optional();

function hasText(value: string | null | undefined): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

export const publicFeedbackSchema = z
  .object({
    support_level: z.enum(valuesOf(SupportLevels)).nullable().optional(),
    connection: z.enum(valuesOf(SurveyConnections)).nullable().optional(),
    clarity: z.enum(valuesOf(SurveyClarityAnswers)).nullable().optional(),
    // Stored exactly as sent, so it is not trimmed here.
    comment: z
      .string()
      .max(PUBLIC_COMMENT_MAX_LENGTH, `Keep your comment to ${PUBLIC_COMMENT_MAX_LENGTH} characters or fewer`)
      .nullable()
      .optional(),
    [HONEYPOT_FIELD]: honeypot,
  })
  .strict()
  .refine(
    (value) => hasText(value[HONEYPOT_FIELD]) || Boolean(value.support_level) || hasText(value.comment),
    'Choose an answer to the first question or write a comment'
  );
export type PublicFeedbackInput = z.infer<typeof publicFeedbackSchema>;

export const publicQuestionSchema = z
  .object({
    question: z
      .string()
      .max(PUBLIC_QUESTION_MAX_LENGTH, `Keep your question to ${PUBLIC_QUESTION_MAX_LENGTH} characters or fewer`)
      .nullable()
      .optional(),
    [HONEYPOT_FIELD]: honeypot,
  })
  .strict()
  .refine((value) => hasText(value[HONEYPOT_FIELD]) || hasText(value.question), 'Write your question');
export type PublicQuestionInput = z.infer<typeof publicQuestionSchema>;

export function isHoneypotFilled(value: { [HONEYPOT_FIELD]?: string | null }): boolean {
  return hasText(value[HONEYPOT_FIELD]);
}

// ---------------------------------------------------------------------------
// Staff actions
// ---------------------------------------------------------------------------

const optionalText = (max: number) => z.string().trim().max(max).nullable();
const optionalInstant = z.string().datetime({ offset: true }).nullable();

export const PUBLICATION_HEADLINE_MAX = 200;
export const PUBLICATION_SUMMARY_MAX = 1000;
export const PUBLICATION_BODY_MAX = 20_000;
export const PUBLICATION_TAX_NOTE_MAX = 1000;
export const WHAT_WE_HEARD_MAX = 20_000;
export const QUESTION_ANSWER_MAX = 5000;
export const PHOTO_ALT_TEXT_MAX = 500;
export const PHOTO_CAPTION_MAX = 300;
export const MODERATION_NOTE_MAX = 1000;

export const publicationContentSchema = z
  .object({
    headline: optionalText(PUBLICATION_HEADLINE_MAX),
    summary: optionalText(PUBLICATION_SUMMARY_MAX),
    body: optionalText(PUBLICATION_BODY_MAX),
    /** District-entered text only. Never computed. */
    tax_impact_note: optionalText(PUBLICATION_TAX_NOTE_MAX),
    opens_at: optionalInstant,
    closes_at: optionalInstant,
  })
  .strict()
  .refine(
    (value) =>
      !value.opens_at || !value.closes_at || new Date(value.closes_at).getTime() > new Date(value.opens_at).getTime(),
    'The closing time must be after the opening time'
  );
export type PublicationContentInput = z.input<typeof publicationContentSchema>;

export const PublicationStatusActions = {
  /** published to closed: the page stays readable, the forms are removed. */
  CLOSE: 'close',
  /** closed to published. */
  REOPEN: 'reopen',
  /** published or closed to draft: the link stops working. Nothing is deleted. */
  TAKE_DOWN: 'take_down',
} as const;
export type PublicationStatusAction = typeof PublicationStatusActions[keyof typeof PublicationStatusActions];

export const publicationStatusActionSchema = z.enum(valuesOf(PublicationStatusActions));

export const photoAttestationSchema = z
  .object({
    attested: z.boolean(),
    alt_text: optionalText(PHOTO_ALT_TEXT_MAX),
    caption: optionalText(PHOTO_CAPTION_MAX),
  })
  .strict()
  .refine(
    (value) => !value.attested || (value.alt_text ?? '') !== '',
    'Describe the photo before approving it. Screen readers read the description in place of the photo.'
  );
export type PhotoAttestationInput = z.input<typeof photoAttestationSchema>;

export const ModerationActions = {
  HIDE: 'hide',
  RESTORE: 'restore',
} as const;
export type ModerationAction = typeof ModerationActions[keyof typeof ModerationActions];

export const moderationSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal(ModerationActions.HIDE),
      reason: z.enum(valuesOf(ModerationReasons), {
        errorMap: () => ({ message: 'Choose the reason for hiding this submission' }),
      }),
      note: optionalText(MODERATION_NOTE_MAX).optional(),
    })
    .strict(),
  z.object({ action: z.literal(ModerationActions.RESTORE) }).strict(),
]);
export type ModerationInput = z.input<typeof moderationSchema>;

export const PublicInputKinds = {
  FEEDBACK: 'feedback',
  QUESTION: 'question',
} as const;
export type PublicInputKind = typeof PublicInputKinds[keyof typeof PublicInputKinds];

export const publicInputKindSchema = z.enum(valuesOf(PublicInputKinds));

export const questionAnswerSchema = z
  .object({
    /** Null removes the answer, which also takes the question off the public page. */
    answer: z.string().trim().min(1, 'Write the answer').max(QUESTION_ANSWER_MAX).nullable(),
  })
  .strict();
export type QuestionAnswerInput = z.input<typeof questionAnswerSchema>;

export const whatWeHeardSchema = z
  .object({
    text: optionalText(WHAT_WE_HEARD_MAX),
    /** True shows the summary on the public page. False keeps or returns it to a staff draft. */
    publish: z.boolean(),
    /** Education Code 7054 attestation. Required to publish, because the summary becomes page content. */
    attested: z.boolean().optional(),
  })
  .strict()
  .refine((value) => !value.publish || (value.text ?? '') !== '', 'Write the summary before publishing it')
  .refine(
    (value) => !value.publish || value.attested === true,
    'Confirm the Education Code 7054 statement before publishing the summary'
  );
export type WhatWeHeardInput = z.input<typeof whatWeHeardSchema>;
