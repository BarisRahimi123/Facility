// Server-side reads for the public project page at /p/[token] and the public
// API under /api/public/projects/[token].
//
// There is no login here. The token in the URL is the only credential: it is
// hashed with SHA-256 and matched against project_publications.token_hash.
// Only after that match does the service role read anything, and every read
// names its columns. The grant tables have no anon policy and this file never
// touches form_tokens.

import { cache } from 'react';
import { getServiceRoleClient } from '@/lib/supabase/server';
import type { CapitalProjectType, ModerationStatus, PublicationStatus } from '@/types/grants';
import { loadProjectPhotos } from './projectPhotos';
import { assemblePublicProjectPage, type PublicProjectPage } from './publicPageAssembly';
import { hashPublicToken, isWellFormedPublicToken } from './publicToken';

type AdminClient = ReturnType<typeof getServiceRoleClient>;

/** Internal row behind a public token. Never returned to a visitor. */
export interface TokenPublication {
  id: string;
  district_id: string;
  project_id: string;
  status: PublicationStatus;
  headline: string | null;
  summary: string | null;
  body: string | null;
  tax_impact_note: string | null;
  opens_at: string | null;
  closes_at: string | null;
  what_we_heard: string | null;
  what_we_heard_published_at: string | null;
}

const TOKEN_PUBLICATION_COLUMNS =
  'id, district_id, project_id, status, headline, summary, body, tax_impact_note, opens_at, closes_at, what_we_heard, what_we_heard_published_at';

/** The publication a token opens, or null. Malformed tokens never reach the database. */
export async function findPublicationByToken(admin: AdminClient, token: string): Promise<TokenPublication | null> {
  if (!isWellFormedPublicToken(token)) return null;

  const { data, error } = await admin
    .from('project_publications')
    .select(TOKEN_PUBLICATION_COLUMNS)
    .eq('token_hash', hashPublicToken(token))
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data as TokenPublication | null) ?? null;
}

/**
 * Everything the public may see for a token, or null when the token matches
 * nothing, the page is a draft, or its opening time has not arrived. Callers
 * answer every null the same way, so a visitor cannot tell the cases apart.
 */
export const loadPublicProjectPage = cache(async (token: string): Promise<PublicProjectPage | null> => {
  const admin = getServiceRoleClient();
  const publication = await findPublicationByToken(admin, token);
  if (!publication) return null;

  const { data: project, error: projectError } = await admin
    .from('capital_projects')
    .select('id, district_id, facility_id, name, project_type')
    .eq('id', publication.project_id)
    .eq('district_id', publication.district_id)
    .maybeSingle();
  if (projectError) throw new Error(projectError.message);
  if (!project) return null;

  const [facilityResult, districtResult, questionsResult, photos] = await Promise.all([
    admin.from('facilities').select('name, grade_span, enrollment').eq('id', project.facility_id).maybeSingle(),
    admin.from('districts').select('name').eq('id', project.district_id).maybeSingle(),
    admin
      .from('project_questions')
      .select('question_original, answer, answered_at, moderation_status')
      .eq('publication_id', publication.id)
      .eq('moderation_status', 'visible')
      .not('answer', 'is', null)
      .order('answered_at', { ascending: false }),
    loadProjectPhotos(
      admin,
      { id: project.id, district_id: project.district_id, facility_id: project.facility_id },
      { attestedOnly: true }
    ),
  ]);
  if (questionsResult.error) throw new Error(questionsResult.error.message);

  return assemblePublicProjectPage({
    publication,
    project: { name: String(project.name), project_type: project.project_type as CapitalProjectType },
    facility: facilityResult.data ?? null,
    district: districtResult.data ?? null,
    photos,
    questions: (questionsResult.data ?? []) as {
      question_original: string;
      answer: string | null;
      answered_at: string | null;
      moderation_status: ModerationStatus;
    }[],
  });
});
