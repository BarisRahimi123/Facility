import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { StalePacketFactsBanner } from '@/components/projects/packet/StalePacketFactsBanner';
import { PACKET_TEMPLATE_PARAM, packetHref } from '@/components/projects/packet/packetHrefs';
import { PacketPrintDocument } from '@/components/projects/packet/print/PacketPrintDocument';
import { PrintButton } from '@/components/projects/packet/print/PrintButton';
import { loadPacketWorkspace } from '@/lib/grants/packetWorkspace';
import { isGrantTemplateKey } from '@/lib/grants/templates';

interface PacketPrintPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

export const metadata: Metadata = {
  title: 'Grant packet print view',
};

// Print view of one grant packet. It sits outside the (app) and (workspace)
// route groups on purpose: no sidebar, top bar, or section nav on paper.
// The middleware still requires a session for /projects, and the loader
// answers "no access" and "no such project" the same way.
export default async function PacketPrintPage({ params, searchParams }: PacketPrintPageProps) {
  const { id } = await params;
  const workspace = await loadPacketWorkspace(id);
  if (!workspace) notFound();

  const requestedTemplate = (await searchParams)[PACKET_TEMPLATE_PARAM];
  const started = workspace.templates.filter((view) => view.packet !== null);
  const view = isGrantTemplateKey(requestedTemplate)
    ? started.find((candidate) => candidate.template.key === requestedTemplate)
    : started[0];
  if (!view || !view.packet) notFound();

  return (
    <main className="min-h-screen bg-muted print:bg-background">
      <div className="no-print mx-auto flex max-w-4xl flex-col gap-3 px-8 pt-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={packetHref(workspace.context.project.id, view.template.key)}
            className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            <ChevronLeft aria-hidden="true" className="h-4 w-4" />
            Back to the grant packet
          </Link>
          <PrintButton />
        </div>
        {view.is_stale && (
          <StalePacketFactsBanner
            packetId={view.packet.id}
            capturedAt={view.packet.facts_snapshot_at}
            hasStoredFacts={view.stored_facts !== null}
            canWrite={workspace.context.can_write}
            isPrintView
          />
        )}
      </div>
      <div className="py-6 print:py-0">
        <PacketPrintDocument workspace={workspace} view={view} />
      </div>
    </main>
  );
}
