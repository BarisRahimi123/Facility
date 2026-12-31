// Builds the public view of a project page from database rows.
//
// This file is the allow-list. `PublicProjectPage` is everything a signed-out
// visitor or the public API can receive, and `assemblePublicProjectPage` copies
// those fields one by one. A column that is not copied here cannot reach the
// public, whatever the rows contain. No row id, district id, token hash, IP
// hash, cost, staff name, or moderation detail is part of the shape.
//
// Pure: no I/O.

import { PROJECT_TYPE_LABELS } from './labels';
import {
  isPublicPageAcceptingInput,
  isPublicPageVisible,
  resolvePublicPagePhase,
  type PublicationWindow,
} from './publicationWindow';
import type { CapitalProjectType, ModerationStatus } from '@/types/grants';

export interface PublicPagePhoto {
  url: string;
  /** Read by screen readers in place of the photo. Never empty. */
  alt: string;
  caption: string | null;
}

export interface PublicPageQuestion {
  question: string;
  answer: string;
  answered_at: string | null;
}

export interface PublicProjectPage {
  /** False once the comment period has ended. The page stays readable. */
  accepts_input: boolean;
  district_name: string;
  school: {
    name: string;
    grade_span: string | null;
    /** School-wide total. Never broken down by group. */
    enrollment: number | null;
  };
  project: {
    name: string;
    type_label: string;
  };
  headline: string;
  summary: string | null;
  body: string | null;
  /** District-entered text. Never computed. */
  tax_impact_note: string | null;
  opens_at: string | null;
  closes_at: string | null;
  photos: PublicPagePhoto[];
  what_we_heard: { text: string; published_at: string } | null;
  questions: PublicPageQuestion[];
}

export interface PublicPageSourceRows {
  publication: PublicationWindow & {
    headline: string | null;
    summary: string | null;
    body: string | null;
    tax_impact_note: string | null;
    what_we_heard: string | null;
    what_we_heard_published_at: string | null;
  };
  project: { name: string; project_type: CapitalProjectType };
  facility: { name: string | null; grade_span: string | null; enrollment: number | string | null } | null;
  district: { name: string | null } | null;
  photos: {
    image_url: string | null;
    alt_text: string | null;
    title: string | null;
    public_safe_attested: boolean;
  }[];
  questions: {
    question_original: string;
    answer: string | null;
    answered_at: string | null;
    moderation_status: ModerationStatus;
  }[];
}

function text(value: string | null | undefined): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : null;
}

function wholeNumber(value: number | string | null | undefined): number | null {
  if (value === null || value === undefined || value === '') return null;
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : null;
}

/** Returns null when the page is a draft or its opening time has not arrived. */
export function assemblePublicProjectPage(
  rows: PublicPageSourceRows,
  now: Date = new Date()
): PublicProjectPage | null {
  const phase = resolvePublicPagePhase(rows.publication, now);
  if (!isPublicPageVisible(phase)) return null;

  const { publication, project, facility, district } = rows;
  const whatWeHeard = text(publication.what_we_heard);

  return {
    accepts_input: isPublicPageAcceptingInput(phase),
    district_name: text(district?.name) ?? '',
    school: {
      name: text(facility?.name) ?? '',
      grade_span: text(facility?.grade_span),
      enrollment: wholeNumber(facility?.enrollment),
    },
    project: {
      name: project.name,
      type_label: PROJECT_TYPE_LABELS[project.project_type] ?? '',
    },
    headline: text(publication.headline) ?? project.name,
    summary: text(publication.summary),
    body: text(publication.body),
    tax_impact_note: text(publication.tax_impact_note),
    opens_at: publication.opens_at,
    closes_at: publication.closes_at,
    photos: rows.photos.flatMap((photo) => {
      const url = text(photo.image_url);
      const alt = text(photo.alt_text);
      // FERPA attestation and a text description are both required.
      if (!photo.public_safe_attested || !url || !alt) return [];
      return [{ url, alt, caption: text(photo.title) }];
    }),
    what_we_heard:
      whatWeHeard && publication.what_we_heard_published_at
        ? { text: whatWeHeard, published_at: publication.what_we_heard_published_at }
        : null,
    questions: rows.questions.flatMap((question) => {
      const answer = text(question.answer);
      if (question.moderation_status !== 'visible' || !answer) return [];
      return [{ question: question.question_original, answer, answered_at: question.answered_at }];
    }),
  };
}
