'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { ListChecks } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet';
import { DataGapLink } from '../gaps/DataGapLink';
import { DataGapKinds } from '../gaps/dataGapKinds';
import { MissingDataGroupKinds, type MissingDataGroup } from './missingData';

interface MissingDataDrawerProps {
  groups: MissingDataGroup[];
  missingCount: number;
}

const LINK_CLASS =
  'text-sm font-medium text-primary underline underline-offset-4 hover:text-primary/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-sm';

/**
 * Everything the packet still needs, grouped by where it is fixed. School and
 * building values open the real editor for that record; nothing is typed here.
 */
export function MissingDataDrawer({ groups, missingCount }: MissingDataDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  // Set when a link to a part of this page is used, so focus lands there instead of back on the trigger.
  const anchorTarget = useRef<string | null>(null);

  if (missingCount === 0 && !isOpen) {
    return <p className="text-sm text-muted-foreground">Nothing is missing from this packet.</p>;
  }

  function handleAnchor(targetId: string) {
    anchorTarget.current = targetId;
    setIsOpen(false);
  }

  function handleCloseAutoFocus(event: Event) {
    const targetId = anchorTarget.current;
    anchorTarget.current = null;
    const target = targetId ? document.getElementById(targetId) : null;
    if (!target) return;
    event.preventDefault();
    target.scrollIntoView({ block: 'start' });
    target.focus({ preventScroll: true });
  }

  return (
    <Sheet open={isOpen} onOpenChange={setIsOpen}>
      <SheetTrigger asChild>
        <Button type="button" variant="outline">
          <ListChecks aria-hidden="true" className="mr-2 h-4 w-4" />
          Missing data ({missingCount})
        </Button>
      </SheetTrigger>
      <SheetContent
        side="right"
        onCloseAutoFocus={handleCloseAutoFocus}
        className="w-full overflow-y-auto p-6 sm:max-w-lg"
      >
        <SheetHeader>
          <SheetTitle>Missing data</SheetTitle>
          <SheetDescription>
            {missingCount === 0
              ? 'Nothing is missing from this packet.'
              : `${missingCount} ${missingCount === 1 ? 'item keeps' : 'items keep'} this packet below 100%. Each one is fixed on the record it belongs to, so every project and packet uses the same value.`}
          </SheetDescription>
        </SheetHeader>

        <div className="space-y-6">
          {groups.map((group) => {
            const isEditorGroup =
              group.kind === MissingDataGroupKinds.FACILITY || group.kind === MissingDataGroupKinds.BUILDING;
            const editorKind =
              group.kind === MissingDataGroupKinds.FACILITY ? DataGapKinds.FACILITY : DataGapKinds.BUILDING;
            const href = group.href;
            return (
              <section key={group.key} aria-label={group.title} className="space-y-2">
                <h3 className="text-sm font-semibold text-foreground">{group.title}</h3>
                <p className="text-sm text-muted-foreground">{group.note}</p>
                <ul className="divide-y divide-border rounded-md border border-border">
                  {group.items.map((item) => (
                    <li key={item.key} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-3 py-2">
                      <div className="min-w-0">
                        <p className="text-sm text-foreground">{item.label}</p>
                        {item.detail && <p className="text-sm text-muted-foreground">{item.detail}</p>}
                      </div>
                      {isEditorGroup && group.row && group.record_name && (
                        <DataGapLink
                          kind={editorKind}
                          row={group.row}
                          label="Add"
                          recordName={`${group.record_name}: ${item.label}`}
                          focusGrantData={item.focus_grant_data}
                        />
                      )}
                    </li>
                  ))}
                </ul>
                {href && group.href_label && (
                  <p>
                    {href.startsWith('#') ? (
                      <button type="button" onClick={() => handleAnchor(href.slice(1))} className={LINK_CLASS}>
                        {group.href_label}
                      </button>
                    ) : (
                      <Link href={href} className={LINK_CLASS}>
                        {group.href_label}
                      </Link>
                    )}
                  </p>
                )}
              </section>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
