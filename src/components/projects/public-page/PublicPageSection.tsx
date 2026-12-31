import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import type { ProjectWorkspaceContext } from '@/lib/grants/projectWorkspace';
import { loadPublicationWorkspace } from '@/lib/grants/publicationWorkspace';
import { FeedbackInbox } from './FeedbackInbox';
import { FeedbackSummaryCard } from './FeedbackSummaryCard';
import { PhotoApprovalCard } from './PhotoApprovalCard';
import { PublicationManager } from './PublicationManager';
import { QuestionsInbox } from './QuestionsInbox';
import { ReportBackCard } from './ReportBackCard';

interface PublicPageSectionProps {
  context: ProjectWorkspaceContext;
}

const SectionTabs = {
  PAGE: 'page',
  FEEDBACK: 'feedback',
  QUESTIONS: 'questions',
  REPORT: 'report',
} as const;

function NotPublishedYet({ what }: { what: string }) {
  return (
    <p className="rounded-md border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
      {what} will appear here after the public page is published. Start on the Page tab.
    </p>
  );
}

/**
 * Public Page and Feedback section of the project workspace: the publish flow,
 * the feedback inbox, public questions, and the report back to the public.
 */
export async function PublicPageSection({ context }: PublicPageSectionProps) {
  const workspace = await loadPublicationWorkspace(context);
  const { publication, summary } = workspace;
  const canWrite = context.can_write;
  const projectId = context.project.id;

  return (
    <section aria-labelledby="public-page-heading" className="space-y-6">
      <div className="space-y-1">
        <h2 id="public-page-heading" className="text-2xl font-semibold text-foreground">
          Public Page and Feedback
        </h2>
        <p className="text-sm text-muted-foreground">
          A factual page about this project that anyone with the link can read, and the comments and questions the
          public sends back. Nothing is public until you publish it.
        </p>
      </div>

      <Tabs defaultValue={SectionTabs.PAGE} className="space-y-4">
        {/* `text-foreground` keeps the unselected tab labels above 4.5:1 on the muted tab strip. */}
        <TabsList className="h-auto flex-wrap justify-start text-foreground">
          <TabsTrigger value={SectionTabs.PAGE}>Page</TabsTrigger>
          <TabsTrigger value={SectionTabs.FEEDBACK}>Feedback ({summary.responses_received})</TabsTrigger>
          <TabsTrigger value={SectionTabs.QUESTIONS}>
            Questions ({summary.questions_received}
            {summary.questions_waiting > 0 ? `, ${summary.questions_waiting} waiting` : ''})
          </TabsTrigger>
          <TabsTrigger value={SectionTabs.REPORT}>Report back</TabsTrigger>
        </TabsList>

        {/* Kept mounted while hidden, so a link that was just created is not lost by switching tabs. */}
        <TabsContent value={SectionTabs.PAGE} forceMount className="space-y-6 data-[state=inactive]:hidden">
          <PublicationManager
            projectId={projectId}
            projectName={context.project.name}
            publication={publication}
            phase={workspace.phase}
            canWrite={canWrite}
          />
          <PhotoApprovalCard projectId={projectId} photos={workspace.photos} canWrite={canWrite} />
        </TabsContent>

        <TabsContent value={SectionTabs.FEEDBACK} className="space-y-6">
          {publication ? (
            <>
              <FeedbackSummaryCard summary={summary} />
              <FeedbackInbox feedback={workspace.feedback} themes={summary.themes} canWrite={canWrite} />
            </>
          ) : (
            <NotPublishedYet what="Survey responses and comments" />
          )}
        </TabsContent>

        <TabsContent value={SectionTabs.QUESTIONS} className="space-y-6">
          {publication ? (
            <QuestionsInbox questions={workspace.questions} canWrite={canWrite} />
          ) : (
            <NotPublishedYet what="Questions from the public" />
          )}
        </TabsContent>

        <TabsContent value={SectionTabs.REPORT} className="space-y-6">
          {publication ? (
            <ReportBackCard projectId={projectId} publication={publication} canWrite={canWrite} />
          ) : (
            <NotPublishedYet what="The What We Heard summary and the downloads" />
          )}
        </TabsContent>
      </Tabs>
    </section>
  );
}
