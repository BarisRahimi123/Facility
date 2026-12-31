// Counts shown in the staff inbox and the board summary.
//
// Submissions hidden for spam, personal information, or a safety concern are
// left out of the support split and the themes, and are reported as a count
// by reason. They are never dropped from the record.
//
// Pure: no I/O.

import {
  ModerationReasons,
  ModerationStatuses,
  SupportLevels,
  type ModerationReason,
  type ModerationStatus,
  type SupportLevel,
} from '@/types/grants';
import { bucketFeedbackThemes, type ThemeBucket } from './feedbackThemes';

export interface SummaryFeedbackRow {
  support_level: SupportLevel | null;
  comment: string | null;
  moderation_status: ModerationStatus;
  moderation_reason: ModerationReason | null;
}

export interface SummaryQuestionRow {
  answer: string | null;
  moderation_status: ModerationStatus;
  moderation_reason: ModerationReason | null;
}

export interface SupportSplit {
  support: number;
  neutral: number;
  oppose: number;
  /** Responses that left the question blank. */
  no_answer: number;
}

export interface FeedbackSummary {
  /** Every survey response received, hidden ones included. */
  responses_received: number;
  /** Responses that are not hidden. The support split and themes count these. */
  responses_counted: number;
  responses_hidden: number;
  hidden_by_reason: Record<ModerationReason, number>;
  support: SupportSplit;
  /** Counted responses that include a written comment. */
  comments_counted: number;
  themes: ThemeBucket[];
  questions_received: number;
  questions_hidden: number;
  /** Not hidden and answered: these appear on the public page. */
  questions_answered: number;
  /** Not hidden and not yet answered. */
  questions_waiting: number;
}

function emptyReasonCounts(): Record<ModerationReason, number> {
  return {
    [ModerationReasons.SPAM]: 0,
    [ModerationReasons.PII]: 0,
    [ModerationReasons.SAFETY]: 0,
  };
}

function hasText(value: string | null): boolean {
  return typeof value === 'string' && value.trim() !== '';
}

export function summarizeFeedback(
  feedback: SummaryFeedbackRow[],
  questions: SummaryQuestionRow[]
): FeedbackSummary {
  const hiddenByReason = emptyReasonCounts();
  const support: SupportSplit = { support: 0, neutral: 0, oppose: 0, no_answer: 0 };
  const counted: SummaryFeedbackRow[] = [];

  for (const row of feedback) {
    if (row.moderation_status === ModerationStatuses.HIDDEN) {
      if (row.moderation_reason) hiddenByReason[row.moderation_reason] += 1;
      continue;
    }
    counted.push(row);
    if (row.support_level === SupportLevels.SUPPORT) support.support += 1;
    else if (row.support_level === SupportLevels.NEUTRAL) support.neutral += 1;
    else if (row.support_level === SupportLevels.OPPOSE) support.oppose += 1;
    else support.no_answer += 1;
  }

  const visibleQuestions = questions.filter((row) => row.moderation_status !== ModerationStatuses.HIDDEN);
  const answered = visibleQuestions.filter((row) => hasText(row.answer)).length;

  return {
    responses_received: feedback.length,
    responses_counted: counted.length,
    responses_hidden: feedback.length - counted.length,
    hidden_by_reason: hiddenByReason,
    support,
    comments_counted: counted.filter((row) => hasText(row.comment)).length,
    themes: bucketFeedbackThemes(counted),
    questions_received: questions.length,
    questions_hidden: questions.length - visibleQuestions.length,
    questions_answered: answered,
    questions_waiting: visibleQuestions.length - answered,
  };
}

/** Whole-number percentage of `part` in `total`. Zero when there is nothing to divide. */
export function percentOf(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}
