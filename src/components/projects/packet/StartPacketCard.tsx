import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import type { GrantTemplateKey } from '@/types/grants';
import { StartPacketButton } from './StartPacketButton';

interface StartPacketCardProps {
  projectId: string;
  templateKey: GrantTemplateKey;
  name: string;
  description: string;
  submissionNote: string;
  fieldCount: number;
  exhibitLabels: string[];
  /** Null when community engagement is not counted for this project's funding path. */
  engagementDefinition: string | null;
  canWrite: boolean;
}

/** Shown until staff start a packet for this template. Lists what the template will check. */
export function StartPacketCard({
  projectId,
  templateKey,
  name,
  description,
  submissionNote,
  fieldCount,
  exhibitLabels,
  engagementDefinition,
  canWrite,
}: StartPacketCardProps) {
  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-xl">{name}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div>
          <h3 className="font-medium text-foreground">What this packet checks</h3>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-muted-foreground">
            <li>
              {fieldCount} source {fieldCount === 1 ? 'field' : 'fields'} read from the district, school, building,
              and project records, plus a need narrative and a budget you write here.
            </li>
            <li>Required exhibits: {exhibitLabels.join(', ')}.</li>
            <li>A local match with a named source, or the financial hardship flag.</li>
            {engagementDefinition && <li>Community engagement. {engagementDefinition}</li>}
          </ul>
        </div>
        <p className="text-muted-foreground">{submissionNote}</p>
        {canWrite ? (
          <StartPacketButton projectId={projectId} templateKey={templateKey} />
        ) : (
          <p className="text-muted-foreground">
            This packet has not been started. A district admin or site manager can start it.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
