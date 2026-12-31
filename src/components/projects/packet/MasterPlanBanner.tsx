import Link from 'next/link';
import { CalendarClock } from 'lucide-react';
import { MasterPlanRequirements, type MasterPlanBannerResult } from '@/lib/grants/eligibility';
import { formatCalendarDate } from '@/lib/grants/labels';
import { needScopeHref } from './packetHrefs';

interface MasterPlanBannerProps {
  banner: MasterPlanBannerResult;
  /** Omit on the print view, where there is nothing to link to. */
  projectId?: string;
}

/** Which master-plan document goes with Form SAB 50-04, by the May 5, 2027 cut-over. */
export function MasterPlanBanner({ banner, projectId }: MasterPlanBannerProps) {
  const needsForm = banner.requirement === MasterPlanRequirements.SAB_50_MP;
  const targetDate = formatCalendarDate(banner.target_application_date);

  return (
    <section
      aria-label="School facility master plan requirement"
      className={
        needsForm
          ? 'flex gap-3 rounded-md border border-warning/50 bg-warning/10 px-4 py-3'
          : 'flex gap-3 rounded-md border border-border bg-muted px-4 py-3'
      }
    >
      <CalendarClock aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-foreground" />
      <div className="space-y-1 text-sm">
        <p className="font-semibold text-foreground">{banner.headline}</p>
        <p className="text-muted-foreground">{banner.detail}</p>
        <p className="text-muted-foreground">
          {targetDate
            ? `Based on this project's target application date, ${targetDate}.`
            : "Based on today's date, because this project has no target application date."}
          {banner.needs_target_date && projectId && (
            <>
              {' '}
              <Link
                href={needScopeHref(projectId)}
                className="font-medium text-primary underline underline-offset-4 hover:text-primary/80"
              >
                Set a target application date
              </Link>
            </>
          )}
        </p>
      </div>
    </section>
  );
}
