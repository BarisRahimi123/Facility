// The three sections of the staff workspace at /projects/[id].
//
// Each section is its own route under src/app/(app)/projects/[id]/(workspace)/
// and its own component folder under src/components/projects/, so the sections
// can be built independently:
//
//   need-scope   /projects/[id]              src/components/projects/need-scope/
//   packet       /projects/[id]/packet       src/components/projects/packet/
//   public-page  /projects/[id]/public-page  src/components/projects/public-page/
//
// The shared header and this registry are the only workspace files every
// section depends on.

export const ProjectSectionKeys = {
  NEED_SCOPE: 'need-scope',
  PACKET: 'packet',
  PUBLIC_PAGE: 'public-page',
} as const;
export type ProjectSectionKey = typeof ProjectSectionKeys[keyof typeof ProjectSectionKeys];

export interface ProjectSection {
  key: ProjectSectionKey;
  label: string;
  /** Path segment below /projects/[id]. Empty for the default section. */
  segment: string;
  description: string;
}

export const PROJECT_SECTIONS: ProjectSection[] = [
  {
    key: ProjectSectionKeys.NEED_SCOPE,
    label: 'Need and Scope',
    segment: '',
    description: 'What the project is, which buildings it covers, and the evidence behind it.',
  },
  {
    key: ProjectSectionKeys.PACKET,
    label: 'Grant Packet',
    segment: 'packet',
    description: 'Readiness packet for the California School Facility Program or another funder.',
  },
  {
    key: ProjectSectionKeys.PUBLIC_PAGE,
    label: 'Public Page and Feedback',
    segment: 'public-page',
    description: 'Factual public page, community feedback, and questions answered by district staff.',
  },
];

export function projectHref(projectId: string): string {
  return `/projects/${projectId}`;
}

export function projectSectionHref(projectId: string, key: ProjectSectionKey): string {
  const section = PROJECT_SECTIONS.find((candidate) => candidate.key === key);
  return section?.segment ? `${projectHref(projectId)}/${section.segment}` : projectHref(projectId);
}

/** Which section a pathname belongs to. Deeper paths such as /packet/print stay in their section. */
export function activeProjectSection(projectId: string, pathname: string): ProjectSectionKey {
  const base = projectHref(projectId);
  const match = PROJECT_SECTIONS.find(
    (section) =>
      section.segment !== '' &&
      (pathname === `${base}/${section.segment}` || pathname.startsWith(`${base}/${section.segment}/`))
  );
  return match?.key ?? ProjectSectionKeys.NEED_SCOPE;
}
