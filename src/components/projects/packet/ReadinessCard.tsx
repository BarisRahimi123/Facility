import { CheckCircle2, CircleDashed } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { ReadinessComponent } from '@/lib/grants/eligibility';
import { GRANT_PACKET_STATUS_LABELS } from '@/lib/grants/packetLabels';
import { READY_TO_SUBMIT_MIN_SCORE, type PacketEvaluation } from '@/lib/grants/templates';
import {
  GrantPacketStatuses,
  type GrantPacket,
  type GrantPacketStatus,
  type GrantTemplateKey,
} from '@/types/grants';
import { MissingDataDrawer } from './MissingDataDrawer';
import { countMissingItems, type MissingDataGroup } from './missingData';
import { PacketStatusActions } from './PacketStatusActions';
import { packetExportHref, packetPrintHref } from './packetHrefs';

interface ReadinessCardProps {
  projectId: string;
  packet: GrantPacket;
  templateKey: GrantTemplateKey;
  templateName: string;
  submissionNote: string;
  evaluation: PacketEvaluation;
  missingGroups: MissingDataGroup[];
  canWrite: boolean;
}

function componentSummary(component: ReadinessComponent): string {
  if (component.weight === 0) return 'Not counted for a grant-only project';
  if (component.total === 1) return component.completed === 1 ? 'Done' : 'Not done yet';
  return `${component.completed} of ${component.total}`;
}

function readinessNote(status: GrantPacketStatus, canBeReady: boolean): string {
  if (status === GrantPacketStatuses.DRAFT) {
    return canBeReady
      ? `At or above ${READY_TO_SUBMIT_MIN_SCORE}%, so this packet can be marked ready to submit.`
      : `A packet can be marked ready to submit at ${READY_TO_SUBMIT_MIN_SCORE}% or higher.`;
  }
  if (!canBeReady) return `Below the ${READY_TO_SUBMIT_MIN_SCORE}% needed to mark a packet ready.`;
  return status === GrantPacketStatuses.EXPORTED
    ? 'Marked ready to submit, and the exhibit ZIP has been downloaded.'
    : 'Marked ready to submit.';
}

/** Readiness score with its four parts, the missing-data drawer, and the packet actions. */
export function ReadinessCard({
  projectId,
  packet,
  templateKey,
  templateName,
  submissionNote,
  evaluation,
  missingGroups,
  canWrite,
}: ReadinessCardProps) {
  const { readiness } = evaluation;
  const missingCount = countMissingItems(missingGroups);
  const canBeReady = readiness.score >= READY_TO_SUBMIT_MIN_SCORE;
  const isDraft = packet.status === GrantPacketStatuses.DRAFT;

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle className="text-xl">{templateName}</CardTitle>
            <CardDescription>{submissionNote}</CardDescription>
          </div>
          <Badge variant={isDraft ? 'secondary' : 'default'}>{GRANT_PACKET_STATUS_LABELS[packet.status]}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-6">
        <div className="grid gap-6 lg:grid-cols-[minmax(0,16rem)_minmax(0,1fr)]">
          <div>
            <p className="text-sm text-muted-foreground">Readiness</p>
            <p className="mt-1 text-5xl font-semibold tracking-tight text-foreground">
              {readiness.score}
              <span className="text-2xl font-medium text-muted-foreground">%</span>
            </p>
            <div
              role="progressbar"
              aria-label="Packet readiness"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={readiness.score}
              className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted"
            >
              <div className="h-full rounded-full bg-primary" style={{ width: `${readiness.score}%` }} />
            </div>
            <p className="mt-3 text-sm text-muted-foreground">{readinessNote(packet.status, canBeReady)}</p>
          </div>

          <ul className="space-y-3">
            {readiness.components.map((component) => {
              const isDone = component.weight > 0 && component.completed === component.total;
              return (
                <li key={component.key} className="flex items-start gap-3 text-sm">
                  {isDone ? (
                    <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-primary" />
                  ) : (
                    <CircleDashed aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4">
                      <span className="font-medium text-foreground">{component.label}</span>
                      <span className="text-muted-foreground">
                        {component.weight > 0
                          ? `${Math.round(component.earned)} of ${component.weight} points`
                          : 'Not counted'}
                      </span>
                    </div>
                    <p className="text-muted-foreground">{componentSummary(component)}</p>
                  </div>
                </li>
              );
            })}
          </ul>
        </div>

        {!isDraft && !canBeReady && (
          <p
            role="status"
            className="rounded-md border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-foreground"
          >
            This packet was marked ready to submit when its score was higher. The records have changed since,
            and the score is now {readiness.score}%. Fix the missing data, or reopen the packet as a draft.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <MissingDataDrawer groups={missingGroups} missingCount={missingCount} />
          <PacketStatusActions
            packetId={packet.id}
            status={packet.status}
            canBeReady={canBeReady}
            canWrite={canWrite}
            printHref={packetPrintHref(projectId, templateKey)}
            exportHref={packetExportHref(projectId, templateKey)}
          />
        </div>
      </CardContent>
    </Card>
  );
}
