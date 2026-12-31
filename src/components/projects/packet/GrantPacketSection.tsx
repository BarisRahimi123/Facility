import type { ReactNode } from 'react';
import { notFound } from 'next/navigation';
import { MODERNIZATION_DISCLAIMER } from '@/lib/grants/eligibility';
import { GRANT_PACKET_STATUS_LABELS } from '@/lib/grants/packetLabels';
import { loadPacketWorkspace } from '@/lib/grants/packetWorkspace';
import type { ProjectWorkspaceContext } from '@/lib/grants/projectWorkspace';
import { PacketTemplatePanel } from './PacketTemplatePanel';
import { PacketTemplateTabs, type PacketTemplateTab } from './PacketTemplateTabs';

interface GrantPacketSectionProps {
  context: ProjectWorkspaceContext;
}

/**
 * Grant Packet: one readiness packet per template. Facts come from the live
 * school, building, and district records; staff add the narrative and budget.
 */
export async function GrantPacketSection({ context }: GrantPacketSectionProps) {
  const workspace = await loadPacketWorkspace(context.project.id);
  if (!workspace) notFound();

  const tabs: PacketTemplateTab[] = workspace.templates.map((view) => ({
    key: view.template.key,
    label: view.template.short_name,
    status: view.packet
      ? `${view.evaluation.readiness.score}% · ${GRANT_PACKET_STATUS_LABELS[view.packet.status]}`
      : 'Not started',
  }));
  const panels: Record<string, ReactNode> = {};
  for (const view of workspace.templates) {
    panels[view.template.key] = <PacketTemplatePanel workspace={workspace} view={view} />;
  }
  const firstStarted = workspace.templates.find((view) => view.packet !== null);

  return (
    <div className="space-y-6">
      <p
        role="note"
        className="rounded-md border border-border bg-muted px-4 py-3 text-sm text-muted-foreground"
      >
        <span className="font-medium text-foreground">Readiness hints only.</span> A packet here helps the
        district prepare. It is not an application and it does not decide eligibility or funding.{' '}
        {MODERNIZATION_DISCLAIMER} The district still submits in OPSC Online or the funder&apos;s own portal.
      </p>

      <PacketTemplateTabs
        tabs={tabs}
        defaultTab={(firstStarted ?? workspace.templates[0]).template.key}
        panels={panels}
      />
    </div>
  );
}
