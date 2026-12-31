import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { percentOf, type FeedbackSummary } from '@/lib/grants/feedbackSummary';
import { MODERATION_REASON_LABELS } from '@/lib/grants/publicationSchemas';
import { ModerationReasons } from '@/types/grants';

interface FeedbackSummaryCardProps {
  summary: FeedbackSummary;
}

interface SplitRow {
  label: string;
  count: number;
}

/** Support split and response counts. Hidden submissions are counted apart and left out of the split. */
export function FeedbackSummaryCard({ summary }: FeedbackSummaryCardProps) {
  const rows: SplitRow[] = [
    { label: 'Support', count: summary.support.support },
    { label: 'Neutral or undecided', count: summary.support.neutral },
    { label: 'Oppose', count: summary.support.oppose },
    { label: 'Did not answer', count: summary.support.no_answer },
  ];
  const hiddenParts = Object.values(ModerationReasons)
    .filter((reason) => summary.hidden_by_reason[reason] > 0)
    .map((reason) => `${summary.hidden_by_reason[reason]} ${MODERATION_REASON_LABELS[reason].toLowerCase()}`);

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-xl">Support split</CardTitle>
        <CardDescription>
          {summary.responses_received === 0
            ? 'No survey responses have been received.'
            : `${summary.responses_counted} of ${summary.responses_received} ${
                summary.responses_received === 1 ? 'response' : 'responses'
              } counted. Each response counts once, whatever view it gives.`}
        </CardDescription>
      </CardHeader>
      {summary.responses_received > 0 && (
        <CardContent className="space-y-4">
          <table className="w-full text-sm">
            <caption className="sr-only">
              Answers to &ldquo;What is your view of this project?&rdquo; among responses that are not hidden
            </caption>
            <thead>
              <tr className="text-left text-muted-foreground">
                <th scope="col" className="py-1 pr-4 font-medium">
                  Answer
                </th>
                <th scope="col" className="py-1 pr-4 text-right font-medium">
                  Responses
                </th>
                <th scope="col" className="py-1 pr-4 text-right font-medium">
                  Share
                </th>
                <th scope="col" className="w-1/2 py-1 font-medium">
                  <span className="sr-only">Chart</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const percent = percentOf(row.count, summary.responses_counted);
                return (
                  <tr key={row.label} className="border-t border-border">
                    <th scope="row" className="py-2 pr-4 text-left font-medium text-foreground">
                      {row.label}
                    </th>
                    <td className="py-2 pr-4 text-right tabular-nums text-foreground">{row.count}</td>
                    <td className="py-2 pr-4 text-right tabular-nums text-foreground">{percent}%</td>
                    <td className="py-2" aria-hidden="true">
                      <div className="h-3 w-full rounded-sm bg-muted">
                        <div className="h-3 rounded-sm bg-primary" style={{ width: `${percent}%` }} />
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {summary.responses_hidden > 0 && (
            <p className="text-sm text-muted-foreground">
              {summary.responses_hidden} {summary.responses_hidden === 1 ? 'response is' : 'responses are'} hidden and
              not counted above ({hiddenParts.join(', ')}). Hidden responses are kept and are included in the public
              records export.
            </p>
          )}
        </CardContent>
      )}
    </Card>
  );
}
