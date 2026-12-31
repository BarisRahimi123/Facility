import { Badge } from '@/components/ui/badge';
import { ModEligibilityStatuses, type BuildingModEligibilityResult, type ModEligibilityStatus } from '@/lib/grants/eligibility';

interface EligibilityBadgeProps {
  eligibility: BuildingModEligibilityResult;
}

const STATUS_LABELS: Record<ModEligibilityStatus, string> = {
  [ModEligibilityStatuses.ELIGIBLE]: 'Likely age-eligible',
  [ModEligibilityStatuses.NOT_YET_ELIGIBLE]: 'Not yet age-eligible',
  [ModEligibilityStatuses.MISSING_DATA]: 'Needs data',
};

const STATUS_VARIANTS: Record<ModEligibilityStatus, 'default' | 'secondary' | 'outline'> = {
  [ModEligibilityStatuses.ELIGIBLE]: 'default',
  [ModEligibilityStatuses.NOT_YET_ELIGIBLE]: 'secondary',
  [ModEligibilityStatuses.MISSING_DATA]: 'outline',
};

/** Modernization age hint for one building. A hint only: OPSC decides eligibility on Form SAB 50-03. */
export function EligibilityBadge({ eligibility }: EligibilityBadgeProps) {
  return (
    <span className="flex flex-wrap items-center gap-2">
      <Badge variant={STATUS_VARIANTS[eligibility.status]}>{STATUS_LABELS[eligibility.status]}</Badge>
      {eligibility.supplemental_75_year_hint && <Badge variant="outline">75 years or older</Badge>}
    </span>
  );
}
