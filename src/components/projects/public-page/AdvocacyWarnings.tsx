import { AlertTriangle } from 'lucide-react';
import type { AdvocacyFinding } from '@/lib/grants/advocacyLint';

interface AdvocacyWarningsProps {
  findings: AdvocacyFinding[];
  /** Id for `aria-describedby` on the field or button the warning belongs to. */
  id?: string;
}

/**
 * Wording that can read as urging a vote. A warning only: it never blocks
 * saving or publishing. The region stays in the page so a new warning is announced.
 */
export function AdvocacyWarnings({ findings, id }: AdvocacyWarningsProps) {
  return (
    <div id={id} role="status" aria-live="polite">
      {findings.length > 0 && (
        <div className="space-y-2 rounded-md border border-border bg-muted px-4 py-3 text-sm text-foreground">
          <p className="flex items-center gap-2 font-semibold">
            <AlertTriangle className="h-4 w-4 flex-shrink-0" aria-hidden="true" />
            Check this wording before it goes public
          </p>
          <p>
            {findings.length === 1 ? 'This phrase' : 'These phrases'} can read as urging a vote. A district page may
            inform the public, but may not urge a vote for or against a ballot measure or candidate (Education Code
            7054). This is a warning only. You decide whether the wording is factual.
          </p>
          <ul className="list-disc space-y-1 pl-5">
            {findings.map((finding, index) => (
              <li key={`${finding.field}-${index}`}>
                <span className="font-medium">{finding.field_label}:</span> &ldquo;{finding.excerpt}&rdquo;
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
