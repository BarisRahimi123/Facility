// Server-side reads for the staff Public Page and Feedback section and its
// exports. Same pattern as projectWorkspace.ts: the caller's district access is
// already established by `loadProjectContext`, then the service role reads.
//
// Every query names its columns. `token_hash` and `ip_hash` are never
// selected, so they cannot reach a browser or an export from here.

import { getServiceRoleClient } from '@/lib/supabase/server';
import {
  ModerationStatuses,
  type ModerationReason,
  type ModerationStatus,
  type PublicationStatus,
  type SupportLevel,
} from '@/types/grants';
import type { CpraRecord } from './cpraCsv';
import { summarizeFeedback, type FeedbackSummary } from './feedbackSummary';
import { themesForComment } from './feedbackThemes';
import { loadProjectPhotos, type ProjectPhoto } from './projectPhotos';
import type { ProjectWorkspaceContext } from './projectWorkspace';
import { resolvePublicPagePhase, PublicPagePhases, type PublicPagePhase } from './publicationWindow';

type AdminClient = ReturnType<typeof getServiceRoleClient>;

/** The publication as staff see it. No token hash. */
export interface PublicationView {
  id: string;
  status: PublicationStatus;
  headline: string | null;
  summary: string | null;
  body: string | null;
  tax_impact_note: string | null;
  opens_at: string | null;
  closes_at: string | null;
  ed_code_7054_attested: boolean;
  ed_code_7054_attested_at: string | null;
  what_we_heard: string | null;
  what_we_heard_published_at: string | null;
  published_at: string | null;
  updated_at: string;
}

const PUBLICATION_VIEW_COLUMNS =
  'id, status, headline, summary, body, tax_impact_note, opens_at, closes_at, ed_code_7054_attested, ed_code_7054_attested_at, what_we_heard, what_we_heard_published_at, published_at, updated_at';

interface FeedbackRow {
  id: string;
  created_at: string;
  support_level: SupportLevel | null;
  survey_answers: Record<string, unknown> | null;
  comment_original: string | null;
  moderation_status: ModerationStatus;
  moderation_reason: ModerationReason | null;
  moderation_note: string | null;
  moderated_by: string | null;
  moderated_at: string | null;
}

interface QuestionRow {
  id: string;
  created_at: string;
  question_original: string;
  answer: string | null;
  answered_by: string | null;
  answered_at: string | null;
  moderation_status: ModerationStatus;
  moderation_reason: ModerationReason | null;
  moderation_note: string | null;
  moderated_by: string | null;
  moderated_at: string | null;
}

const FEEDBACK_COLUMNS =
  'id, created_at, support_level, survey_answers, comment_original, moderation_status, moderation_reason, moderation_note, moderated_by, moderated_at';
const QUESTION_COLUMNS =
  'id, created_at, question_original, answer, answered_by, answered_at, moderation_status, moderation_reason, moderation_note, moderated_by, moderated_at';

const PAGE_SIZE = 1000;
const MAX_ROWS = 50_000;

/** Reads every row of one publication, past the API's per-request row cap. */
async function selectAllForPublication<T>(
  admin: AdminClient,
  table: 'project_feedback' | 'project_questions',
  columns: string,
  publicationId: string
): Promise<T[]> {
  const rows: T[] = [];
  for (let from = 0; from < MAX_ROWS; from += PAGE_SIZE) {
    const { data, error } = await admin
      .from(table)
      .select(columns)
      .eq('publication_id', publicationId)
      .order('created_at', { ascending: false })
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw new Error(error.message);
    rows.push(...((data ?? []) as unknown as T[]));
    if (!data || data.length < PAGE_SIZE) break;
  }
  return rows;
}

function surveyAnswer(answers: Record<string, unknown> | null, key: string): string | null {
  const value = answers?.[key];
  return typeof value === 'string' && value !== '' ? value : null;
}

export async function loadPublicationView(
  admin: AdminClient,
  project: { id: string; district_id: string }
): Promise<PublicationView | null> {
  const { data, error } = await admin
    .from('project_publications')
    .select(PUBLICATION_VIEW_COLUMNS)
    .eq('project_id', project.id)
    .eq('district_id', project.district_id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PublicationView | null) ?? null;
}

export interface InboxFeedbackItem {
  id: string;
  created_at: string;
  support_level: SupportLevel | null;
  connection: string | null;
  clarity: string | null;
  /** Null when the person wrote no comment, or when `is_withheld` is true. */
  comment: string | null;
  /** True when the text of a hidden submission is held back from a view-only member. */
  is_withheld: boolean;
  moderation_status: ModerationStatus;
  moderation_reason: ModerationReason | null;
  moderation_note: string | null;
  moderated_at: string | null;
  themes: string[];
}

export interface InboxQuestionItem {
  id: string;
  created_at: string;
  /** Null only when `is_withheld` is true. */
  question: string | null;
  is_withheld: boolean;
  answer: string | null;
  answered_at: string | null;
  moderation_status: ModerationStatus;
  moderation_reason: ModerationReason | null;
  moderation_note: string | null;
  moderated_at: string | null;
}

export interface PublicationWorkspace {
  publication: PublicationView | null;
  phase: PublicPagePhase;
  /** Every photo exhibit of the project, attested or not. */
  photos: ProjectPhoto[];
  feedback: InboxFeedbackItem[];
  questions: InboxQuestionItem[];
  summary: FeedbackSummary;
}

/**
 * Everything the Public Page and Feedback section shows. A member who can only
 * view the project does not receive the text of hidden submissions: those were
 * hidden for spam, personal information, or safety.
 */
export async function loadPublicationWorkspace(context: ProjectWorkspaceContext): Promise<PublicationWorkspace> {
  const admin = getServiceRoleClient();
  const { project } = context;

  const [publication, photos] = await Promise.all([
    loadPublicationView(admin, project),
    loadProjectPhotos(admin, project),
  ]);

  const [feedbackRows, questionRows] = publication
    ? await Promise.all([
        selectAllForPublication<FeedbackRow>(admin, 'project_feedback', FEEDBACK_COLUMNS, publication.id),
        selectAllForPublication<QuestionRow>(admin, 'project_questions', QUESTION_COLUMNS, publication.id),
      ])
    : [[], []];

  const withhold = (status: ModerationStatus) => status === ModerationStatuses.HIDDEN && !context.can_write;

  return {
    publication,
    phase: publication ? resolvePublicPagePhase(publication) : PublicPagePhases.NOT_PUBLISHED,
    photos,
    feedback: feedbackRows.map((row) => {
      const isWithheld = withhold(row.moderation_status);
      return {
        id: row.id,
        created_at: row.created_at,
        support_level: row.support_level,
        connection: surveyAnswer(row.survey_answers, 'connection'),
        clarity: surveyAnswer(row.survey_answers, 'clarity'),
        comment: isWithheld ? null : row.comment_original,
        is_withheld: isWithheld,
        moderation_status: row.moderation_status,
        moderation_reason: row.moderation_reason,
        moderation_note: isWithheld ? null : row.moderation_note,
        moderated_at: row.moderated_at,
        themes: row.moderation_status === ModerationStatuses.HIDDEN ? [] : themesForComment(row.comment_original),
      };
    }),
    questions: questionRows.map((row) => {
      const isWithheld = withhold(row.moderation_status);
      return {
        id: row.id,
        created_at: row.created_at,
        question: isWithheld ? null : row.question_original,
        is_withheld: isWithheld,
        answer: row.answer,
        answered_at: row.answered_at,
        moderation_status: row.moderation_status,
        moderation_reason: row.moderation_reason,
        moderation_note: isWithheld ? null : row.moderation_note,
        moderated_at: row.moderated_at,
      };
    }),
    summary: summarizeFeedback(
      feedbackRows.map((row) => ({
        support_level: row.support_level,
        comment: row.comment_original,
        moderation_status: row.moderation_status,
        moderation_reason: row.moderation_reason,
      })),
      questionRows
    ),
  };
}

export interface PublicationRecords {
  publication: PublicationView;
  summary: FeedbackSummary;
  /** Comments that are not hidden, newest first, for the board summary. */
  visible_comments: { created_at: string; support_level: SupportLevel | null; comment: string }[];
  /** Questions that are not hidden and have an answer. */
  answered_questions: { question: string; answer: string; answered_at: string | null }[];
  /** Every comment and question, hidden ones included, for the public records export. */
  cpra_records: CpraRecord[];
}

/** Full record of one project's public input, for the board summary and the public records export. */
export async function loadPublicationRecords(
  project: { id: string; district_id: string }
): Promise<PublicationRecords | null> {
  const admin = getServiceRoleClient();
  const publication = await loadPublicationView(admin, project);
  if (!publication) return null;

  const [feedbackRows, questionRows] = await Promise.all([
    selectAllForPublication<FeedbackRow>(admin, 'project_feedback', FEEDBACK_COLUMNS, publication.id),
    selectAllForPublication<QuestionRow>(admin, 'project_questions', QUESTION_COLUMNS, publication.id),
  ]);

  const staffIds = Array.from(
    new Set(
      [
        ...feedbackRows.map((row) => row.moderated_by),
        ...questionRows.flatMap((row) => [row.moderated_by, row.answered_by]),
      ].filter((id): id is string => Boolean(id))
    )
  );
  const staffNames = new Map<string, string>();
  if (staffIds.length > 0) {
    const { data: staff } = await admin.from('users').select('id, email').in('id', staffIds);
    for (const person of staff ?? []) {
      if (person.email) staffNames.set(String(person.id), String(person.email));
    }
  }
  const staffLabel = (id: string | null) => (id ? (staffNames.get(id) ?? id) : null);

  const cpraRecords: CpraRecord[] = [
    ...feedbackRows.map<CpraRecord>((row) => ({
      record_type: 'comment',
      id: row.id,
      submitted_at: row.created_at,
      support_level: row.support_level,
      connection: surveyAnswer(row.survey_answers, 'connection'),
      clarity: surveyAnswer(row.survey_answers, 'clarity'),
      original_text: row.comment_original,
      moderation_status: row.moderation_status,
      moderation_reason: row.moderation_reason,
      moderation_note: row.moderation_note,
      moderated_at: row.moderated_at,
      moderated_by: staffLabel(row.moderated_by),
      staff_answer: null,
      answered_at: null,
      answered_by: null,
    })),
    ...questionRows.map<CpraRecord>((row) => ({
      record_type: 'question',
      id: row.id,
      submitted_at: row.created_at,
      support_level: null,
      connection: null,
      clarity: null,
      original_text: row.question_original,
      moderation_status: row.moderation_status,
      moderation_reason: row.moderation_reason,
      moderation_note: row.moderation_note,
      moderated_at: row.moderated_at,
      moderated_by: staffLabel(row.moderated_by),
      staff_answer: row.answer,
      answered_at: row.answered_at,
      answered_by: staffLabel(row.answered_by),
    })),
  ];

  return {
    publication,
    summary: summarizeFeedback(
      feedbackRows.map((row) => ({
        support_level: row.support_level,
        comment: row.comment_original,
        moderation_status: row.moderation_status,
        moderation_reason: row.moderation_reason,
      })),
      questionRows
    ),
    visible_comments: feedbackRows.flatMap((row) =>
      row.moderation_status === ModerationStatuses.VISIBLE &&
      row.comment_original &&
      row.comment_original.trim() !== ''
        ? [{ created_at: row.created_at, support_level: row.support_level, comment: row.comment_original }]
        : []
    ),
    answered_questions: questionRows.flatMap((row) =>
      row.moderation_status === ModerationStatuses.VISIBLE && row.answer && row.answer.trim() !== ''
        ? [{ question: row.question_original, answer: row.answer, answered_at: row.answered_at }]
        : []
    ),
    cpra_records: cpraRecords,
  };
}
