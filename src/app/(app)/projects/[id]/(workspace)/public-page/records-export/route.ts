import { NextResponse } from 'next/server';
import { requireGrantUser } from '@/lib/grants/access';
import { writeGrantAudit } from '@/lib/grants/audit';
import { buildCpraCsv } from '@/lib/grants/cpraCsv';
import { loadProjectContext } from '@/lib/grants/projectWorkspace';
import { loadPublicationRecords } from '@/lib/grants/publicationWorkspace';
import { getServiceRoleClient } from '@/lib/supabase/server';

export const dynamic = 'force-dynamic';

interface RecordsExportRouteContext {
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
 * California Public Records Act export: every comment and question as
 * submitted, including the original text of hidden ones. Limited to district
 * admins, site managers, and platform admins, because hidden submissions can
 * hold personal information. Each download is written to the audit log.
 */
export async function GET(_request: Request, { params }: RecordsExportRouteContext) {
  const { id } = await params;

  let context;
  let user;
  try {
    user = await requireGrantUser();
    context = await loadProjectContext(id);
  } catch {
    return NextResponse.json({ error: 'Sign in to download this export' }, { status: 401 });
  }
  if (!context) return NextResponse.json({ error: 'Project not found' }, { status: 404 });
  if (!context.can_write) {
    return NextResponse.json(
      { error: 'Only district admins and site managers can download the public records export' },
      { status: 403 }
    );
  }

  const records = await loadPublicationRecords(context.project);
  if (!records) {
    return NextResponse.json({ error: 'This project has no public page yet' }, { status: 404 });
  }

  await writeGrantAudit(getServiceRoleClient(), {
    district_id: context.project.district_id,
    actor_id: user.id,
    actor_email: user.email,
    action: 'project_publication.records_export',
    resource_type: 'project_publication',
    resource_id: records.publication.id,
    metadata: { project_id: context.project.id, rows: records.cpra_records.length },
  });

  return new NextResponse(buildCpraCsv(records.cpra_records), {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="public-records-${fileSlug(context.project.name)}.csv"`,
      'Cache-Control': 'no-store',
    },
  });
}
