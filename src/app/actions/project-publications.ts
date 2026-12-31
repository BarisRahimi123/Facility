'use server';

import { revalidatePath } from 'next/cache';
import { assertDistrictWrite, requireGrantUser } from '@/lib/grants/access';
import { lintAdvocacy } from '@/lib/grants/advocacyLint';
import { writeGrantAudit } from '@/lib/grants/audit';
import { isPhotoLinkType } from '@/lib/grants/projectPhotos';
import {
  ModerationActions,
  PublicationStatusActions,
  PublicInputKinds,
  moderationSchema,
  photoAttestationSchema,
  publicationContentSchema,
  publicationStatusActionSchema,
  publicInputKindSchema,
  questionAnswerSchema,
  whatWeHeardSchema,
  type ModerationInput,
  type PhotoAttestationInput,
  type PublicationContentInput,
  type PublicationStatusAction,
  type PublicInputKind,
  type QuestionAnswerInput,
  type WhatWeHeardInput,
} from '@/lib/grants/publicationSchemas';
import type { PublicationView } from '@/lib/grants/publicationWorkspace';
import { generatePublicToken, hashPublicToken, publicPagePath } from '@/lib/grants/publicToken';
import { firstIssue, type ActionResult } from '@/lib/grants/schemas';
import { getServiceRoleClient } from '@/lib/supabase/server';
import { ModerationStatuses, PublicationStatuses, type JsonObject, type PublicationStatus } from '@/types/grants';

// Public Page and Feedback actions (Phase 4).
//
// Same pattern as capital-projects.ts: identify the caller with the cookie
// client, check district write access explicitly, then write with the service
// role. The grant tables also carry RLS for any direct client access.
//
// Rules this file keeps:
//   - A page cannot go live, and live content cannot change, without the
//     Education Code 7054 attestation made in the same request.
//   - The raw link token is returned once, when it is created. Only its hash is stored.
//   - Comments and questions are never edited or deleted. Moderation sets a
//     status and a required reason; the original text stays.
//   - A publication is never deleted. It is closed or taken down.

type AdminClient = ReturnType<typeof getServiceRoleClient>;
type GrantUser = Awaited<ReturnType<typeof requireGrantUser>>;

interface ProjectRef {
  id: string;
  district_id: string;
  name: string;
}

interface PublicationRow extends PublicationView {
  district_id: string;
  project_id: string;
}

const PUBLICATION_COLUMNS =
  'id, district_id, project_id, status, headline, summary, body, tax_impact_note, opens_at, closes_at, ed_code_7054_attested, ed_code_7054_attested_at, what_we_heard, what_we_heard_published_at, published_at, updated_at';

const ATTESTATION_REQUIRED =
  'Confirm the Education Code 7054 statement. A page cannot be live without it.';

async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Something went wrong' };
  }
}

function revalidatePublicPageSection(projectId: string) {
  revalidatePath(`/projects/${projectId}/public-page`);
}

function toView(row: PublicationRow): PublicationView {
  return {
    id: row.id,
    status: row.status,
    headline: row.headline,
    summary: row.summary,
    body: row.body,
    tax_impact_note: row.tax_impact_note,
    opens_at: row.opens_at,
    closes_at: row.closes_at,
    ed_code_7054_attested: row.ed_code_7054_attested,
    ed_code_7054_attested_at: row.ed_code_7054_attested_at,
    what_we_heard: row.what_we_heard,
    what_we_heard_published_at: row.what_we_heard_published_at,
    published_at: row.published_at,
    updated_at: row.updated_at,
  };
}

async function loadProjectRef(admin: AdminClient, projectId: string): Promise<ProjectRef> {
  const { data, error } = await admin
    .from('capital_projects')
    .select('id, district_id, name')
    .eq('id', projectId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Capital project not found');
  return data as ProjectRef;
}

async function loadPublication(admin: AdminClient, project: ProjectRef): Promise<PublicationRow | null> {
  const { data, error } = await admin
    .from('project_publications')
    .select(PUBLICATION_COLUMNS)
    .eq('project_id', project.id)
    .eq('district_id', project.district_id)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as PublicationRow | null) ?? null;
}

async function requirePublication(admin: AdminClient, project: ProjectRef): Promise<PublicationRow> {
  const publication = await loadPublication(admin, project);
  if (!publication) throw new Error('This project has no public page yet');
  return publication;
}

async function updatePublication(
  admin: AdminClient,
  publication: PublicationRow,
  changes: Record<string, unknown>
): Promise<PublicationRow> {
  const { data, error } = await admin
    .from('project_publications')
    .update(changes)
    .eq('id', publication.id)
    .eq('district_id', publication.district_id)
    .select(PUBLICATION_COLUMNS)
    .single();
  if (error || !data) throw new Error(error?.message || 'Could not save the public page');
  return data as PublicationRow;
}

async function audit(
  admin: AdminClient,
  user: GrantUser,
  districtId: string,
  action: string,
  resourceType: string,
  resourceId: string,
  metadata: JsonObject = {}
) {
  await writeGrantAudit(admin, {
    district_id: districtId,
    actor_id: user.id,
    actor_email: user.email,
    action,
    resource_type: resourceType,
    resource_id: resourceId,
    metadata,
  });
}

function attestationStamp(user: GrantUser) {
  return {
    ed_code_7054_attested: true,
    ed_code_7054_attested_by: user.id,
    ed_code_7054_attested_at: new Date().toISOString(),
  };
}

const NO_ATTESTATION = {
  ed_code_7054_attested: false,
  ed_code_7054_attested_by: null,
  ed_code_7054_attested_at: null,
};

function advocacyFindingCount(content: {
  headline: string | null;
  summary: string | null;
  body: string | null;
  tax_impact_note: string | null;
}): number {
  return lintAdvocacy([
    { key: 'headline', label: 'Headline', text: content.headline },
    { key: 'summary', label: 'Summary', text: content.summary },
    { key: 'body', label: 'Project story', text: content.body },
    { key: 'tax_impact_note', label: 'Tax information', text: content.tax_impact_note },
  ]).length;
}

function isLive(status: PublicationStatus): boolean {
  return status !== PublicationStatuses.DRAFT;
}

// ---------------------------------------------------------------------------
// Page content and publishing
// ---------------------------------------------------------------------------

export interface SavePublicationInput {
  content: PublicationContentInput;
  /** Education Code 7054 attestation. Required whenever the page is live. */
  attested?: boolean;
}

/**
 * Saves the page content and window. A draft saves freely and holds no
 * attestation. A live page (published or closed) saves only with the
 * attestation, which is stamped again with the caller and the time.
 */
export async function savePublicationContent(
  projectId: string,
  input: SavePublicationInput
): Promise<ActionResult<PublicationView>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = publicationContentSchema.safeParse(input.content);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const project = await loadProjectRef(admin, projectId);
    await assertDistrictWrite(user.id, project.district_id);
    const existing = await loadPublication(admin, project);

    if (!existing) {
      // The first link token is created at publish. Until then the row holds
      // the hash of a token nobody has.
      const { data, error } = await admin
        .from('project_publications')
        .insert({
          ...parsed.data,
          district_id: project.district_id,
          project_id: project.id,
          token_hash: hashPublicToken(generatePublicToken()),
          created_by: user.id,
        })
        .select(PUBLICATION_COLUMNS)
        .single();
      if (error || !data) throw new Error(error?.message || 'Could not save the public page');
      await audit(admin, user, project.district_id, 'project_publication.create', 'project_publication', data.id, {
        project_id: project.id,
      });
      revalidatePublicPageSection(project.id);
      return toView(data as PublicationRow);
    }

    if (isLive(existing.status)) {
      if (input.attested !== true) throw new Error(ATTESTATION_REQUIRED);
      if (!parsed.data.closes_at) throw new Error('A live page needs a closing time for comments');
      if (!parsed.data.body) throw new Error('A live page needs a project story');
    }

    const saved = await updatePublication(admin, existing, {
      ...parsed.data,
      ...(isLive(existing.status) ? attestationStamp(user) : NO_ATTESTATION),
    });
    await audit(admin, user, project.district_id, 'project_publication.update', 'project_publication', saved.id, {
      project_id: project.id,
      status: saved.status,
      attested: isLive(existing.status),
      advocacy_findings: advocacyFindingCount(parsed.data),
    });
    revalidatePublicPageSection(project.id);
    return toView(saved);
  });
}

export interface PublishResult {
  publication: PublicationView;
  /**
   * Path of the public page, with the raw token. Present only when a new link
   * was created. It cannot be read back later, because only its hash is stored.
   */
  public_path: string | null;
}

/** Saves the content and takes the page live. Requires the Education Code 7054 attestation. */
export async function publishProjectPage(
  projectId: string,
  input: SavePublicationInput
): Promise<ActionResult<PublishResult>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = publicationContentSchema.safeParse(input.content);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));
    if (input.attested !== true) throw new Error(ATTESTATION_REQUIRED);
    if (!parsed.data.body) throw new Error('Write the project story before publishing');
    if (!parsed.data.closes_at) throw new Error('Set the closing time for comments before publishing');
    if (new Date(parsed.data.closes_at).getTime() <= Date.now()) {
      throw new Error('The closing time for comments must be in the future');
    }

    const admin = getServiceRoleClient();
    const project = await loadProjectRef(admin, projectId);
    await assertDistrictWrite(user.id, project.district_id);
    const existing = await loadPublication(admin, project);
    if (existing && isLive(existing.status)) {
      throw new Error('This page is already live. Save your changes instead.');
    }

    // A page that was live before keeps its link, so links already shared keep working.
    const isFirstPublish = !existing?.published_at;
    const token = isFirstPublish ? generatePublicToken() : null;
    const now = new Date().toISOString();
    const changes = {
      ...parsed.data,
      ...attestationStamp(user),
      status: PublicationStatuses.PUBLISHED,
      published_at: now,
      published_by: user.id,
      ...(token ? { token_hash: hashPublicToken(token) } : {}),
    };

    let saved: PublicationRow;
    if (existing) {
      saved = await updatePublication(admin, existing, changes);
    } else {
      const { data, error } = await admin
        .from('project_publications')
        .insert({
          ...changes,
          // A page with no row yet is always a first publish, so `token` is set; the fallback keeps the column filled.
          token_hash: hashPublicToken(token ?? generatePublicToken()),
          district_id: project.district_id,
          project_id: project.id,
          created_by: user.id,
        })
        .select(PUBLICATION_COLUMNS)
        .single();
      if (error || !data) throw new Error(error?.message || 'Could not publish the page');
      saved = data as PublicationRow;
    }

    await audit(admin, user, project.district_id, 'project_publication.publish', 'project_publication', saved.id, {
      project_id: project.id,
      ed_code_7054_attested: true,
      new_link: Boolean(token),
      advocacy_findings: advocacyFindingCount(parsed.data),
    });
    revalidatePublicPageSection(project.id);
    return { publication: toView(saved), public_path: token ? publicPagePath(token) : null };
  });
}

/** Closes the comment period, reopens it, or takes the page down. Nothing is deleted. */
export async function changePublicationStatus(
  projectId: string,
  action: PublicationStatusAction
): Promise<ActionResult<PublicationView>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsedAction = publicationStatusActionSchema.safeParse(action);
    if (!parsedAction.success) throw new Error('Unknown action');

    const admin = getServiceRoleClient();
    const project = await loadProjectRef(admin, projectId);
    await assertDistrictWrite(user.id, project.district_id);
    const publication = await requirePublication(admin, project);

    let changes: Record<string, unknown>;
    if (parsedAction.data === PublicationStatusActions.CLOSE) {
      if (publication.status !== PublicationStatuses.PUBLISHED) {
        throw new Error('Only a published page can be closed to comments');
      }
      changes = { status: PublicationStatuses.CLOSED };
    } else if (parsedAction.data === PublicationStatusActions.REOPEN) {
      if (publication.status !== PublicationStatuses.CLOSED) {
        throw new Error('Only a closed page can be reopened');
      }
      if (!publication.closes_at || new Date(publication.closes_at).getTime() <= Date.now()) {
        throw new Error('Set a closing time in the future and save it, then reopen the page');
      }
      changes = { status: PublicationStatuses.PUBLISHED };
    } else {
      if (!isLive(publication.status)) throw new Error('This page is not live');
      // Back to a draft: the attestation no longer stands and is asked for again at publish.
      changes = { status: PublicationStatuses.DRAFT, ...NO_ATTESTATION };
    }

    const saved = await updatePublication(admin, publication, changes);
    await audit(
      admin,
      user,
      project.district_id,
      `project_publication.${parsedAction.data}`,
      'project_publication',
      saved.id,
      { project_id: project.id }
    );
    revalidatePublicPageSection(project.id);
    return toView(saved);
  });
}

/** Replaces the public link. The old link stops working at once. */
export async function createNewPublicLink(projectId: string): Promise<ActionResult<PublishResult>> {
  return run(async () => {
    const user = await requireGrantUser();
    const admin = getServiceRoleClient();
    const project = await loadProjectRef(admin, projectId);
    await assertDistrictWrite(user.id, project.district_id);
    const publication = await requirePublication(admin, project);
    if (!publication.published_at) throw new Error('Publish the page first. Publishing creates its link.');

    const token = generatePublicToken();
    const saved = await updatePublication(admin, publication, { token_hash: hashPublicToken(token) });
    await audit(admin, user, project.district_id, 'project_publication.new_link', 'project_publication', saved.id, {
      project_id: project.id,
    });
    revalidatePublicPageSection(project.id);
    return { publication: toView(saved), public_path: publicPagePath(token) };
  });
}

// ---------------------------------------------------------------------------
// Photos: FERPA attestation
// ---------------------------------------------------------------------------

/**
 * Approves a photo exhibit for the public page, or withdraws the approval.
 * Approval needs a text description of the photo and records who approved it and when.
 */
export async function setPhotoPublicAttestation(
  linkId: string,
  input: PhotoAttestationInput
): Promise<ActionResult<{ id: string; public_safe_attested: boolean }>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = photoAttestationSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const { data: link, error: linkError } = await admin
      .from('capital_project_links')
      .select('id, district_id, project_id, link_type, public_safe_attested')
      .eq('id', linkId)
      .maybeSingle();
    if (linkError) throw new Error(linkError.message);
    if (!link) throw new Error('Photo not found');
    await assertDistrictWrite(user.id, link.district_id);
    if (!isPhotoLinkType(link.link_type)) throw new Error('Only photos can appear on the public page');

    const attestation = parsed.data.attested
      ? {
          public_safe_attested: true,
          public_safe_attested_by: user.id,
          public_safe_attested_at: new Date().toISOString(),
        }
      : { public_safe_attested: false, public_safe_attested_by: null, public_safe_attested_at: null };

    const { error } = await admin
      .from('capital_project_links')
      .update({ alt_text: parsed.data.alt_text, title: parsed.data.caption, ...attestation })
      .eq('id', link.id)
      .eq('district_id', link.district_id);
    if (error) throw new Error(error.message);

    if (parsed.data.attested !== link.public_safe_attested) {
      await audit(
        admin,
        user,
        link.district_id,
        parsed.data.attested ? 'capital_project.link_attest' : 'capital_project.link_unattest',
        'capital_project_link',
        link.id,
        { project_id: link.project_id, basis: 'ferpa_public_photo' }
      );
    }
    revalidatePublicPageSection(link.project_id);
    revalidatePath(`/projects/${link.project_id}`);
    return { id: link.id, public_safe_attested: parsed.data.attested };
  });
}

// ---------------------------------------------------------------------------
// Inbox: moderation and answers
// ---------------------------------------------------------------------------

const INPUT_TABLES: Record<PublicInputKind, 'project_feedback' | 'project_questions'> = {
  [PublicInputKinds.FEEDBACK]: 'project_feedback',
  [PublicInputKinds.QUESTION]: 'project_questions',
};

/**
 * Hides a comment or question for spam, personal information, or a safety
 * concern, or restores it. The original text is never changed.
 */
export async function moderatePublicInput(
  kind: PublicInputKind,
  id: string,
  input: ModerationInput
): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsedKind = publicInputKindSchema.safeParse(kind);
    if (!parsedKind.success) throw new Error('Unknown submission type');
    const parsed = moderationSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const table = INPUT_TABLES[parsedKind.data];
    const { data: row, error: rowError } = await admin
      .from(table)
      .select('id, district_id, project_id')
      .eq('id', id)
      .maybeSingle();
    if (rowError) throw new Error(rowError.message);
    if (!row) throw new Error('Submission not found');
    await assertDistrictWrite(user.id, row.district_id);

    const now = new Date().toISOString();
    const changes =
      parsed.data.action === ModerationActions.HIDE
        ? {
            moderation_status: ModerationStatuses.HIDDEN,
            moderation_reason: parsed.data.reason,
            moderation_note: parsed.data.note ?? null,
            moderated_by: user.id,
            moderated_at: now,
          }
        : {
            moderation_status: ModerationStatuses.VISIBLE,
            moderation_reason: null,
            moderation_note: null,
            moderated_by: user.id,
            moderated_at: now,
          };

    const { error } = await admin.from(table).update(changes).eq('id', row.id).eq('district_id', row.district_id);
    if (error) throw new Error(error.message);

    await audit(
      admin,
      user,
      row.district_id,
      `${table}.${parsed.data.action}`,
      table,
      row.id,
      parsed.data.action === ModerationActions.HIDE
        ? { project_id: row.project_id, reason: parsed.data.reason }
        : { project_id: row.project_id }
    );
    revalidatePublicPageSection(row.project_id);
    return { id: row.id };
  });
}

/** Saves the staff answer to a public question. A null answer removes it. */
export async function answerProjectQuestion(
  questionId: string,
  input: QuestionAnswerInput
): Promise<ActionResult<{ id: string }>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = questionAnswerSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const { data: row, error: rowError } = await admin
      .from('project_questions')
      .select('id, district_id, project_id')
      .eq('id', questionId)
      .maybeSingle();
    if (rowError) throw new Error(rowError.message);
    if (!row) throw new Error('Question not found');
    await assertDistrictWrite(user.id, row.district_id);

    const changes = parsed.data.answer
      ? { answer: parsed.data.answer, answered_by: user.id, answered_at: new Date().toISOString() }
      : { answer: null, answered_by: null, answered_at: null };
    const { error } = await admin
      .from('project_questions')
      .update(changes)
      .eq('id', row.id)
      .eq('district_id', row.district_id);
    if (error) throw new Error(error.message);

    await audit(
      admin,
      user,
      row.district_id,
      parsed.data.answer ? 'project_questions.answer' : 'project_questions.answer_removed',
      'project_questions',
      row.id,
      {
        project_id: row.project_id,
        advocacy_findings: lintAdvocacy([{ key: 'answer', label: 'Answer', text: parsed.data.answer }]).length,
      }
    );
    revalidatePublicPageSection(row.project_id);
    return { id: row.id };
  });
}

// ---------------------------------------------------------------------------
// What We Heard
// ---------------------------------------------------------------------------

/** Saves the district's summary of public input, as a staff draft or on the public page. */
export async function saveWhatWeHeard(
  projectId: string,
  input: WhatWeHeardInput
): Promise<ActionResult<PublicationView>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = whatWeHeardSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const project = await loadProjectRef(admin, projectId);
    await assertDistrictWrite(user.id, project.district_id);
    const publication = await requirePublication(admin, project);

    const saved = await updatePublication(admin, publication, {
      what_we_heard: parsed.data.text,
      what_we_heard_published_at: parsed.data.publish ? new Date().toISOString() : null,
      // On a live page the summary is public content, so the attestation is stamped again.
      ...(parsed.data.publish && isLive(publication.status) ? attestationStamp(user) : {}),
    });
    await audit(
      admin,
      user,
      project.district_id,
      parsed.data.publish ? 'project_publication.what_we_heard_publish' : 'project_publication.what_we_heard_save',
      'project_publication',
      saved.id,
      {
        project_id: project.id,
        advocacy_findings: lintAdvocacy([{ key: 'what_we_heard', label: 'What We Heard', text: parsed.data.text }])
          .length,
      }
    );
    revalidatePublicPageSection(project.id);
    return toView(saved);
  });
}
