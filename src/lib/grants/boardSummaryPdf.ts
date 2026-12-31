// Board summary PDF for a project's public feedback.
//
// A plain, text-only report for a board packet: what was asked, how many
// people answered, the support split, the keyword themes, the district's
// "What We Heard" summary, the published questions and answers, and the
// comments that are not hidden. Hidden submissions appear only as a count by
// reason; their text is in the public records export.
//
// Built with pdf-lib and its standard Helvetica fonts, so no font file or
// outside service is needed. Server only.

import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import { ModerationReasons, type SupportLevel } from '@/types/grants';
import { percentOf, type FeedbackSummary } from './feedbackSummary';
import { formatPacificDateTime } from './pacificTime';
import { MODERATION_REASON_LABELS, SUPPORT_LEVEL_LABELS } from './publicationSchemas';
import { consultPromise, informationalFooter, STAFF_BROWN_ACT_NOTE } from './publicPageText';

export interface BoardSummaryInput {
  district_name: string;
  school_name: string;
  project_name: string;
  headline: string | null;
  page_status_label: string;
  opens_at: string | null;
  closes_at: string | null;
  published_at: string | null;
  generated_at: string;
  summary: FeedbackSummary;
  what_we_heard: { text: string; published_at: string | null } | null;
  visible_comments: { created_at: string; support_level: SupportLevel | null; comment: string }[];
  answered_questions: { question: string; answer: string; answered_at: string | null }[];
}

/** Most comments printed in full. The rest are counted and left to the records export. */
export const BOARD_SUMMARY_COMMENT_LIMIT = 100;

const PAGE_WIDTH = 612;
const PAGE_HEIGHT = 792;
const MARGIN = 54;
const CONTENT_WIDTH = PAGE_WIDTH - MARGIN * 2;
const INK = rgb(0.1, 0.1, 0.12);
const MUTED = rgb(0.33, 0.35, 0.4);
const RULE = rgb(0.8, 0.82, 0.85);

const WIN_ANSI_REPLACEMENTS: Record<string, string> = {
  '\u2018': "'",
  '\u2019': "'",
  '\u201C': '"',
  '\u201D': '"',
  '\u2013': '-',
  '\u2014': '-',
  '\u2026': '...',
  '\u00A0': ' ',
  '\t': '    ',
};

/**
 * The standard PDF fonts cover Latin-1 only. Common typographic characters are
 * mapped to plain ones and anything else outside Latin-1 becomes "?". The
 * public records export carries the exact text.
 */
export function toPdfText(value: string): string {
  let output = '';
  for (const character of value) {
    const replacement = WIN_ANSI_REPLACEMENTS[character];
    if (replacement !== undefined) output += replacement;
    else if (character === '\n') output += '\n';
    else {
      const code = character.codePointAt(0) ?? 0;
      output += (code >= 0x20 && code <= 0x7e) || (code >= 0xa1 && code <= 0xff) ? character : '?';
    }
  }
  return output;
}

/** Splits text into lines that fit `maxWidth`. Keeps blank lines; breaks words longer than a line. */
export function wrapPdfText(text: string, font: PDFFont, size: number, maxWidth: number): string[] {
  const lines: string[] = [];
  for (const paragraph of toPdfText(text).replace(/\r/g, '').split('\n')) {
    const words = paragraph.split(' ').filter((word) => word !== '');
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let current = '';
    for (let word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
        current = candidate;
        continue;
      }
      if (current) lines.push(current);
      while (font.widthOfTextAtSize(word, size) > maxWidth) {
        let cut = word.length - 1;
        while (cut > 1 && font.widthOfTextAtSize(word.slice(0, cut), size) > maxWidth) cut -= 1;
        lines.push(word.slice(0, cut));
        word = word.slice(cut);
      }
      current = word;
    }
    if (current) lines.push(current);
  }
  return lines;
}

interface Writer {
  heading(text: string): void;
  paragraph(text: string, options?: { muted?: boolean; bold?: boolean; indent?: number; size?: number }): void;
  gap(height?: number): void;
  rule(): void;
}

function createWriter(document: PDFDocument, regular: PDFFont, bold: PDFFont): Writer {
  let page: PDFPage = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
  let cursor = PAGE_HEIGHT - MARGIN;

  function ensureRoom(height: number) {
    if (cursor - height >= MARGIN) return;
    page = document.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    cursor = PAGE_HEIGHT - MARGIN;
  }

  function writeLines(lines: string[], font: PDFFont, size: number, color: typeof INK, indent: number) {
    const lineHeight = size * 1.4;
    for (const line of lines) {
      ensureRoom(lineHeight);
      cursor -= lineHeight;
      if (line !== '') page.drawText(line, { x: MARGIN + indent, y: cursor, size, font, color });
    }
  }

  return {
    heading(text) {
      ensureRoom(48);
      cursor -= 10;
      writeLines(wrapPdfText(text, bold, 13, CONTENT_WIDTH), bold, 13, INK, 0);
      cursor -= 4;
    },
    paragraph(text, options = {}) {
      const size = options.size ?? 10;
      const indent = options.indent ?? 0;
      const font = options.bold ? bold : regular;
      writeLines(
        wrapPdfText(text, font, size, CONTENT_WIDTH - indent),
        font,
        size,
        options.muted ? MUTED : INK,
        indent
      );
    },
    gap(height = 8) {
      cursor -= height;
    },
    rule() {
      ensureRoom(12);
      cursor -= 6;
      page.drawLine({
        start: { x: MARGIN, y: cursor },
        end: { x: PAGE_WIDTH - MARGIN, y: cursor },
        thickness: 0.5,
        color: RULE,
      });
      cursor -= 6;
    },
  };
}

function countLine(label: string, count: number, total: number): string {
  return `${label}: ${count} (${percentOf(count, total)}%)`;
}

export async function buildBoardSummaryPdf(input: BoardSummaryInput): Promise<Uint8Array> {
  const document = await PDFDocument.create();
  document.setTitle(toPdfText(`Public feedback summary: ${input.project_name}`));
  document.setAuthor(toPdfText(input.district_name || 'School district'));
  document.setLanguage('en-US');

  const regular = await document.embedFont(StandardFonts.Helvetica);
  const bold = await document.embedFont(StandardFonts.HelveticaBold);
  const writer = createWriter(document, regular, bold);
  const { summary } = input;

  writer.paragraph(input.district_name || 'School district', { muted: true });
  writer.paragraph('Public feedback summary', { bold: true, size: 18 });
  writer.paragraph(input.project_name, { bold: true, size: 12 });
  if (input.school_name) writer.paragraph(input.school_name, { muted: true });
  writer.gap(4);
  writer.paragraph(`Prepared ${formatPacificDateTime(input.generated_at) ?? input.generated_at}`, { muted: true });
  writer.rule();

  writer.heading('Public page');
  if (input.headline) writer.paragraph(`Headline: ${input.headline}`);
  writer.paragraph(`Status: ${input.page_status_label}`);
  writer.paragraph(`First published: ${formatPacificDateTime(input.published_at) ?? 'Not published'}`);
  writer.paragraph(`Comment period opened: ${formatPacificDateTime(input.opens_at) ?? 'When the page was published'}`);
  writer.paragraph(`Comment period closes: ${formatPacificDateTime(input.closes_at) ?? 'No closing time set'}`);

  writer.heading('Level of public participation');
  for (const line of consultPromise(input.district_name)) writer.paragraph(line);

  writer.heading('Responses');
  writer.paragraph(`Survey responses received: ${summary.responses_received}`);
  writer.paragraph(`Counted in this summary: ${summary.responses_counted}`);
  writer.paragraph(`Hidden by staff and not counted: ${summary.responses_hidden}`);
  if (summary.responses_hidden > 0) {
    for (const reason of Object.values(ModerationReasons)) {
      const count = summary.hidden_by_reason[reason];
      if (count > 0) writer.paragraph(`${MODERATION_REASON_LABELS[reason]}: ${count}`, { indent: 14 });
    }
    writer.paragraph(
      'Submissions are hidden only for spam, personal information, or a safety concern, never for the opinion expressed. Hidden submissions are kept in full in the public records export.',
      { muted: true }
    );
  }

  writer.heading('Support split');
  if (summary.responses_counted === 0) {
    writer.paragraph('No responses to count yet.');
  } else {
    const total = summary.responses_counted;
    writer.paragraph(countLine(SUPPORT_LEVEL_LABELS.support, summary.support.support, total));
    writer.paragraph(countLine(SUPPORT_LEVEL_LABELS.neutral, summary.support.neutral, total));
    writer.paragraph(countLine(SUPPORT_LEVEL_LABELS.oppose, summary.support.oppose, total));
    writer.paragraph(countLine('No answer', summary.support.no_answer, total));
    writer.paragraph(
      'This is a count of the people who chose to respond. It is not a scientific poll and does not measure community opinion as a whole.',
      { muted: true }
    );
  }

  writer.heading('Themes in written comments');
  if (summary.comments_counted === 0) {
    writer.paragraph('No written comments to group yet.');
  } else {
    writer.paragraph(`Written comments counted: ${summary.comments_counted}`);
    for (const theme of summary.themes) {
      writer.paragraph(`${theme.label}: ${theme.count}`, { indent: 14 });
    }
    writer.paragraph(
      'Themes come from a fixed keyword list. A comment can appear under more than one theme. No automated judgment of tone or opinion is made.',
      { muted: true }
    );
  }

  writer.heading('What We Heard');
  if (input.what_we_heard) {
    writer.paragraph(
      input.what_we_heard.published_at
        ? `Published on the public page ${formatPacificDateTime(input.what_we_heard.published_at) ?? ''}`.trim()
        : 'Staff draft. Not yet published on the public page.',
      { muted: true }
    );
    writer.gap(2);
    writer.paragraph(input.what_we_heard.text);
  } else {
    writer.paragraph('The district has not written a What We Heard summary yet.');
  }

  writer.heading('Questions and answers');
  writer.paragraph(
    `Questions received: ${summary.questions_received}. Answered and published: ${summary.questions_answered}. Waiting for an answer: ${summary.questions_waiting}. Hidden: ${summary.questions_hidden}.`
  );
  writer.paragraph(STAFF_BROWN_ACT_NOTE, { muted: true });
  for (const item of input.answered_questions) {
    writer.gap(6);
    writer.paragraph(`Q: ${item.question}`, { bold: true });
    writer.paragraph(`A: ${item.answer}`);
  }

  writer.heading('Written comments');
  if (input.visible_comments.length === 0) {
    writer.paragraph('No written comments to show.');
  } else {
    const shown = input.visible_comments.slice(0, BOARD_SUMMARY_COMMENT_LIMIT);
    writer.paragraph(
      shown.length < input.visible_comments.length
        ? `The ${shown.length} most recent of ${input.visible_comments.length} comments, as written. The full record is in the public records export.`
        : 'All comments that are not hidden, most recent first, as written.',
      { muted: true }
    );
    for (const item of shown) {
      writer.gap(6);
      writer.paragraph(
        `${formatPacificDateTime(item.created_at) ?? item.created_at} - ${
          item.support_level ? SUPPORT_LEVEL_LABELS[item.support_level] : 'No answer'
        }`,
        { muted: true, size: 9 }
      );
      writer.paragraph(item.comment);
    }
  }

  writer.rule();
  for (const line of informationalFooter(input.district_name)) writer.paragraph(line, { muted: true, size: 9 });

  return document.save();
}
