import Link from 'next/link';
import { CheckCircle2, CircleDashed } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EXHIBIT_ROLE_LABELS, LINK_TYPE_LABELS } from '@/lib/grants/labels';
import type { PacketExhibitView } from '@/lib/grants/packetWorkspace';
import type { PacketExhibitCheck } from '@/lib/grants/templates';
import { ProjectLinkTypes, type ExhibitRole, type ProjectLinkType } from '@/types/grants';
import { needScopeHref } from './packetHrefs';

interface EvidenceChecklistCardProps {
  projectId: string;
  checks: PacketExhibitCheck[];
  /** Exhibits attached to the project, with the live record each one points at. */
  exhibits: PacketExhibitView[];
  /** Kinds of record that could not be read, so their exhibits cannot be confirmed. */
  unavailable: ProjectLinkType[];
  canWrite: boolean;
}

const LINK_CLASS = 'font-medium text-primary underline underline-offset-4 hover:text-primary/80';

function isPhoto(exhibit: PacketExhibitView): boolean {
  return (
    exhibit.link.link_type === ProjectLinkTypes.FACILITY_PHOTO ||
    exhibit.link.link_type === ProjectLinkTypes.BUILDING_PHOTO
  );
}

interface ExhibitLineProps {
  exhibit: PacketExhibitView;
  /** Shown for exhibits listed outside a checklist line. */
  roleLabel?: string;
}

function ExhibitLine({ exhibit, roleLabel }: ExhibitLineProps) {
  const { link, source, file, file_url: fileUrl } = exhibit;
  const title = link.title ?? source?.label ?? LINK_TYPE_LABELS[link.link_type];
  return (
    <li className="flex items-start gap-3 py-2">
      {isPhoto(exhibit) && fileUrl && (
        // Signed storage URL that expires in an hour, so next/image caching does not apply.
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={fileUrl}
          alt={link.alt_text ?? ''}
          loading="lazy"
          width={64}
          height={48}
          className="h-12 w-16 shrink-0 rounded border border-border object-cover"
        />
      )}
      <div className="min-w-0 text-sm">
        <p className="font-medium text-foreground">{title}</p>
        <p className="text-muted-foreground">
          {roleLabel ? `${roleLabel} · ` : ''}
          {LINK_TYPE_LABELS[link.link_type]}
          {source?.detail ? ` · ${source.detail}` : ''}
        </p>
        {link.notes && <p className="text-muted-foreground">{link.notes}</p>}
        {source === null ? (
          <p className="text-destructive">
            The record this exhibit points at is no longer available, so it does not count.
          </p>
        ) : fileUrl ? (
          <a href={fileUrl} target="_blank" rel="noopener noreferrer" className={LINK_CLASS}>
            Open file<span className="sr-only">: {title}</span>
          </a>
        ) : (
          file.unavailable_reason && <p className="text-muted-foreground">{file.unavailable_reason}</p>
        )}
      </div>
    </li>
  );
}

/** The exhibits the template asks for, each with the live records attached to it. */
export function EvidenceChecklistCard({ projectId, checks, exhibits, unavailable, canWrite }: EvidenceChecklistCardProps) {
  const checklistRoles = new Set<ExhibitRole>(checks.flatMap((check) => check.roles));
  const otherExhibits = exhibits.filter((exhibit) => !checklistRoles.has(exhibit.link.exhibit_role));

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-xl">Evidence checklist</CardTitle>
        <CardDescription>
          Exhibits are the school&apos;s own photos, documents, and records, attached to this project in{' '}
          <Link href={needScopeHref(projectId)} className={LINK_CLASS}>
            Need and Scope
          </Link>
          .{canWrite ? ' Upload new files on the school or building page first, then attach them there.' : ''}
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {unavailable.length > 0 && (
          <p role="note" className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-muted-foreground">
            These kinds of record could not be read, so exhibits of these kinds cannot be confirmed:{' '}
            {unavailable.map((type) => LINK_TYPE_LABELS[type]).join(', ')}.
          </p>
        )}

        <ul className="divide-y divide-border">
          {checks.map((check) => {
            const attached = exhibits.filter((exhibit) => check.roles.includes(exhibit.link.exhibit_role));
            return (
              <li key={check.key} className="flex items-start gap-3 py-4 first:pt-0 last:pb-0">
                {check.is_complete ? (
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
                ) : (
                  <CircleDashed aria-hidden="true" className="mt-0.5 h-5 w-5 shrink-0 text-muted-foreground" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-foreground">{check.label}</h3>
                    <Badge variant={check.is_required ? 'secondary' : 'outline'}>
                      {check.is_required ? 'Required' : 'Optional'}
                    </Badge>
                    <span className="text-sm text-muted-foreground">
                      {check.is_complete
                        ? `${check.attached_count} attached`
                        : check.is_required
                          ? 'Missing'
                          : 'None attached'}
                    </span>
                  </div>
                  <p className="text-sm text-muted-foreground">{check.description}</p>
                  {check.optional_reason && <p className="text-sm text-muted-foreground">{check.optional_reason}</p>}
                  {attached.length > 0 && (
                    <ul className="divide-y divide-border">
                      {attached.map((exhibit) => (
                        <ExhibitLine key={exhibit.link.id} exhibit={exhibit} />
                      ))}
                    </ul>
                  )}
                </div>
              </li>
            );
          })}
        </ul>

        {otherExhibits.length > 0 && (
          <section className="space-y-1">
            <h3 className="text-sm font-semibold text-foreground">Other attached exhibits</h3>
            <p className="text-sm text-muted-foreground">
              Included in the print view and the export. They do not count toward readiness.
            </p>
            <ul className="divide-y divide-border">
              {otherExhibits.map((exhibit) => (
                <ExhibitLine
                  key={exhibit.link.id}
                  exhibit={exhibit}
                  roleLabel={EXHIBIT_ROLE_LABELS[exhibit.link.exhibit_role]}
                />
              ))}
            </ul>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
