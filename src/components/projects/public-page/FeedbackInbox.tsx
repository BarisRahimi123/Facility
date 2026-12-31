'use client';

import { useMemo, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { moderatePublicInput } from '@/app/actions/project-publications';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { themeLabel, UNTHEMED_KEY, type ThemeBucket } from '@/lib/grants/feedbackThemes';
import { formatPacificDateTime } from '@/lib/grants/pacificTime';
import {
  MODERATION_REASON_LABELS,
  ModerationActions,
  PublicInputKinds,
  SUPPORT_LEVEL_LABELS,
  SURVEY_CLARITY_LABELS,
  SURVEY_CONNECTION_LABELS,
  type SurveyClarityAnswer,
  type SurveyConnection,
} from '@/lib/grants/publicationSchemas';
import type { InboxFeedbackItem } from '@/lib/grants/publicationWorkspace';
import { ModerationStatuses, SupportLevels, type SupportLevel } from '@/types/grants';
import { ModerationDialog, type ModerationTarget } from './ModerationDialog';

interface FeedbackInboxProps {
  feedback: InboxFeedbackItem[];
  themes: ThemeBucket[];
  canWrite: boolean;
}

const ALL = 'all';
const HIDDEN = 'hidden';
const PAGE_SIZE = 25;

interface FilterOption {
  value: string;
  label: string;
}

const VIEW_FILTERS: FilterOption[] = [
  { value: ALL, label: 'All responses' },
  { value: SupportLevels.SUPPORT, label: 'Support' },
  { value: SupportLevels.NEUTRAL, label: 'Neutral or undecided' },
  { value: SupportLevels.OPPOSE, label: 'Oppose' },
  { value: HIDDEN, label: 'Hidden' },
];

function labelFor<T extends string>(labels: Record<T, string>, value: string | null): string | null {
  return value && value in labels ? labels[value as T] : null;
}

function hasComment(item: InboxFeedbackItem): boolean {
  return typeof item.comment === 'string' && item.comment.trim() !== '';
}

/** Survey responses and comments, with keyword theme buckets and viewpoint-neutral moderation. */
export function FeedbackInbox({ feedback, themes, canWrite }: FeedbackInboxProps) {
  const router = useRouter();
  const [isRefreshing, startRefresh] = useTransition();
  const [viewFilter, setViewFilter] = useState(ALL);
  const [themeFilter, setThemeFilter] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE_SIZE);
  const [moderating, setModerating] = useState<ModerationTarget | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  const filtered = useMemo(
    () =>
      feedback.filter((item) => {
        const isHidden = item.moderation_status === ModerationStatuses.HIDDEN;
        if (viewFilter === HIDDEN) {
          if (!isHidden) return false;
        } else if (viewFilter !== ALL && (isHidden || item.support_level !== viewFilter)) {
          return false;
        }
        if (themeFilter === null) return true;
        if (isHidden || !hasComment(item)) return false;
        return themeFilter === UNTHEMED_KEY ? item.themes.length === 0 : item.themes.includes(themeFilter);
      }),
    [feedback, viewFilter, themeFilter]
  );
  const visible = filtered.slice(0, shown);

  async function handleRestore(item: InboxFeedbackItem) {
    setRestoringId(item.id);
    const result = await moderatePublicInput(PublicInputKinds.FEEDBACK, item.id, {
      action: ModerationActions.RESTORE,
    });
    setRestoringId(null);
    if (!result.ok) {
      toast.error(result.error);
      return;
    }
    toast.success('The response is restored and counted again');
    startRefresh(() => router.refresh());
  }

  return (
    <div className="space-y-6">
      <Card className="bg-card border-border">
        <CardHeader>
          <CardTitle className="text-xl">Themes in the comments</CardTitle>
          <CardDescription>
            Comments are sorted by keywords on a fixed list. No outside service reads them. A comment can fall under
            more than one theme. Choose a theme to see its comments.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {themes.length === 0 ? (
            <p className="text-sm text-muted-foreground">No written comments to sort yet.</p>
          ) : (
            <ul className="flex flex-wrap gap-2">
              {themes.map((theme) => {
                const isActive = themeFilter === theme.key;
                return (
                  <li key={theme.key}>
                    <Button
                      type="button"
                      size="sm"
                      variant={isActive ? 'default' : 'outline'}
                      aria-pressed={isActive}
                      onClick={() => {
                        setThemeFilter(isActive ? null : theme.key);
                        setShown(PAGE_SIZE);
                      }}
                    >
                      {theme.label}
                      <span className="ml-2 tabular-nums">{theme.count}</span>
                      <span className="sr-only"> {theme.count === 1 ? 'comment' : 'comments'}</span>
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card className="bg-card border-border">
        <CardHeader>
          <CardTitle className="text-xl">Responses</CardTitle>
          <CardDescription>
            Each response is shown exactly as it was sent. It cannot be edited or deleted. A response can be hidden
            only for spam, personal information, or a safety concern, never for the view it gives.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex flex-wrap gap-2" role="group" aria-label="Filter responses">
            {VIEW_FILTERS.map((option) => {
              const isActive = viewFilter === option.value;
              return (
                <Button
                  key={option.value}
                  type="button"
                  size="sm"
                  variant={isActive ? 'default' : 'outline'}
                  aria-pressed={isActive}
                  onClick={() => {
                    setViewFilter(option.value);
                    setShown(PAGE_SIZE);
                  }}
                >
                  {option.label}
                </Button>
              );
            })}
          </div>

          <p className="text-sm text-muted-foreground" role="status">
            Showing {visible.length} of {filtered.length} {filtered.length === 1 ? 'response' : 'responses'}
            {themeFilter ? ` under "${themeLabel(themeFilter)}"` : ''}.
          </p>

          {filtered.length > 0 && (
            <ul className="divide-y divide-border rounded-md border border-border">
              {visible.map((item) => {
                const isHidden = item.moderation_status === ModerationStatuses.HIDDEN;
                const connection = labelFor<SurveyConnection>(SURVEY_CONNECTION_LABELS, item.connection);
                const clarity = labelFor<SurveyClarityAnswer>(SURVEY_CLARITY_LABELS, item.clarity);
                return (
                  <li key={item.id} className="space-y-2 px-3 py-3 text-sm">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant="secondary">
                        {labelFor<SupportLevel>(SUPPORT_LEVEL_LABELS, item.support_level) ?? 'No view given'}
                      </Badge>
                      {isHidden && (
                        <Badge variant="outline">
                          Hidden
                          {item.moderation_reason ? `: ${MODERATION_REASON_LABELS[item.moderation_reason]}` : ''}
                        </Badge>
                      )}
                      <span className="text-muted-foreground">{formatPacificDateTime(item.created_at)}</span>
                    </div>

                    {(connection || clarity) && (
                      <p className="text-muted-foreground">
                        {[
                          connection ? `Connection: ${connection}` : null,
                          clarity ? `Information clear: ${clarity}` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    )}

                    {item.is_withheld ? (
                      <p className="text-muted-foreground">
                        The text of this hidden response is available to district admins and site managers.
                      </p>
                    ) : hasComment(item) ? (
                      <p className="whitespace-pre-line break-words text-foreground">{item.comment}</p>
                    ) : (
                      <p className="text-muted-foreground">No written comment.</p>
                    )}

                    {isHidden && item.moderation_note && (
                      <p className="text-muted-foreground">Note for the record: {item.moderation_note}</p>
                    )}

                    {!isHidden && item.themes.length > 0 && (
                      <p className="text-muted-foreground">
                        Themes: {item.themes.map(themeLabel).join(', ')}
                      </p>
                    )}

                    {canWrite && (
                      <div>
                        {isHidden ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={restoringId !== null || isRefreshing}
                            onClick={() => handleRestore(item)}
                          >
                            {restoringId === item.id ? 'Restoring...' : 'Restore'}
                          </Button>
                        ) : (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            disabled={restoringId !== null || isRefreshing}
                            onClick={() =>
                              setModerating({ kind: PublicInputKinds.FEEDBACK, id: item.id, text: item.comment })
                            }
                          >
                            Hide
                          </Button>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}

          {filtered.length > visible.length && (
            <Button type="button" variant="outline" onClick={() => setShown((count) => count + PAGE_SIZE)}>
              Show {Math.min(PAGE_SIZE, filtered.length - visible.length)} more
            </Button>
          )}
        </CardContent>
      </Card>

      {moderating && <ModerationDialog target={moderating} onClose={() => setModerating(null)} />}
    </div>
  );
}
