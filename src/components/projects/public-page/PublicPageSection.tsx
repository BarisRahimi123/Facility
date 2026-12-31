import type { ProjectWorkspaceContext } from '@/lib/grants/projectWorkspace';
import { SectionPlaceholder } from '../workspace/SectionPlaceholder';

interface PublicPageSectionProps {
  context: ProjectWorkspaceContext;
}

// PHASE 4 PLACEHOLDER.
// The Public Page and Feedback section is built in this folder
// (src/components/projects/public-page/) and rendered by
// src/app/(app)/projects/[id]/(workspace)/public-page/page.tsx.
// Replace the body of this component; keep its name and props so the page needs no change.
export function PublicPageSection({ context }: PublicPageSectionProps) {
  return (
    <SectionPlaceholder
      title="Public Page and Feedback"
      summary={`${context.project.name} has no public page. Nothing about this project is visible outside the district.`}
      planned={[
        'A factual public page with a share link, an unpublish switch, and an expiry date',
        'A review of each photo and document before it can appear publicly',
        'Community feedback and questions, with moderation',
        'Answers drafted for staff review, and a feedback report',
      ]}
    />
  );
}
