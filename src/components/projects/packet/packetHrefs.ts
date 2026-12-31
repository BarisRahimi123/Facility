// Paths inside the Grant Packet section. Plain data, safe for server and client code.

import type { GrantTemplateKey } from '@/types/grants';

export const PACKET_TEMPLATE_PARAM = 'template';

function withTemplate(path: string, templateKey?: GrantTemplateKey | null): string {
  return templateKey ? `${path}?${PACKET_TEMPLATE_PARAM}=${templateKey}` : path;
}

export function packetHref(projectId: string, templateKey?: GrantTemplateKey | null): string {
  return withTemplate(`/projects/${projectId}/packet`, templateKey);
}

export function districtFundingHref(projectId: string, templateKey?: GrantTemplateKey | null): string {
  return withTemplate(`/projects/${projectId}/packet/district-funding`, templateKey);
}

export function packetPrintHref(projectId: string, templateKey: GrantTemplateKey): string {
  return withTemplate(`/projects/${projectId}/packet/print`, templateKey);
}

export function packetExportHref(projectId: string, templateKey: GrantTemplateKey): string {
  return withTemplate(`/projects/${projectId}/packet/export`, templateKey);
}

export function needScopeHref(projectId: string): string {
  return `/projects/${projectId}`;
}

export function publicPageHref(projectId: string): string {
  return `/projects/${projectId}/public-page`;
}

/** Id of the narrative and budget form for one template, used as a link target. */
export function narrativeAnchorId(templateKey: GrantTemplateKey): string {
  return `packet-narrative-${templateKey}`;
}
