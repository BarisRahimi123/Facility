import type { PacketTemplateView, PacketWorkspace } from '@/lib/grants/packetWorkspace';
import { EvidenceChecklistCard } from './EvidenceChecklistCard';
import { InventoryCard } from './InventoryCard';
import { MasterPlanBanner } from './MasterPlanBanner';
import { buildMissingDataGroups } from './missingData';
import { NarrativeBudgetForm } from './NarrativeBudgetForm';
import { Prop2MatchCard } from './Prop2MatchCard';
import { ReadinessCard } from './ReadinessCard';
import { StalePacketFactsBanner } from './StalePacketFactsBanner';
import { StartPacketCard } from './StartPacketCard';
import { narrativeAnchorId } from './packetHrefs';

interface PacketTemplatePanelProps {
  workspace: PacketWorkspace;
  view: PacketTemplateView;
}

/** Everything shown for one packet template: a start card, or the packet builder. */
export function PacketTemplatePanel({ workspace, view }: PacketTemplatePanelProps) {
  const { context, facts } = workspace;
  const { template, packet, evaluation } = view;
  const { project } = context;

  if (!packet) {
    return (
      <StartPacketCard
        projectId={project.id}
        templateKey={template.key}
        name={template.name}
        description={template.description}
        submissionNote={template.submission_note}
        fieldCount={evaluation.fields.length}
        exhibitLabels={evaluation.exhibits.filter((exhibit) => exhibit.is_required).map((exhibit) => exhibit.label)}
        engagementDefinition={
          evaluation.readiness.community_engagement_applies ? evaluation.engagement.definition : null
        }
        canWrite={context.can_write}
      />
    );
  }

  const missingGroups = buildMissingDataGroups({
    projectId: project.id,
    templateKey: template.key,
    evaluation,
    fundingPath: facts.project.funding_path,
    facilityRow: workspace.facility_row,
    buildingRows: workspace.building_rows,
    canWrite: context.can_write,
    canManageDistrict: context.can_manage_district,
  });

  return (
    <>
      {template.shows_sfp_hints && <MasterPlanBanner banner={facts.master_plan} projectId={project.id} />}

      {view.is_stale && (
        <StalePacketFactsBanner
          packetId={packet.id}
          capturedAt={packet.facts_snapshot_at}
          hasStoredFacts={view.stored_facts !== null}
          canWrite={context.can_write}
        />
      )}

      <ReadinessCard
        projectId={project.id}
        packet={packet}
        templateKey={template.key}
        templateName={template.name}
        submissionNote={template.submission_note}
        evaluation={evaluation}
        missingGroups={missingGroups}
        canWrite={context.can_write}
      />

      <InventoryCard
        projectId={project.id}
        templateKey={template.key}
        facts={facts}
        facilityRow={context.can_write ? workspace.facility_row : null}
        buildingRows={context.can_write ? workspace.building_rows : []}
        showsSfpHints={template.shows_sfp_hints}
        canManageDistrict={context.can_manage_district}
      />

      {template.shows_sfp_hints && (
        <Prop2MatchCard
          projectId={project.id}
          templateKey={template.key}
          facts={facts}
          canManageDistrict={context.can_manage_district}
        />
      )}

      <NarrativeBudgetForm
        key={packet.id}
        anchorId={narrativeAnchorId(template.key)}
        packetId={packet.id}
        projectId={project.id}
        answers={view.answers}
        projectNeedStatement={facts.project.need_statement}
        estimatedTotalCost={facts.project.estimated_total_cost}
        localMatchAmount={facts.project.local_match_amount}
        localMatchSource={facts.project.local_match_source}
        hasFinancialHardship={facts.project.financial_hardship}
        canWrite={context.can_write}
      />

      <EvidenceChecklistCard
        projectId={project.id}
        checks={evaluation.exhibits}
        exhibits={workspace.exhibits}
        unavailable={workspace.unavailable}
        canWrite={context.can_write}
      />
    </>
  );
}
