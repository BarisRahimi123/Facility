'use client';

import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TriStates, type TriState } from '@/lib/grants/statutorySchemas';

interface TriStateSelectProps {
  id: string;
  value: TriState;
  onChange: (value: TriState) => void;
  disabled?: boolean;
}

/** Yes, No, or Not recorded. "Not recorded" is stored as NULL, never as No. */
export function TriStateSelect({ id, value, onChange, disabled }: TriStateSelectProps) {
  return (
    <Select value={value} onValueChange={(next) => onChange(next as TriState)} disabled={disabled}>
      <SelectTrigger id={id} className="h-10 bg-input border-border text-foreground">
        <SelectValue />
      </SelectTrigger>
      <SelectContent className="bg-popover border-border">
        <SelectItem value={TriStates.UNKNOWN}>Not recorded</SelectItem>
        <SelectItem value={TriStates.YES}>Yes</SelectItem>
        <SelectItem value={TriStates.NO}>No</SelectItem>
      </SelectContent>
    </Select>
  );
}
