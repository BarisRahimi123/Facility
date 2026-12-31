import type { ReactNode } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MODERNIZATION_DISCLAIMER } from '@/lib/grants/eligibility';
import { CONSTRUCTION_TYPE_LABELS, formatCalendarDate, formatDollars } from '@/lib/grants/labels';
import { formatCount, formatPercent, formatYesNo } from '@/lib/grants/packetLabels';
import type { GrantFactsSnapshot, SnapshotBuildingFacts, SnapshotRow } from '@/lib/grants/snapshot';
import type { GrantTemplateKey } from '@/types/grants';
import { DataGapLink } from '../gaps/DataGapLink';
import { DataGapKinds } from '../gaps/dataGapKinds';
import { EligibilityBadge } from './EligibilityBadge';
import { districtFundingHref, needScopeHref } from './packetHrefs';

interface InventoryCardProps {
  projectId: string;
  templateKey: GrantTemplateKey;
  /** Live facts, read on this request. */
  facts: GrantFactsSnapshot;
  /** Live `facilities` row for the editor. Null when the viewer cannot edit. */
  facilityRow: SnapshotRow | null;
  /** Live `buildings` rows for the editor. Empty when the viewer cannot edit. */
  buildingRows: SnapshotRow[];
  showsSfpHints: boolean;
  canManageDistrict: boolean;
}

interface InventoryFact {
  label: string;
  value: ReactNode | null;
  /** Shown when the value is missing. */
  gap?: ReactNode;
}

const LINK_CLASS = 'font-medium text-primary underline underline-offset-4 hover:text-primary/80';

function FactList({ facts }: { facts: InventoryFact[] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
      {facts.map((fact) => (
        <div key={fact.label}>
          <dt className="text-sm text-muted-foreground">{fact.label}</dt>
          <dd className="mt-0.5 text-sm font-medium text-foreground">
            {fact.value ?? (
              <span className="flex flex-wrap items-center gap-x-2 font-normal">
                <span className="text-muted-foreground">Not recorded</span>
                {fact.gap}
              </span>
            )}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function yearBuiltText(building: SnapshotBuildingFacts): string | null {
  if (building.year_built !== null) return String(building.year_built);
  return formatCalendarDate(building.construction_date);
}

/**
 * The packet's facts, read from the live district, school, and building
 * records. Nothing is typed here: a missing value links to the real editor.
 */
export function InventoryCard({
  projectId,
  templateKey,
  facts,
  facilityRow,
  buildingRows,
  showsSfpHints,
  canManageDistrict,
}: InventoryCardProps) {
  const { district, facility, buildings, project } = facts;
  const rowById = new Map(buildingRows.map((row) => [String(row.id), row]));
  const orderedBuildings = [...buildings].sort((a, b) => Number(b.in_scope) - Number(a.in_scope));

  const districtGap = (
    <Link href={districtFundingHref(projectId, templateKey)} className={`text-sm ${LINK_CLASS}`}>
      {canManageDistrict ? 'Add in the district funding profile' : 'See the district funding profile'}
    </Link>
  );
  const districtFacts: InventoryFact[] = [
    { label: 'District', value: district.name },
    { label: 'County', value: district.county },
    { label: 'CDS district code', value: district.cds_district_code },
    { label: 'Gross bonding capacity', value: formatDollars(district.gross_bonding_capacity), gap: districtGap },
    { label: 'District total enrollment', value: formatCount(district.total_enrollment), gap: districtGap },
    {
      label: 'LCFF unduplicated pupil percentage',
      value: formatPercent(district.lcff_upp_pct),
      gap: districtGap,
    },
  ];

  const schoolGap = (label: string) => (
    <DataGapLink
      kind={DataGapKinds.FACILITY}
      row={facilityRow}
      label={label}
      recordName={facility.name}
      focusGrantData
    />
  );
  const schoolFacts: InventoryFact[] = [
    { label: 'School', value: facility.name },
    { label: 'Address', value: facility.address },
    { label: 'Grade span', value: facility.grade_span, gap: schoolGap('Add grade span') },
    { label: 'Current enrollment', value: formatCount(facility.enrollment), gap: schoolGap('Add enrollment') },
    ...(showsSfpHints
      ? [
          { label: 'CDS school code', value: facility.cds_school_code, gap: schoolGap('Add CDS school code') },
          { label: 'Pupil capacity', value: formatCount(facility.pupil_capacity), gap: schoolGap('Add pupil capacity') },
          {
            label: 'Enrollment projection, 5 years',
            value: formatCount(facility.enrollment_5yr_projection),
            gap: schoolGap('Add projection'),
          },
          {
            label: 'Cafeteria or multipurpose room',
            value: formatYesNo(facility.has_cafeteria_mpr),
            gap: schoolGap('Record yes or no'),
          },
          { label: 'Library', value: formatYesNo(facility.has_library), gap: schoolGap('Record yes or no') },
          { label: 'Gymnasium', value: formatYesNo(facility.has_gymnasium), gap: schoolGap('Record yes or no') },
        ]
      : []),
  ];

  const projectFacts: InventoryFact[] = [
    { label: 'Estimated total cost', value: formatDollars(project.estimated_total_cost) },
    { label: 'Target application date', value: formatCalendarDate(project.target_application_date) },
    { label: 'Scope summary', value: project.scope_summary },
  ];

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-xl">Inventory</CardTitle>
        <CardDescription>
          Filled in from the live district, school, and building records. To change a value, change the record it
          comes from; a missing value links to that record&apos;s editor.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-8">
        {showsSfpHints && (
          <section aria-labelledby={`inventory-district-${templateKey}`} className="space-y-3">
            <h3 id={`inventory-district-${templateKey}`} className="text-sm font-semibold text-foreground">
              District
            </h3>
            <FactList facts={districtFacts} />
          </section>
        )}

        <section aria-labelledby={`inventory-school-${templateKey}`} className="space-y-3">
          <h3 id={`inventory-school-${templateKey}`} className="text-sm font-semibold text-foreground">
            School
          </h3>
          <FactList facts={schoolFacts} />
        </section>

        <section aria-labelledby={`inventory-project-${templateKey}`} className="space-y-3">
          <h3 id={`inventory-project-${templateKey}`} className="text-sm font-semibold text-foreground">
            Project
          </h3>
          <FactList facts={projectFacts} />
          <p className="text-sm text-muted-foreground">
            Project details and the buildings in scope are set in{' '}
            <Link href={needScopeHref(projectId)} className={LINK_CLASS}>
              Need and Scope
            </Link>
            .
          </p>
        </section>

        <section aria-labelledby={`inventory-buildings-${templateKey}`} className="space-y-3">
          <h3 id={`inventory-buildings-${templateKey}`} className="text-sm font-semibold text-foreground">
            Buildings
          </h3>
          {orderedBuildings.length === 0 ? (
            <p className="text-sm text-muted-foreground">This school has no buildings on record yet.</p>
          ) : (
            <div className="overflow-x-auto rounded-md border border-border">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Building</TableHead>
                    <TableHead>Construction type</TableHead>
                    <TableHead>Year built</TableHead>
                    <TableHead className="text-right">Square feet</TableHead>
                    {showsSfpHints && <TableHead>Modernization age hint</TableHead>}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orderedBuildings.map((building) => {
                    const row = rowById.get(building.id) ?? null;
                    const constructionType = building.construction_type
                      ? CONSTRUCTION_TYPE_LABELS[building.construction_type]
                      : null;
                    const yearBuilt = yearBuiltText(building);
                    const squareFeet = formatCount(building.square_footage);
                    const gap = (label: string, focusGrantData = false) => (
                      <span className="flex flex-wrap items-center gap-x-2">
                        <span className="text-muted-foreground">Not recorded</span>
                        <DataGapLink
                          kind={DataGapKinds.BUILDING}
                          row={row}
                          label={label}
                          recordName={building.name}
                          focusGrantData={focusGrantData}
                        />
                      </span>
                    );
                    return (
                      <TableRow key={building.id}>
                        <TableCell className="align-top">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-medium text-foreground">{building.name}</span>
                            <Badge variant={building.in_scope ? 'default' : 'outline'}>
                              {building.in_scope ? 'In scope' : 'Not in scope'}
                            </Badge>
                          </div>
                          {building.last_modernization_date && (
                            <p className="mt-1 text-sm text-muted-foreground">
                              Last modernized {formatCalendarDate(building.last_modernization_date)}
                            </p>
                          )}
                        </TableCell>
                        <TableCell className="align-top">
                          {constructionType ?? gap('Add construction type', true)}
                        </TableCell>
                        <TableCell className="align-top">{yearBuilt ?? gap('Add year built')}</TableCell>
                        <TableCell className="text-right align-top">
                          {squareFeet ?? gap('Add square footage')}
                        </TableCell>
                        {showsSfpHints && (
                          <TableCell className="align-top">
                            <EligibilityBadge eligibility={building.eligibility} />
                            <p className="mt-1 max-w-xs text-sm text-muted-foreground">{building.eligibility.summary}</p>
                            {building.eligibility.notes.map((note) => (
                              <p key={note} className="mt-1 max-w-xs text-sm text-muted-foreground">
                                {note}
                              </p>
                            ))}
                          </TableCell>
                        )}
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
          {showsSfpHints && orderedBuildings.length > 0 && (
            <p className="text-sm text-muted-foreground">{MODERNIZATION_DISCLAIMER}</p>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
