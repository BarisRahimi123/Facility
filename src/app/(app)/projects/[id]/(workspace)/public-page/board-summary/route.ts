import { NextResponse } from 'next/server';
import { buildBoardSummaryPdf } from '@/lib/grants/boardSummaryPdf';
import { loadProjectContext } from '@/lib/grants/projectWorkspace';
import { loadPublicationRecords } from '@/lib/grants/publicationWorkspace';
import { PUBLIC_PAGE_PHASE_LABELS, resolvePublicPagePhase } from '@/lib/grants/publicationWindow';

export const dynamic = 'force-dynamic';

interface BoardSummaryRouteContext {
  params: Promise<{ id: string }>;
}

function fileSlug(name: string): string {
  const slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return slug || 'project';
}

/**
 * Board summary PDF. Any member who can read the project may download it: it
 * holds counts, themes, the What We Heard text, published answers, and
 * comments that are not hidden. Hidden submissions appear only as counts.
 */
export async function GET(_request: Request, { params }: BoardSummaryRouteContext) {
  const { id } = await params;

  let context;
  try {
    context = await loadProjectContext(id);
  } catch {
    return NextResponse.json({ error: 'Sign in to download this summary' }, { status: 401 });
  }
  if (!context) return NextResponse.json({ error: 'Project not found' }, { status: 404 });

  const records = await loadPublicationRecords(context.project);
  if (!records) {
    return NextResponse.json({ error: 'This project has no public page yet' }, { status: 404 });
  }

  const { publication } = records;
  const pdf = await buildBoardSummaryPdf({
    district_name: context.district.name,
    school_name: context.facility.name,
    project_name: context.project.name,
    headline: publication.headline,
    page_status_label: PUBLIC_PAGE_PHASE_LABELS[resolvePublicPagePhase(publication)],
    opens_at: publication.opens_at,
    closes_at: publication.closes_at,
    published_at: publication.published_at,
    generated_at: new Date().toISOString(),
    summary: records.summary,
    what_we_heard:
      publication.what_we_heard && publication.what_we_heard.trim() !== ''
        ? { text: publication.what_we_heard, published_at: publication.what_we_heard_published_at }
        : null,
    visible_comments: records.visible_comments,
    answered_questions: records.answered_questions,
  });

  return new NextResponse(Buffer.from(pdf), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="public-feedback-summary-${fileSlug(context.project.name)}.pdf"`,
      'Cache-Control': 'no-store',
    },
  });
}
