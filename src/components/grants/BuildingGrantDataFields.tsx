'use client';

import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { CONSTRUCTION_TYPE_LABELS, DSA_CLOSEOUT_LABELS } from '@/lib/grants/labels';
import {
  CLASSROOM_LOADING_KEYS,
  CLASSROOM_LOADING_LABELS,
  NOT_RECORDED,
  type BuildingGrantForm,
} from '@/lib/grants/statutorySchemas';
import { ConstructionTypes, DsaCloseoutStatuses } from '@/types/grants';
import { TriStateSelect } from './TriStateSelect';

interface BuildingGrantDataFieldsProps {
  value: BuildingGrantForm;
  onChange: (next: BuildingGrantForm) => void;
  disabled?: boolean;
}

const inputClass = 'h-10 bg-input border-border text-foreground placeholder:text-muted-foreground';

/**
 * EC 17073.15 age inputs, DSA closeout, and classroom loading for one building.
 * Blank means "not recorded": nothing here is defaulted or estimated.
 */
export function BuildingGrantDataFields({ value, onChange, disabled }: BuildingGrantDataFieldsProps) {
  function set<K extends keyof BuildingGrantForm>(key: K, next: BuildingGrantForm[K]) {
    onChange({ ...value, [key]: next });
  }

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="grant-construction-type">Construction type</Label>
          <Select
            value={value.construction_type}
            onValueChange={(next) => set('construction_type', next as BuildingGrantForm['construction_type'])}
            disabled={disabled}
          >
            <SelectTrigger id="grant-construction-type" className="h-10 bg-input border-border text-foreground">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border">
              <SelectItem value={NOT_RECORDED}>Not recorded</SelectItem>
              {Object.values(ConstructionTypes).map((type) => (
                <SelectItem key={type} value={type}>
                  {CONSTRUCTION_TYPE_LABELS[type]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-is-instructional">Used for instruction</Label>
          <TriStateSelect
            id="grant-is-instructional"
            value={value.is_instructional}
            onChange={(next) => set('is_instructional', next)}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-last-modernization">Last modernization date</Label>
          <Input
            id="grant-last-modernization"
            type="date"
            value={value.last_modernization_date}
            onChange={(event) => set('last_modernization_date', event.target.value)}
            className={inputClass}
            disabled={disabled}
          />
          <p className="text-xs text-muted-foreground">
            Date of the previous SFP modernization apportionment. Leave blank if there was none.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-last-modernization-app">OPSC application number for that modernization</Label>
          <Input
            id="grant-last-modernization-app"
            value={value.last_modernization_opsc_app}
            onChange={(event) => set('last_modernization_opsc_app', event.target.value)}
            placeholder="Example: 57/12345-00-001"
            className={inputClass}
            disabled={disabled}
          />
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-dsa-closeout">DSA closeout status</Label>
          <Select
            value={value.dsa_closeout_status}
            onValueChange={(next) => set('dsa_closeout_status', next as BuildingGrantForm['dsa_closeout_status'])}
            disabled={disabled}
          >
            <SelectTrigger id="grant-dsa-closeout" className="h-10 bg-input border-border text-foreground">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-popover border-border">
              <SelectItem value={NOT_RECORDED}>Not recorded</SelectItem>
              {Object.values(DsaCloseoutStatuses).map((status) => (
                <SelectItem key={status} value={status}>
                  {DSA_CLOSEOUT_LABELS[status]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="grant-dsa-certification">DSA certification date</Label>
          <Input
            id="grant-dsa-certification"
            type="date"
            value={value.dsa_certification_date}
            onChange={(event) => set('dsa_certification_date', event.target.value)}
            className={inputClass}
            disabled={disabled}
          />
        </div>
      </div>

      <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3">
        <div className="space-y-1.5 sm:max-w-[240px]">
          <Label htmlFor="grant-loaded-classrooms">Loaded classrooms (total)</Label>
          <Input
            id="grant-loaded-classrooms"
            type="number"
            min="0"
            step="1"
            value={value.loaded_classroom_count}
            onChange={(event) => set('loaded_classroom_count', event.target.value)}
            className={inputClass}
            disabled={disabled}
          />
        </div>
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium text-foreground">Classrooms by loading category</legend>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
            {CLASSROOM_LOADING_KEYS.map((key) => (
              <div key={key} className="space-y-1">
                <Label htmlFor={`grant-loading-${key}`} className="text-xs text-muted-foreground">
                  {CLASSROOM_LOADING_LABELS[key]}
                </Label>
                <Input
                  id={`grant-loading-${key}`}
                  type="number"
                  min="0"
                  step="1"
                  value={value.classroom_loading[key]}
                  onChange={(event) =>
                    set('classroom_loading', { ...value.classroom_loading, [key]: event.target.value })
                  }
                  className={inputClass}
                  disabled={disabled}
                />
              </div>
            ))}
          </div>
        </fieldset>
      </div>
    </div>
  );
}
