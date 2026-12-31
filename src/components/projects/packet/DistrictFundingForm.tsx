'use client';

import { useState, useTransition, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { updateDistrictFundingProfile } from '@/app/actions/capital-projects';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { PROP2_DISCLAIMER, computeProp2MatchShare, pacificDate } from '@/lib/grants/eligibility';
import { PROJECT_TYPE_LABELS, formatCalendarDate, formatDollars } from '@/lib/grants/labels';
import { PROP2_INPUT_LABELS, formatCount, formatPercent, formatShare } from '@/lib/grants/packetLabels';
import type { DistrictFundingProfileView, UpdateDistrictFundingProfileInput } from '@/lib/grants/schemas';
import { CapitalProjectTypes, type CapitalProjectType } from '@/types/grants';

interface DistrictFundingFormProps {
  profile: DistrictFundingProfileView;
  /** District admin or platform admin. Everyone else sees the values read-only. */
  canManage: boolean;
  /** Type of the project this page was opened from, to mark its share in the preview. */
  projectType: CapitalProjectType;
}

interface FundingState {
  assessed_value: string;
  assessed_value_verified_on: string;
  assessed_value_source: string;
  gross_bonding_capacity: string;
  total_enrollment: string;
  lcff_upp_pct: string;
  uses_pla_default: boolean;
}

// Noon in California on the chosen day, so the stored timestamp reads back as the same calendar date.
const VERIFIED_AT_TIME = 'T20:00:00.000Z';

function numberText(value: number | string | null): string {
  return value === null || value === '' ? '' : String(value);
}

function initialState(profile: DistrictFundingProfileView): FundingState {
  return {
    assessed_value: numberText(profile.assessed_value),
    assessed_value_verified_on: profile.assessed_value_verified_at
      ? pacificDate(new Date(profile.assessed_value_verified_at))
      : '',
    assessed_value_source: profile.assessed_value_source ?? '',
    gross_bonding_capacity: numberText(profile.gross_bonding_capacity),
    total_enrollment: numberText(profile.total_enrollment),
    lcff_upp_pct: numberText(profile.lcff_upp_pct),
    uses_pla_default: profile.uses_pla_default,
  };
}

/** Reads a typed number. Null for blank, NaN for text that is not a number. */
function parseNumber(value: string): number | null {
  const cleaned = value.replace(/[$,%\s]/g, '');
  if (cleaned === '') return null;
  return /^\d+(\.\d+)?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

function usable(value: number | null): number | null {
  return value !== null && Number.isFinite(value) ? value : null;
}

/** Proposition 2 sliding-scale inputs kept on the district record (Education Code 17070.59). */
export function DistrictFundingForm({ profile, canManage, projectType }: DistrictFundingFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [state, setState] = useState<FundingState>(() => initialState(profile));

  function update(patch: Partial<FundingState>) {
    setState((current) => ({ ...current, ...patch }));
    setError(null);
  }

  const assessedValue = usable(parseNumber(state.assessed_value));
  const preview = computeProp2MatchShare({
    gross_bonding_capacity: usable(parseNumber(state.gross_bonding_capacity)),
    total_enrollment: usable(parseNumber(state.total_enrollment)),
    lcff_upp_pct: usable(parseNumber(state.lcff_upp_pct)),
    uses_pla: state.uses_pla_default,
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const numbers = {
      assessed_value: parseNumber(state.assessed_value),
      gross_bonding_capacity: parseNumber(state.gross_bonding_capacity),
      total_enrollment: parseNumber(state.total_enrollment),
      lcff_upp_pct: parseNumber(state.lcff_upp_pct),
    };
    if (Object.values(numbers).some((value) => value !== null && !Number.isFinite(value))) {
      setError('Enter numbers only, for example 1250000000 or 1,250,000,000.');
      return;
    }
    if (numbers.total_enrollment !== null && !Number.isInteger(numbers.total_enrollment)) {
      setError('Enter district enrollment as a whole number.');
      return;
    }
    if (numbers.lcff_upp_pct !== null && numbers.lcff_upp_pct > 100) {
      setError('Enter the unduplicated pupil percentage as a number from 0 to 100.');
      return;
    }

    const input: UpdateDistrictFundingProfileInput = {
      ...numbers,
      assessed_value_verified_at: state.assessed_value_verified_on
        ? `${state.assessed_value_verified_on}${VERIFIED_AT_TIME}`
        : null,
      assessed_value_source: state.assessed_value_source.trim() === '' ? null : state.assessed_value_source.trim(),
      uses_pla_default: state.uses_pla_default,
    };

    setError(null);
    startTransition(async () => {
      const result = await updateDistrictFundingProfile(profile.id, input);
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setState(initialState(result.data));
      toast.success('District funding profile saved');
      router.refresh();
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
      <Card className="bg-card border-border">
        <CardHeader>
          <CardTitle className="text-xl">District funding profile</CardTitle>
          <CardDescription>
            {profile.name}
            {profile.cds_district_code ? ` · CDS ${profile.cds_district_code}` : ''}. These values feed the
            Proposition 2 local match preview for every project in the district.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {canManage ? (
            <form onSubmit={handleSubmit} className="space-y-6" noValidate>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="district-assessed-value">Total assessed value, in dollars</Label>
                  <Input
                    id="district-assessed-value"
                    value={state.assessed_value}
                    onChange={(event) => update({ assessed_value: event.target.value })}
                    inputMode="decimal"
                    className="bg-input"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="district-assessed-verified">Assessed value verified on</Label>
                  <Input
                    id="district-assessed-verified"
                    type="date"
                    value={state.assessed_value_verified_on}
                    onChange={(event) => update({ assessed_value_verified_on: event.target.value })}
                    className="bg-input"
                  />
                </div>
                <div className="space-y-2 sm:col-span-2">
                  <Label htmlFor="district-assessed-source">Source of the assessed value</Label>
                  <Input
                    id="district-assessed-source"
                    value={state.assessed_value_source}
                    onChange={(event) => update({ assessed_value_source: event.target.value })}
                    maxLength={500}
                    aria-describedby="district-assessed-source-help"
                    className="bg-input"
                  />
                  <p id="district-assessed-source-help" className="text-sm text-muted-foreground">
                    For example, the county auditor-controller&apos;s certified roll and its year.
                  </p>
                </div>
              </div>

              <div className="space-y-2">
                <Label htmlFor="district-bonding-capacity">Gross bonding capacity, in dollars</Label>
                <Input
                  id="district-bonding-capacity"
                  value={state.gross_bonding_capacity}
                  onChange={(event) => update({ gross_bonding_capacity: event.target.value })}
                  inputMode="decimal"
                  aria-describedby="district-bonding-capacity-help"
                  className="bg-input"
                />
                <p id="district-bonding-capacity-help" className="text-sm text-muted-foreground">
                  Gross bonding capacity is 1.25% of assessed value for an elementary or high school district and
                  2.5% for a unified district (Education Code 15102 and 15106). Enter the district&apos;s own
                  figure; it is not calculated here.
                  {assessedValue !== null && assessedValue > 0 && (
                    <>
                      {' '}
                      For the assessed value above, 1.25% is {formatDollars(assessedValue * 0.0125)} and 2.5% is{' '}
                      {formatDollars(assessedValue * 0.025)}.
                    </>
                  )}
                </p>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <Label htmlFor="district-enrollment">District total enrollment</Label>
                  <Input
                    id="district-enrollment"
                    value={state.total_enrollment}
                    onChange={(event) => update({ total_enrollment: event.target.value })}
                    inputMode="numeric"
                    className="bg-input"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="district-upp">LCFF unduplicated pupil percentage</Label>
                  <Input
                    id="district-upp"
                    value={state.lcff_upp_pct}
                    onChange={(event) => update({ lcff_upp_pct: event.target.value })}
                    inputMode="decimal"
                    aria-describedby="district-upp-help"
                    className="bg-input"
                  />
                  <p id="district-upp-help" className="text-sm text-muted-foreground">
                    A number from 0 to 100, as certified for the Local Control Funding Formula.
                  </p>
                </div>
              </div>

              <div className="flex items-start gap-3">
                <Checkbox
                  id="district-pla"
                  checked={state.uses_pla_default}
                  onCheckedChange={(checked) => update({ uses_pla_default: checked === true })}
                  className="mt-0.5"
                />
                <div className="space-y-1">
                  <Label htmlFor="district-pla">Projects use a project labor agreement by default</Label>
                  <p className="text-sm text-muted-foreground">
                    Applies to projects that do not record their own answer in Need and Scope.
                  </p>
                </div>
              </div>

              {error && (
                <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  {error}
                </p>
              )}

              <Button type="submit" disabled={isPending}>
                {isPending ? 'Saving…' : 'Save district funding profile'}
              </Button>
            </form>
          ) : (
            <div className="space-y-4">
              <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
                Only a district admin can change these values.
              </p>
              <dl className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
                <ReadOnlyFact label="Total assessed value" value={formatDollars(profile.assessed_value)} />
                <ReadOnlyFact
                  label="Assessed value verified on"
                  value={formatCalendarDate(profile.assessed_value_verified_at)}
                />
                <ReadOnlyFact label="Source of the assessed value" value={profile.assessed_value_source} />
                <ReadOnlyFact label="Gross bonding capacity" value={formatDollars(profile.gross_bonding_capacity)} />
                <ReadOnlyFact label="District total enrollment" value={formatCount(profile.total_enrollment)} />
                <ReadOnlyFact
                  label="LCFF unduplicated pupil percentage"
                  value={formatPercent(profile.lcff_upp_pct === null ? null : Number(profile.lcff_upp_pct))}
                />
                <ReadOnlyFact
                  label="Project labor agreement by default"
                  value={profile.uses_pla_default ? 'Yes' : 'No'}
                />
              </dl>
            </div>
          )}
        </CardContent>
      </Card>

      <Card className="bg-card border-border self-start">
        <CardHeader>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <CardTitle className="text-xl">Match preview</CardTitle>
            {preview.small_school_district_program && <Badge variant="secondary">Small School District Program</Badge>}
          </div>
          <CardDescription>
            {canManage ? 'Updates as you type. Nothing is saved until you save the profile.' : 'From the saved values.'}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm" aria-live="polite">
          {preview.status === 'computed' && preview.modernization && preview.new_construction ? (
            <dl className="space-y-3">
              <div>
                <dt className="text-muted-foreground">Sliding-scale points</dt>
                <dd className="text-lg font-semibold text-foreground">{preview.total_points}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">
                  {PROJECT_TYPE_LABELS[CapitalProjectTypes.MODERNIZATION]}
                  {projectType === CapitalProjectTypes.MODERNIZATION && ' (this project)'}
                </dt>
                <dd className="font-medium text-foreground">{formatShare(preview.modernization)}</dd>
              </div>
              <div>
                <dt className="text-muted-foreground">
                  {PROJECT_TYPE_LABELS[CapitalProjectTypes.NEW_CONSTRUCTION]}
                  {projectType === CapitalProjectTypes.NEW_CONSTRUCTION && ' (this project)'}
                </dt>
                <dd className="font-medium text-foreground">{formatShare(preview.new_construction)}</dd>
              </div>
            </dl>
          ) : (
            <p className="text-muted-foreground">
              Still needed: {preview.missing_fields.map((field) => PROP2_INPUT_LABELS[field]).join(', ')}.
            </p>
          )}
          <p className="text-muted-foreground">{PROP2_DISCLAIMER}</p>
        </CardContent>
      </Card>
    </div>
  );
}

function ReadOnlyFact({ label, value }: { label: string; value: string | null }) {
  return (
    <div>
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium text-foreground">
        {value ?? <span className="font-normal text-muted-foreground">Not recorded</span>}
      </dd>
    </div>
  );
}
