import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { formatPacificDateTime } from '@/lib/grants/pacificTime';
import { loadPublicProjectPage } from '@/lib/grants/publicPage';
import type { PublicProjectPage } from '@/lib/grants/publicPageAssembly';
import {
  CONSULT_PROMISE_HEADING,
  consultPromise,
  informationalFooter,
  PUBLIC_QA_NOTE,
  TAX_LINE_HEADING,
} from '@/lib/grants/publicPageText';
import { PublicFeedbackForm } from './_components/PublicFeedbackForm';
import { PublicQuestionForm } from './_components/PublicQuestionForm';

// Public project page. No login: the token in the URL is the only credential.
// Everything rendered here comes from `loadPublicProjectPage`, which returns
// allow-listed fields only. Outside the route group `(app)`, so it has none of
// the staff navigation.

export const dynamic = 'force-dynamic';

interface PublicProjectPageProps {
  params: Promise<{ token: string }>;
}

export async function generateMetadata({ params }: PublicProjectPageProps): Promise<Metadata> {
  const { token } = await params;
  const page = await loadPublicProjectPage(token);
  // Renders not-found.tsx, which is marked noindex. The HTTP status stays 200 because the
  // root loading.tsx starts streaming first; the public API answers the same case with a 404.
  if (!page) notFound();

  return {
    title: page.district_name ? `${page.headline} | ${page.district_name}` : page.headline,
    description: page.summary ?? undefined,
    // The link is shared by the district. It is not meant to be found through search.
    robots: { index: false, follow: false },
    referrer: 'no-referrer',
  };
}

function paragraphs(text: string): string[] {
  return text
    .split(/\n\s*\n/)
    .map((paragraph) => paragraph.trim())
    .filter((paragraph) => paragraph !== '');
}

interface SectionProps {
  id: string;
  title: string;
  children: React.ReactNode;
}

function Section({ id, title, children }: SectionProps) {
  const headingId = `${id}-heading`;
  return (
    <section aria-labelledby={headingId} className="space-y-4 border-t border-border pt-8">
      <h2 id={headingId} className="text-2xl font-semibold text-foreground">
        {title}
      </h2>
      {children}
    </section>
  );
}

function commentPeriodLine(page: PublicProjectPage): string {
  const closes = formatPacificDateTime(page.closes_at);
  if (page.accepts_input) {
    return closes ? `Comments and questions are open until ${closes}.` : 'Comments and questions are open.';
  }
  return closes && new Date(page.closes_at as string).getTime() <= Date.now()
    ? `The comment period ended ${closes}. This page remains available to read.`
    : 'The comment period has ended. This page remains available to read.';
}

export default async function PublicProjectPageRoute({ params }: PublicProjectPageProps) {
  const { token } = await params;
  const page = await loadPublicProjectPage(token);
  if (!page) notFound();

  const districtName = page.district_name || 'School district';
  const facts: { label: string; value: string }[] = [
    ...(page.school.name ? [{ label: 'School', value: page.school.name }] : []),
    ...(page.school.grade_span ? [{ label: 'Grades served', value: page.school.grade_span }] : []),
    ...(page.school.enrollment !== null
      ? [{ label: 'Enrollment (whole school)', value: page.school.enrollment.toLocaleString('en-US') }]
      : []),
    ...(page.project.type_label ? [{ label: 'Type of project', value: page.project.type_label }] : []),
  ];

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:px-4 focus:py-2 focus:text-foreground focus:outline focus:outline-2 focus:outline-primary"
      >
        Skip to main content
      </a>

      <header className="border-b border-border bg-card">
        <div className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6">
          <p className="text-lg font-semibold text-foreground">{districtName}</p>
          <p className="text-sm text-muted-foreground">Public information about a school facility project</p>
        </div>
      </header>

      <main id="main-content" tabIndex={-1} className="mx-auto w-full max-w-3xl flex-1 space-y-8 px-4 py-8 sm:px-6">
        <div className="space-y-4">
          <h1 className="text-3xl font-bold leading-tight text-foreground sm:text-4xl">{page.headline}</h1>
          {page.summary && <p className="text-lg leading-relaxed text-foreground">{page.summary}</p>}
          <p className="rounded-md border border-muted-foreground bg-card px-4 py-3 text-base text-foreground">
            {commentPeriodLine(page)}
          </p>
        </div>

        {facts.length > 0 && (
          <Section id="facts" title="Project facts">
            <dl className="grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
              {facts.map((fact) => (
                <div key={fact.label}>
                  <dt className="text-sm text-muted-foreground">{fact.label}</dt>
                  <dd className="text-base font-medium text-foreground">{fact.value}</dd>
                </div>
              ))}
            </dl>
          </Section>
        )}

        {page.body && (
          <Section id="story" title="About the project">
            <div className="space-y-4 text-base leading-relaxed text-foreground">
              {paragraphs(page.body).map((paragraph, index) => (
                <p key={index} className="whitespace-pre-line">
                  {paragraph}
                </p>
              ))}
            </div>
          </Section>
        )}

        {page.photos.length > 0 && (
          <Section id="photos" title="Photos">
            <ul className="grid grid-cols-1 gap-6 sm:grid-cols-2">
              {page.photos.map((photo, index) => (
                <li key={index}>
                  <figure className="space-y-2">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={photo.url}
                      alt={photo.alt}
                      loading="lazy"
                      className="aspect-[4/3] w-full rounded-md border border-border object-cover"
                    />
                    {photo.caption && (
                      <figcaption className="text-sm text-muted-foreground">{photo.caption}</figcaption>
                    )}
                  </figure>
                </li>
              ))}
            </ul>
          </Section>
        )}

        {page.tax_impact_note && (
          <Section id="tax" title={TAX_LINE_HEADING}>
            <p className="whitespace-pre-line text-base leading-relaxed text-foreground">{page.tax_impact_note}</p>
          </Section>
        )}

        <Section id="promise" title={CONSULT_PROMISE_HEADING}>
          <div className="space-y-3 text-base leading-relaxed text-foreground">
            {consultPromise(page.district_name).map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        </Section>

        {page.what_we_heard && (
          <Section id="what-we-heard" title="What we heard">
            <p className="text-sm text-muted-foreground">
              Summary written by district staff, posted {formatPacificDateTime(page.what_we_heard.published_at)}.
            </p>
            <div className="space-y-4 text-base leading-relaxed text-foreground">
              {paragraphs(page.what_we_heard.text).map((paragraph, index) => (
                <p key={index} className="whitespace-pre-line">
                  {paragraph}
                </p>
              ))}
            </div>
          </Section>
        )}

        {page.accepts_input && (
          <>
            <Section id="feedback" title="Share your feedback">
              <PublicFeedbackForm token={token} />
            </Section>
            <Section id="ask" title="Ask a question">
              <PublicQuestionForm token={token} />
            </Section>
          </>
        )}

        {(page.questions.length > 0 || page.accepts_input) && (
          <Section id="answers" title="Questions and answers">
            <p className="text-sm text-muted-foreground">{PUBLIC_QA_NOTE}</p>
            {page.questions.length === 0 ? (
              <p className="text-base text-foreground">No questions have been answered yet.</p>
            ) : (
              <dl className="space-y-6">
                {page.questions.map((item, index) => (
                  <div key={index} className="space-y-2 rounded-md border border-border bg-card p-4">
                    <dt className="whitespace-pre-line text-base font-semibold text-foreground">
                      <span className="sr-only">Question: </span>
                      {item.question}
                    </dt>
                    <dd className="space-y-2">
                      <p className="whitespace-pre-line text-base leading-relaxed text-foreground">
                        <span className="sr-only">Answer from district staff: </span>
                        {item.answer}
                      </p>
                      {formatPacificDateTime(item.answered_at) && (
                        <p className="text-sm text-muted-foreground">
                          Answered by district staff, {formatPacificDateTime(item.answered_at)}
                        </p>
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            )}
          </Section>
        )}
      </main>

      <footer className="border-t border-border bg-card">
        <div className="mx-auto w-full max-w-3xl space-y-2 px-4 py-6 text-sm leading-relaxed text-foreground sm:px-6">
          <h2 className="text-base font-semibold text-foreground">About this page</h2>
          {informationalFooter(page.district_name).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </footer>
    </div>
  );
}
