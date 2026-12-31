'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { cn } from '@/lib/utils';
import { PROJECT_SECTIONS, activeProjectSection, projectSectionHref } from '../sections';

interface ProjectSectionNavProps {
  projectId: string;
}

export function ProjectSectionNav({ projectId }: ProjectSectionNavProps) {
  const pathname = usePathname() ?? '';
  const activeKey = activeProjectSection(projectId, pathname);

  return (
    <nav aria-label="Project sections" className="border-b border-border">
      <ul className="-mb-px flex flex-wrap gap-x-6">
        {PROJECT_SECTIONS.map((section) => {
          const isActive = section.key === activeKey;
          return (
            <li key={section.key}>
              <Link
                href={projectSectionHref(projectId, section.key)}
                aria-current={isActive ? 'page' : undefined}
                className={cn(
                  'inline-block border-b-2 px-1 py-3 text-sm font-medium transition-colors',
                  isActive
                    ? 'border-primary text-primary'
                    : 'border-transparent text-muted-foreground hover:border-border hover:text-foreground'
                )}
              >
                {section.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
