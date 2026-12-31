import type { ReactNode } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

interface SectionPlaceholderProps {
  title: string;
  /** What this section will let staff do, in plain words. */
  summary: string;
  /** Concrete things the section will hold once it is built. */
  planned: string[];
  children?: ReactNode;
}

/** Stand-in for a workspace section that a later phase builds. Shows no data of its own. */
export function SectionPlaceholder({ title, summary, planned, children }: SectionPlaceholderProps) {
  return (
    <Card className="border-dashed border-border bg-card">
      <CardHeader>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Not built yet</p>
        <CardTitle className="text-xl">{title}</CardTitle>
        <CardDescription>{summary}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div>
          <p className="text-sm font-medium text-foreground">Planned for this section</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {planned.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
        {children}
      </CardContent>
    </Card>
  );
}
