import { Zip, ZipDeflate, ZipPassThrough, strToU8 } from 'fflate';
import { NextResponse, type NextRequest } from 'next/server';
import { PACKET_TEMPLATE_PARAM } from '@/components/projects/packet/packetHrefs';
import { requireGrantUser } from '@/lib/grants/access';
import { writeGrantAudit } from '@/lib/grants/audit';
import {
  MAX_EXHIBIT_FILE_BYTES,
  MAX_EXHIBIT_ZIP_BYTES,
  buildExhibitIndexCsv,
  exhibitZipDownloadName,
  type ExhibitIndexRow,
} from '@/lib/grants/exhibitFiles';
import { buildExhibitEntries, buildPacketJson, buildPacketReadme } from '@/lib/grants/packetExport';
import { loadPacketWorkspace, type PacketTemplateView, type PacketWorkspace } from '@/lib/grants/packetWorkspace';
import { formatCalendarDate } from '@/lib/grants/labels';
import { isGrantTemplateKey } from '@/lib/grants/templates';
import { getServiceRoleClient } from '@/lib/supabase/server';
import { GrantPacketStatuses } from '@/types/grants';

// Exhibit ZIP for one packet: the files behind the project's exhibits, an
// index, and the packet's facts and answers. Every file is read through the
// project's own exhibit links and must sit under the project's school or its
// buildings; nothing is taken from the request except the project id and the
// template key.

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

interface ExportRouteContext {
  params: Promise<{ id: string }>;
}

type AdminClient = ReturnType<typeof getServiceRoleClient>;

function notFoundResponse() {
  return NextResponse.json({ error: 'Not found' }, { status: 404 });
}

function megabytes(bytes: number): string {
  return `${Math.round(bytes / (1024 * 1024))} MB`;
}

interface ZipWriter {
  addStored: (name: string, bytes: Uint8Array) => void;
  addText: (name: string, text: string) => void;
}

/** Downloads each exhibit file and adds it to the ZIP. Returns the index rows, corrected for files left out. */
async function addExhibitFiles(
  admin: AdminClient,
  workspace: PacketWorkspace,
  writer: ZipWriter
): Promise<{ rows: ExhibitIndexRow[]; included: number }> {
  const rows: ExhibitIndexRow[] = [];
  let included = 0;
  let totalBytes = 0;

  for (const { exhibit, row } of buildExhibitEntries(workspace.exhibits)) {
    const { ref } = exhibit.file;
    if (!ref || !row.file) {
      rows.push(row);
      continue;
    }

    const leftOut = (note: string) => rows.push({ ...row, file: null, file_note: note });
    const { data, error } = await admin.storage.from(ref.bucket).download(ref.path);
    if (error || !data) {
      console.error(`Grant packet export: "${ref.bucket}/${ref.path}" could not be read:`, error?.message);
      leftOut('The stored file could not be read.');
      continue;
    }
    if (data.size > MAX_EXHIBIT_FILE_BYTES) {
      leftOut(`Left out: larger than ${megabytes(MAX_EXHIBIT_FILE_BYTES)}. Download it from the school record.`);
      continue;
    }
    if (totalBytes + data.size > MAX_EXHIBIT_ZIP_BYTES) {
      leftOut(`Left out: the ZIP is limited to ${megabytes(MAX_EXHIBIT_ZIP_BYTES)}. Download it from the school record.`);
      continue;
    }

    writer.addStored(row.file, new Uint8Array(await data.arrayBuffer()));
    totalBytes += data.size;
    included += 1;
    rows.push(row);
  }

  return { rows, included };
}

async function markExported(
  admin: AdminClient,
  workspace: PacketWorkspace,
  view: PacketTemplateView,
  actor: { id: string; email?: string | null },
  metadata: { included_files: number; listed_exhibits: number }
) {
  const { packet } = view;
  if (!packet) return;

  const becomesExported = workspace.context.can_write && packet.status === GrantPacketStatuses.READY;
  if (becomesExported) {
    const { error } = await admin
      .from('grant_packets')
      .update({ status: GrantPacketStatuses.EXPORTED })
      .eq('id', packet.id)
      .eq('district_id', packet.district_id)
      .eq('status', GrantPacketStatuses.READY);
    if (error) console.error('Grant packet export: the status could not be updated:', error.message);
  }

  await writeGrantAudit(admin, {
    district_id: packet.district_id,
    actor_id: actor.id,
    actor_email: actor.email,
    action: 'grant_packet.export',
    resource_type: 'grant_packet',
    resource_id: packet.id,
    metadata: {
      project_id: packet.project_id,
      template_key: packet.template_key,
      marked_exported: becomesExported,
      ...metadata,
    },
  });
}

export async function GET(request: NextRequest, { params }: ExportRouteContext) {
  const { id } = await params;

  let user: Awaited<ReturnType<typeof requireGrantUser>>;
  let workspace: PacketWorkspace | null;
  try {
    user = await requireGrantUser();
    workspace = await loadPacketWorkspace(id);
  } catch (error) {
    console.error('Grant packet export: the packet could not be loaded:', error);
    return notFoundResponse();
  }
  if (!workspace) return notFoundResponse();

  const requestedTemplate = request.nextUrl.searchParams.get(PACKET_TEMPLATE_PARAM);
  const view = workspace.templates.find(
    (candidate) =>
      candidate.packet !== null &&
      (isGrantTemplateKey(requestedTemplate) ? candidate.template.key === requestedTemplate : true)
  );
  if (!view || !view.packet) return notFoundResponse();

  const admin = getServiceRoleClient();
  const { packet, template, evaluation } = view;
  const { project } = workspace.context;
  const generatedAt = new Date().toISOString();
  const activeWorkspace = workspace;

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const zip = new Zip((error, chunk, isFinal) => {
        if (error) {
          controller.error(error);
          return;
        }
        controller.enqueue(chunk);
        if (isFinal) controller.close();
      });
      const writer: ZipWriter = {
        // Photos and PDFs are already compressed, so they are stored as they are.
        addStored(name, bytes) {
          const entry = new ZipPassThrough(name);
          zip.add(entry);
          entry.push(bytes, true);
        },
        addText(name, text) {
          const entry = new ZipDeflate(name, { level: 6 });
          zip.add(entry);
          entry.push(strToU8(text), true);
        },
      };

      (async () => {
        const { rows, included } = await addExhibitFiles(admin, activeWorkspace, writer);
        writer.addText('exhibit-index.csv', buildExhibitIndexCsv(rows));
        writer.addText(
          'packet.json',
          buildPacketJson({
            packet,
            template_name: template.name,
            facts: view.stored_facts ?? activeWorkspace.facts,
            facts_are_stored: view.stored_facts !== null,
            answers: view.answers,
            evaluation,
            generated_at: generatedAt,
          })
        );
        writer.addText(
          'README.txt',
          buildPacketReadme({
            project_name: project.name,
            school_name: activeWorkspace.facts.facility.name,
            district_name: activeWorkspace.facts.district.name,
            template_name: template.name,
            submission_note: template.submission_note,
            shows_sfp_hints: template.shows_sfp_hints,
            readiness_score: evaluation.readiness.score,
            generated_at: `${formatCalendarDate(generatedAt)} (${generatedAt})`,
            generated_by: user.email ?? null,
            included_files: included,
            listed_exhibits: rows.length,
          })
        );
        zip.end();
        await markExported(admin, activeWorkspace, view, user, {
          included_files: included,
          listed_exhibits: rows.length,
        });
      })().catch((error) => {
        console.error('Grant packet export failed:', error);
        controller.error(error);
      });
    },
  });

  return new Response(stream, {
    headers: {
      'Content-Type': 'application/zip',
      'Content-Disposition': `attachment; filename="${exhibitZipDownloadName(project.name, template.short_name)}"`,
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
