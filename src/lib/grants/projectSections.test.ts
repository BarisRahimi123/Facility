import { describe, expect, it } from 'vitest';
import {
  PROJECT_SECTIONS,
  ProjectSectionKeys,
  activeProjectSection,
  projectSectionHref,
} from '@/components/projects/sections';
import { formatCalendarDate, formatDollars } from './labels';

const ID = '11111111-1111-4111-8111-111111111111';

describe('project workspace sections', () => {
  it('has the three sections in order, each with its own path', () => {
    expect(PROJECT_SECTIONS.map((section) => section.key)).toEqual([
      ProjectSectionKeys.NEED_SCOPE,
      ProjectSectionKeys.PACKET,
      ProjectSectionKeys.PUBLIC_PAGE,
    ]);
    expect(projectSectionHref(ID, ProjectSectionKeys.NEED_SCOPE)).toBe(`/projects/${ID}`);
    expect(projectSectionHref(ID, ProjectSectionKeys.PACKET)).toBe(`/projects/${ID}/packet`);
    expect(projectSectionHref(ID, ProjectSectionKeys.PUBLIC_PAGE)).toBe(`/projects/${ID}/public-page`);
  });

  it('finds the active section from the path, including deeper routes', () => {
    expect(activeProjectSection(ID, `/projects/${ID}`)).toBe(ProjectSectionKeys.NEED_SCOPE);
    expect(activeProjectSection(ID, `/projects/${ID}/packet`)).toBe(ProjectSectionKeys.PACKET);
    expect(activeProjectSection(ID, `/projects/${ID}/packet/print`)).toBe(ProjectSectionKeys.PACKET);
    expect(activeProjectSection(ID, `/projects/${ID}/public-page`)).toBe(ProjectSectionKeys.PUBLIC_PAGE);
    expect(activeProjectSection(ID, `/projects/${ID}/packet-archive`)).toBe(ProjectSectionKeys.NEED_SCOPE);
  });
});

describe('display formatting', () => {
  it('formats a date-only value as that calendar day', () => {
    expect(formatCalendarDate('2026-01-01')).toBe('Jan 1, 2026');
    expect(formatCalendarDate('2026-12-31')).toBe('Dec 31, 2026');
  });

  it('formats a timestamp as the California calendar day', () => {
    expect(formatCalendarDate('2026-07-01T02:00:00.000Z')).toBe('Jun 30, 2026');
    expect(formatCalendarDate('2026-07-01T12:00:00.000Z')).toBe('Jul 1, 2026');
  });

  it('returns null for missing or unreadable dates', () => {
    expect(formatCalendarDate(null)).toBeNull();
    expect(formatCalendarDate('')).toBeNull();
    expect(formatCalendarDate('not a date')).toBeNull();
  });

  it('formats dollars from numbers and numeric strings, and keeps missing as missing', () => {
    expect(formatDollars(1250000)).toBe('$1,250,000');
    expect(formatDollars('4200.00')).toBe('$4,200');
    expect(formatDollars(0)).toBe('$0');
    expect(formatDollars(null)).toBeNull();
    expect(formatDollars('')).toBeNull();
  });
});
