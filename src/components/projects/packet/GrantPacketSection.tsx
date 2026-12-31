import type { ProjectWorkspaceContext } from '@/lib/grants/projectWorkspace';
import { SectionPlaceholder } from '../workspace/SectionPlaceholder';

interface GrantPacketSectionProps {
  context: ProjectWorkspaceContext;
}

// PHASE 3 PLACEHOLDER.
// The Grant Packet section is built in this folder (src/components/projects/packet/)
// and rendered by src/app/(app)/projects/[id]/(workspace)/packet/page.tsx.
// Replace the body of this component; keep its name and props so the page needs no change.
export function GrantPacketSection({ context }: GrantPacketSectionProps) {
  return (
    <SectionPlaceholder
      title="Grant Packet"
      summary={`The readiness packet for ${context.project.name} is not available yet. Nothing has been generated or stored for this project.`}
      planned={[
        'Template choice: School Facility Program modernization readiness, or a generic facilities grant',
        'Facts pulled from the school, its buildings, and the district record, with links to fill in missing data',
        'Eligibility hints, local match estimate, and a checklist with owners',
        'Narrative sections with a review step, and a print view',
      ]}
    />
  );
}
