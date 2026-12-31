import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import {
  SMALL_SCHOOL_DISTRICT_ENROLLMENT_MAX,
  type MatchShare,
  type Prop2MatchResult,
} from '@/lib/grants/eligibility';
import { PROJECT_TYPE_LABELS, formatDollars } from '@/lib/grants/labels';
import { PROP2_INPUT_LABELS, formatCount, formatPercent, formatShare } from '@/lib/grants/packetLabels';
import type { GrantFactsSnapshot } from '@/lib/grants/snapshot';
import { CapitalProjectTypes, type GrantTemplateKey } from '@/types/grants';
import { districtFundingHref } from './packetHrefs';

interface Prop2MatchCardProps {
  projectId: string;
  templateKey: GrantTemplateKey;
  facts: GrantFactsSnapshot;
  canManageDistrict: boolean;
}

interface PointRow {
  label: string;
  basis: string;
  points: number | null;
}

const LINK_CLASS = 'font-medium text-primary underline underline-offset-4 hover:text-primary/80';

function pointRows(facts: GrantFactsSnapshot): PointRow[] {
  const { district, project, prop2_match: match } = facts;
  const perPupil = formatDollars(match.bonding_capacity_per_pupil);
  return [
    {
      label: 'Gross bonding capacity per pupil',
      basis: perPupil ? `${perPupil} per pupil` : 'Needs gross bonding capacity and district enrollment',
      points: match.points.bonding_capacity,
    },
    {
      label: 'Unduplicated pupil percentage',
      basis: formatPercent(district.lcff_upp_pct) ?? 'Needs the LCFF unduplicated pupil percentage',
      points: match.points.unduplicated_pupils,
    },
    {
      label: 'District enrollment of 200 or fewer',
      basis:
        district.total_enrollment !== null
          ? `${formatCount(district.total_enrollment)} pupils`
          : 'Needs district enrollment',
      points: match.points.small_enrollment,
    },
    {
      label: 'Project labor agreement',
      basis: `${project.uses_pla ? 'Yes' : 'No'}, from ${
        project.uses_pla_source === 'project' ? 'this project' : 'the district default'
      }`,
      points: match.points.project_labor_agreement,
    },
  ];
}

function ShareLine({ label, share, isProjectType }: { label: string; share: MatchShare; isProjectType: boolean }) {
  return (
    <div className={isProjectType ? 'rounded-md border border-primary/40 bg-primary/5 px-4 py-3' : 'rounded-md border border-border px-4 py-3'}>
      <dt className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {label}
        {isProjectType && <Badge variant="secondary">This project</Badge>}
      </dt>
      <dd className="mt-1 text-lg font-semibold text-foreground">{formatShare(share)}</dd>
    </div>
  );
}

/** Proposition 2 sliding-scale estimate: points and percentages only, never grant dollars. */
export function Prop2MatchCard({ projectId, templateKey, facts, canManageDistrict }: Prop2MatchCardProps) {
  const { project, prop2_match: match } = facts;
  const isComputed = match.status === 'computed' && match.modernization !== null && match.new_construction !== null;
  const fundingHref = districtFundingHref(projectId, templateKey);
  const matchPctOfCost =
    project.local_match_amount !== null && project.estimated_total_cost !== null && project.estimated_total_cost > 0
      ? (project.local_match_amount / project.estimated_total_cost) * 100
      : null;

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1.5">
            <CardTitle className="text-xl">Proposition 2 local match preview</CardTitle>
            <CardDescription>
              Sliding-scale points from the district funding profile (Education Code 17070.59), and the state and
              local shares they point to.
            </CardDescription>
          </div>
          {match.small_school_district_program && (
            <Badge variant="secondary" title={`District enrollment of ${formatCount(SMALL_SCHOOL_DISTRICT_ENROLLMENT_MAX)} or fewer`}>
              Small School District Program
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-6 text-sm">
        {match.small_school_district_program && (
          <p className="text-muted-foreground">
            District enrollment is {formatCount(SMALL_SCHOOL_DISTRICT_ENROLLMENT_MAX)} or fewer, so the district may
            be able to use the Small School District Program. That application (Form SAB 50-12) is not part of this
            packet; ask OPSC.
          </p>
        )}

        <div className="overflow-x-auto rounded-md border border-border">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-border text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-2 font-medium">Factor</th>
                <th scope="col" className="px-4 py-2 font-medium">District or project value</th>
                <th scope="col" className="px-4 py-2 text-right font-medium">Points</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {pointRows(facts).map((row) => (
                <tr key={row.label}>
                  <th scope="row" className="px-4 py-2 font-medium text-foreground">{row.label}</th>
                  <td className="px-4 py-2 text-muted-foreground">{row.basis}</td>
                  <td className="px-4 py-2 text-right font-medium text-foreground">{row.points ?? 'Not yet'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t border-border">
              <tr>
                <th scope="row" colSpan={2} className="px-4 py-2 font-semibold text-foreground">Total points</th>
                <td className="px-4 py-2 text-right font-semibold text-foreground">{match.total_points ?? 'Not yet'}</td>
              </tr>
            </tfoot>
          </table>
        </div>

        {isComputed ? (
          <MatchShares match={match} projectType={project.project_type} />
        ) : (
          <p className="text-muted-foreground">
            The shares cannot be estimated yet. Missing from the district funding profile:{' '}
            {match.missing_fields.map((field) => PROP2_INPUT_LABELS[field]).join(', ')}.
          </p>
        )}

        {matchPctOfCost !== null && (
          <p className="text-muted-foreground">
            The recorded local match is {formatPercent(matchPctOfCost)} of the estimated total cost. OPSC works out
            the grant from its own allowances, not from the district&apos;s estimate, so treat the comparison as a
            rough check.
          </p>
        )}
        {project.financial_hardship && (
          <p className="text-muted-foreground">
            This project is flagged as a financial hardship application. OPSC reviews hardship status separately,
            and it can change the local share.
          </p>
        )}

        <p className="text-muted-foreground">
          {match.disclaimer}{' '}
          <Link href={fundingHref} className={LINK_CLASS}>
            {canManageDistrict ? 'Edit the district funding profile' : 'View the district funding profile'}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}

function MatchShares({ match, projectType }: { match: Prop2MatchResult; projectType: string }) {
  if (!match.modernization || !match.new_construction) return null;
  const isOther = projectType === CapitalProjectTypes.OTHER;
  return (
    <div className="space-y-3">
      <dl className="grid gap-3 sm:grid-cols-2">
        <ShareLine
          label={PROJECT_TYPE_LABELS[CapitalProjectTypes.MODERNIZATION]}
          share={match.modernization}
          isProjectType={projectType === CapitalProjectTypes.MODERNIZATION}
        />
        <ShareLine
          label={PROJECT_TYPE_LABELS[CapitalProjectTypes.NEW_CONSTRUCTION]}
          share={match.new_construction}
          isProjectType={projectType === CapitalProjectTypes.NEW_CONSTRUCTION}
        />
      </dl>
      {isOther && (
        <p className="text-muted-foreground">
          The sliding scale covers modernization and new construction. This project&apos;s type is Other, so
          neither share is marked as its own.
        </p>
      )}
    </div>
  );
}
