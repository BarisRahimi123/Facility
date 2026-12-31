'use client';

import { useState, type ReactNode } from 'react';
import { usePathname, useSearchParams } from 'next/navigation';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { PACKET_TEMPLATE_PARAM } from './packetHrefs';

export interface PacketTemplateTab {
  key: string;
  label: string;
  /** Short state shown beside the label, for example "72% · Draft". */
  status: string;
}

interface PacketTemplateTabsProps {
  tabs: PacketTemplateTab[];
  defaultTab: string;
  /** Server-rendered content for each tab, keyed by tab key. */
  panels: Record<string, ReactNode>;
}

/** Switches between packet templates and keeps the choice in the URL, so links and reloads keep it. */
export function PacketTemplateTabs({ tabs, defaultTab, panels }: PacketTemplateTabsProps) {
  const pathname = usePathname() ?? '';
  const requested = useSearchParams()?.get(PACKET_TEMPLATE_PARAM) ?? null;
  const [active, setActive] = useState(
    requested && tabs.some((tab) => tab.key === requested) ? requested : defaultTab
  );

  function handleChange(key: string) {
    setActive(key);
    window.history.replaceState(null, '', `${pathname}?${PACKET_TEMPLATE_PARAM}=${key}`);
  }

  return (
    <Tabs value={active} onValueChange={handleChange} className="space-y-6">
      <TabsList aria-label="Packet template" className="h-auto flex-wrap justify-start">
        {tabs.map((tab) => (
          <TabsTrigger key={tab.key} value={tab.key} className="gap-2">
            <span>{tab.label}</span>
            <span className="text-xs font-normal text-muted-foreground">{tab.status}</span>
          </TabsTrigger>
        ))}
      </TabsList>
      {tabs.map((tab) => (
        <TabsContent key={tab.key} value={tab.key} className="mt-0 space-y-6">
          {panels[tab.key]}
        </TabsContent>
      ))}
    </Tabs>
  );
}
