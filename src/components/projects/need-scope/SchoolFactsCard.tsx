import type { ReactNode } from 'react';
import Link from 'next/link';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { FIT_RATING_LABELS, formatCalendarDate } from '@/lib/grants/labels';
import type { SnapshotFacilityFacts, SnapshotRow } from '@/lib/grants/snapshot';
import { DataGapLink } from '../gaps/DataGapLink';
import { DataGapKinds } from '../gaps/dataGapKinds';

interface SchoolFactsCardProps {
  facility: SnapshotFacilityFacts;
  /** Live `facilities` row for the editor. Null when the viewer cannot edit. */
  facilityRow: SnapshotRow | null;
}

interface SchoolFact {
  label: string;
  value: ReactNode | null;
  /** Link text used when the value is missing. */
  gapLabel: string;
}

const numberFormat = new Intl.NumberFormat('en-US');

function count(value: number | null): string | null {
  return value === null ? null : numberFormat.format(value);
}

function yesNo(value: boolean | null): string | null {
  return value === null ? null : value ? 'Yes' : 'No';
}

/** Live facts about the project's school. Missing values link to the school editor. */
export function SchoolFactsCard({ facility, facilityRow }: SchoolFactsCardProps) {
  const facts: SchoolFact[] = [
    { label: 'CDS school code', value: facility.cds_school_code, gapLabel: 'Add CDS school code' },
    { label: 'Grade span', value: facility.grade_span, gapLabel: 'Add grade span' },
    { label: 'Current enrollment', value: count(facility.enrollment), gapLabel: 'Add enrollment' },
    { label: 'Pupil capacity', value: count(facility.pupil_capacity), gapLabel: 'Add pupil capacity' },
    {
      label: 'Enrollment projection, 5 years',
      value: count(facility.enrollment_5yr_projection),
      gapLabel: 'Add projection',
    },
    { label: 'Cafeteria or multipurpose room', value: yesNo(facility.has_cafeteria_mpr), gapLabel: 'Record yes or no' },
    { label: 'Library', value: yesNo(facility.has_library), gapLabel: 'Record yes or no' },
    { label: 'Gymnasium', value: yesNo(facility.has_gymnasium), gapLabel: 'Record yes or no' },
    {
      label: 'Facility Inspection Tool rating',
      value: facility.fit_rating ? FIT_RATING_LABELS[facility.fit_rating] : null,
      gapLabel: 'Add FIT rating',
    },
    {
      label: 'FIT inspection date',
      value: formatCalendarDate(facility.fit_inspection_date),
      gapLabel: 'Add inspection date',
    },
  ];

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-xl">School facts</CardTitle>
        <CardDescription>
          Read from the record for{' '}
          <Link
            href={`/facility/${facility.id}`}
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {facility.name}
          </Link>
          . Changes are saved on the school, so every project and packet for it uses the same values.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2 lg:grid-cols-3">
          {facts.map((fact) => (
            <div key={fact.label}>
              <dt className="text-sm text-muted-foreground">{fact.label}</dt>
              <dd className="mt-0.5 text-sm font-medium text-foreground">
                {fact.value ?? (
                  <span className="flex flex-wrap items-center gap-x-2 font-normal">
                    <span className="text-muted-foreground">Not recorded</span>
                    <DataGapLink
                      kind={DataGapKinds.FACILITY}
                      row={facilityRow}
                      label={fact.gapLabel}
                      recordName={facility.name}
                      focusGrantData
                    />
                  </span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        {facility.on_military_installation && (
          <p className="mt-4 text-sm text-muted-foreground">
            This school is recorded as being on a military installation.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
