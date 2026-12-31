'use client';

import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { FIT_RATING_LABELS } from '@/lib/grants/labels';
import { NOT_RECORDED, type FacilityGrantForm } from '@/lib/grants/statutorySchemas';
import { FitRatings } from '@/types/grants';
import { TriStateSelect } from './TriStateSelect';

interface FacilityGrantDataFieldsProps {
  value: FacilityGrantForm;
  onChange: (next: FacilityGrantForm) => void;
  disabled?: boolean;
}

const inputClass = 'h-10 bg-input border-border text-foreground placeholder:text-muted-foreground';

/**
 * School identification and EC 17070.54(d) master-plan inventory fields.
 * Blank means "not recorded": nothing here is defaulted or estimated.
 */
export function FacilityGrantDataFields({ value, onChange, disabled }: FacilityGrantDataFieldsProps) {
  function set<K extends keyof FacilityGrantForm>(key: K, next: FacilityGrantForm[K]) {
    onChange({ ...value, [key]: next });
  }

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="grant-cds-school-code">CDS school code</Label>
          <Input
            id="grant-cds-school-code"
            value={value.cds_school_code}
            onChange={(event) => set('cds_school_code', event.target.value)}
            placeholder="14-digit county-district-school code"
            className={inputClass}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-grade-span">Grade span</Label>
          <Input
            id="grant-grade-span"
            value={value.grade_span}
            onChange={(event) => set('grade_span', event.target.value)}
            placeholder="Example: K-5"
            className={inputClass}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-enrollment">Current enrollment</Label>
          <Input
            id="grant-enrollment"
            type="number"
            min="0"
            step="1"
            value={value.enrollment}
            onChange={(event) => set('enrollment', event.target.value)}
            className={inputClass}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-pupil-capacity">Pupil capacity</Label>
          <Input
            id="grant-pupil-capacity"
            type="number"
            min="0"
            step="1"
            value={value.pupil_capacity}
            onChange={(event) => set('pupil_capacity', event.target.value)}
            className={inputClass}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-enrollment-projection">Enrollment in 5 years (projected)</Label>
          <Input
            id="grant-enrollment-projection"
            type="number"
            min="0"
            step="1"
            value={value.enrollment_5yr_projection}
            onChange={(event) => set('enrollment_5yr_projection', event.target.value)}
            className={inputClass}
            disabled={disabled}
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="grant-has-cafeteria">Cafeteria or multipurpose room</Label>
          <TriStateSelect
            id="grant-has-cafeteria"
            value={value.has_cafeteria_mpr}
            onChange={(next) => set('has_cafeteria_mpr', next)}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-has-library">Library</Label>
          <TriStateSelect
            id="grant-has-library"
            value={value.has_library}
            onChange={(next) => set('has_library', next)}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-has-gymnasium">Gymnasium</Label>
          <TriStateSelect
            id="grant-has-gymnasium"
            value={value.has_gymnasium}
            onChange={(next) => set('has_gymnasium', next)}
            disabled={disabled}
          />
        </div>
      </div>

      <div className="flex items-start gap-3 rounded-lg border border-border bg-muted/40 p-3">
        <Checkbox
          id="grant-military-installation"
          checked={value.on_military_installation}
          onCheckedChange={(checked) => set('on_military_installation', checked === true)}
          disabled={disabled}
          className="mt-0.5"
        />
        <div className="space-y-1">
          <Label htmlFor="grant-military-installation">School is on a military installation</Label>
          <p className="text-sm text-muted-foreground">
            Changes the modernization age threshold to 10 years (EC 17073.15). It applies only when the
            site also has a federal facilities grant that requires a local match.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="grant-fit-rating">FIT overall rating</Label>
          <Select
            value={value.fit_rating}
            onValueChange={(next) => set('fit_rating', next as FacilityGrantForm['fit_rating'])}
            disabled={disabled}
          >
            <SelectTrigger id="grant-fit-rating" className="h-10 bg-input border-border text-foreground">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border">
              <SelectItem value={NOT_RECORDED}>Not recorded</SelectItem>
              {Object.values(FitRatings).map((rating) => (
                <SelectItem key={rating} value={rating}>
                  {FIT_RATING_LABELS[rating]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-fit-score">FIT score (0-100)</Label>
          <Input
            id="grant-fit-score"
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={value.fit_score}
            onChange={(event) => set('fit_score', event.target.value)}
            className={inputClass}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-fit-date">FIT inspection date</Label>
          <Input
            id="grant-fit-date"
            type="date"
            value={value.fit_inspection_date}
            onChange={(event) => set('fit_inspection_date', event.target.value)}
            className={inputClass}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-deferred-maintenance">Deferred maintenance certified on</Label>
          <Input
            id="grant-deferred-maintenance"
            type="date"
            value={value.deferred_maintenance_certified_on}
            onChange={(event) => set('deferred_maintenance_certified_on', event.target.value)}
            className={inputClass}
            disabled={disabled}
          />
        </div>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="grant-lcap-narrative">LCAP Priority 1 facilities narrative</Label>
        <Textarea
          id="grant-lcap-narrative"
          value={value.lcap_priority1_narrative}
          onChange={(event) => set('lcap_priority1_narrative', event.target.value)}
          placeholder="What the district's LCAP says about the condition of this school's facilities"
          className="min-h-[80px] bg-input border-border text-foreground placeholder:text-muted-foreground"
          disabled={disabled}
        />
      </div>
    </div>
  );
}
