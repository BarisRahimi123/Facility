import type { CSSProperties, ReactNode } from 'react';
import { MODERNIZATION_DISCLAIMER, PROP2_DISCLAIMER } from '@/lib/grants/eligibility';
import {
  CONSTRUCTION_TYPE_LABELS,
  FUNDING_PATH_LABELS,
  PROJECT_TYPE_LABELS,
  formatCalendarDate,
  formatDollars,
} from '@/lib/grants/labels';
import { budgetTotal } from '@/lib/grants/packetAnswers';
import { buildExhibitEntries } from '@/lib/grants/packetExport';
import {
  GRANT_PACKET_STATUS_LABELS,
  PROP2_INPUT_LABELS,
  formatCount,
  formatPercent,
  formatShare,
  formatYesNo,
} from '@/lib/grants/packetLabels';
import type { PacketTemplateView, PacketWorkspace } from '@/lib/grants/packetWorkspace';
import { CapitalProjectTypes, ProjectLinkTypes } from '@/types/grants';
import { EligibilityBadge } from '../EligibilityBadge';
import { MasterPlanBanner } from '../MasterPlanBanner';

interface PacketPrintDocumentProps {
  workspace: PacketWorkspace;
  view: PacketTemplateView;
}

// The light theme's values, so the page reads as paper and prints dark text
// on white even when the app is in dark mode.
const PAPER_THEME = {
  '--background': '0 0% 100%',
  '--foreground': '240 10% 3.9%',
  '--card': '0 0% 100%',
  '--card-foreground': '240 10% 3.9%',
  '--primary': '221.2 83.2% 53.3%',
  '--primary-foreground': '210 40% 98%',
  '--secondary': '210 40% 96%',
  '--secondary-foreground': '222.2 84% 4.9%',
  '--muted': '210 40% 96%',
  '--muted-foreground': '215.4 16.3% 36%',
  '--border': '214.3 31.8% 82%',
  '--warning': '38 92% 50%',
  '--destructive': '0 84.2% 45%',
} as CSSProperties;

interface PrintFact {
  label: string;
  value: ReactNode | null;
}

function FactGrid({ facts }: { facts: PrintFact[] }) {
  return (
    <dl className="grid grid-cols-2 gap-x-8 gap-y-2 sm:grid-cols-3">
      {facts.map((fact) => (
        <div key={fact.label} className="break-inside-avoid">
          <dt className="text-xs text-muted-foreground">{fact.label}</dt>
          <dd className="text-sm font-medium text-foreground">
            {fact.value ?? <span className="font-normal text-muted-foreground">Not recorded</span>}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3">
      <h2 className="break-after-avoid border-b border-border pb-1 text-lg font-semibold text-foreground">{title}</h2>
      {children}
    </section>
  );
}

const CELL = 'border border-border px-2 py-1 align-top';
const HEAD_CELL = `${CELL} bg-muted text-left font-medium`;

/** The packet laid out for paper. Facts are the ones stored in the packet, with their capture date. */
export function PacketPrintDocument({ workspace, view }: PacketPrintDocumentProps) {
  const { template, packet, answers, evaluation } = view;
  const facts = view.stored_facts ?? workspace.facts;
  const { project, district, facility, buildings, prop2_match: match } = facts;
  const factsDate = formatCalendarDate(view.stored_facts ? packet?.facts_snapshot_at : facts.captured_at);
  const entries = buildExhibitEntries(workspace.exhibits);
  const photoEntries = entries.filter(
    ({ exhibit }) =>
      exhibit.file_url !== null &&
      (exhibit.link.link_type === ProjectLinkTypes.FACILITY_PHOTO ||
        exhibit.link.link_type === ProjectLinkTypes.BUILDING_PHOTO)
  );
  const missingFields = evaluation.fields.filter((check) => !check.is_complete);
  const missingExhibits = evaluation.exhibits.filter((check) => check.is_required && !check.is_complete);
  const scopeBuildings = buildings.filter((building) => building.in_scope);
  const total = budgetTotal(answers);

  return (
    <article style={PAPER_THEME} className="mx-auto max-w-4xl space-y-8 bg-background px-8 py-10 text-foreground print:max-w-none print:px-0 print:py-0">
      <header className="space-y-2">
        <p className="text-sm text-muted-foreground">{template.name}</p>
        <h1 className="text-3xl font-bold text-foreground">{project.name}</h1>
        <p className="text-sm text-foreground">
          {facility.name} · {district.name}
        </p>
        <p className="text-sm text-muted-foreground">
          {packet ? `${GRANT_PACKET_STATUS_LABELS[packet.status]} · ` : ''}Readiness {evaluation.readiness.score}% ·{' '}
          {view.stored_facts
            ? `Facts stored in the packet on ${factsDate}`
            : `Facts read from the live records on ${factsDate}`}
        </p>
        <p className="rounded-md border border-border bg-muted px-3 py-2 text-sm text-foreground">
          Readiness packet prepared by district staff. It is not an application and it does not decide eligibility
          or funding. {template.shows_sfp_hints ? `${MODERNIZATION_DISCLAIMER} ` : ''}
          {template.submission_note}
        </p>
      </header>

      {template.shows_sfp_hints && <MasterPlanBanner banner={facts.master_plan} />}

      <Section title="Project">
        <FactGrid
          facts={[
            { label: 'Project type', value: PROJECT_TYPE_LABELS[project.project_type] },
            { label: 'Funding path', value: FUNDING_PATH_LABELS[project.funding_path] },
            { label: 'Target application date', value: formatCalendarDate(project.target_application_date) },
            { label: 'Estimated total cost', value: formatDollars(project.estimated_total_cost) },
            {
              label: 'Local match',
              value: project.financial_hardship
                ? 'Financial hardship application'
                : formatDollars(project.local_match_amount),
            },
            { label: 'Local match source', value: project.local_match_source },
          ]}
        />
        <div className="space-y-1">
          <h3 className="text-sm font-semibold text-foreground">Scope</h3>
          <p className="whitespace-pre-wrap text-sm text-foreground">
            {project.scope_summary ?? <span className="text-muted-foreground">No scope summary recorded.</span>}
          </p>
          <p className="text-sm text-muted-foreground">
            Buildings in scope:{' '}
            {scopeBuildings.length > 0 ? scopeBuildings.map((building) => building.name).join(', ') : 'none selected'}
          </p>
        </div>
      </Section>

      <Section title="Need narrative">
        {answers.need_narrative ? (
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-foreground">{answers.need_narrative}</p>
        ) : (
          <p className="text-sm text-muted-foreground">No need narrative has been saved in this packet.</p>
        )}
      </Section>

      <Section title="Budget">
        {answers.budget_lines.length > 0 ? (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={HEAD_CELL}>Budget line</th>
                <th scope="col" className={`${HEAD_CELL} text-right`}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {answers.budget_lines.map((line) => (
                <tr key={line.id}>
                  <td className={CELL}>{line.label}</td>
                  <td className={`${CELL} text-right`}>{formatDollars(line.amount) ?? 'No amount'}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <th scope="row" className={`${CELL} text-left font-semibold`}>Total</th>
                <td className={`${CELL} text-right font-semibold`}>{formatDollars(total)}</td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">No budget has been saved in this packet.</p>
        )}
        {answers.budget_notes && <p className="whitespace-pre-wrap text-sm text-foreground">{answers.budget_notes}</p>}
      </Section>

      {template.shows_sfp_hints && (
        <Section title="District and Proposition 2 local match preview">
          <FactGrid
            facts={[
              { label: 'District', value: district.name },
              { label: 'County', value: district.county },
              { label: 'CDS district code', value: district.cds_district_code },
              { label: 'Gross bonding capacity', value: formatDollars(district.gross_bonding_capacity) },
              { label: 'District total enrollment', value: formatCount(district.total_enrollment) },
              { label: 'LCFF unduplicated pupil percentage', value: formatPercent(district.lcff_upp_pct) },
              { label: 'Project labor agreement', value: formatYesNo(project.uses_pla) },
              { label: 'Sliding-scale points', value: match.total_points },
              {
                label: 'Small School District Program',
                value:
                  match.small_school_district_program === null
                    ? null
                    : match.small_school_district_program
                      ? 'May apply (enrollment of 2,500 or fewer)'
                      : 'Does not apply',
              },
            ]}
          />
          {match.modernization && match.new_construction ? (
            <p className="text-sm text-foreground">
              Estimated shares: {PROJECT_TYPE_LABELS[CapitalProjectTypes.MODERNIZATION]}{' '}
              {formatShare(match.modernization)}; {PROJECT_TYPE_LABELS[CapitalProjectTypes.NEW_CONSTRUCTION]}{' '}
              {formatShare(match.new_construction)}.
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              The shares cannot be estimated yet. Missing:{' '}
              {match.missing_fields.map((field) => PROP2_INPUT_LABELS[field]).join(', ')}.
            </p>
          )}
          <p className="text-sm text-muted-foreground">{PROP2_DISCLAIMER}</p>
        </Section>
      )}

      <Section title="School inventory">
        <FactGrid
          facts={[
            { label: 'School', value: facility.name },
            { label: 'Address', value: facility.address },
            { label: 'Grade span', value: facility.grade_span },
            { label: 'Current enrollment', value: formatCount(facility.enrollment) },
            ...(template.shows_sfp_hints
              ? [
                  { label: 'CDS school code', value: facility.cds_school_code },
                  { label: 'Pupil capacity', value: formatCount(facility.pupil_capacity) },
                  { label: 'Enrollment projection, 5 years', value: formatCount(facility.enrollment_5yr_projection) },
                  { label: 'Cafeteria or multipurpose room', value: formatYesNo(facility.has_cafeteria_mpr) },
                  { label: 'Library', value: formatYesNo(facility.has_library) },
                  { label: 'Gymnasium', value: formatYesNo(facility.has_gymnasium) },
                ]
              : []),
          ]}
        />
        {buildings.length > 0 ? (
          <table className="w-full border-collapse text-sm">
            <thead>
              <tr>
                <th scope="col" className={HEAD_CELL}>Building</th>
                <th scope="col" className={HEAD_CELL}>In scope</th>
                <th scope="col" className={HEAD_CELL}>Construction type</th>
                <th scope="col" className={HEAD_CELL}>Year built</th>
                <th scope="col" className={`${HEAD_CELL} text-right`}>Square feet</th>
                {template.shows_sfp_hints && <th scope="col" className={HEAD_CELL}>Modernization age hint</th>}
              </tr>
            </thead>
            <tbody>
              {buildings.map((building) => (
                <tr key={building.id} className="break-inside-avoid">
                  <td className={CELL}>{building.name}</td>
                  <td className={CELL}>{building.in_scope ? 'Yes' : 'No'}</td>
                  <td className={CELL}>
                    {building.construction_type ? CONSTRUCTION_TYPE_LABELS[building.construction_type] : 'Not recorded'}
                  </td>
                  <td className={CELL}>
                    {building.year_built ?? formatCalendarDate(building.construction_date) ?? 'Not recorded'}
                  </td>
                  <td className={`${CELL} text-right`}>{formatCount(building.square_footage) ?? 'Not recorded'}</td>
                  {template.shows_sfp_hints && (
                    <td className={CELL}>
                      <EligibilityBadge eligibility={building.eligibility} />
                      <p className="mt-1 text-xs text-muted-foreground">{building.eligibility.summary}</p>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">This school has no buildings on record.</p>
        )}
        {template.shows_sfp_hints && buildings.length > 0 && (
          <p className="text-sm text-muted-foreground">{MODERNIZATION_DISCLAIMER}</p>
        )}
      </Section>

      <Section title="Evidence checklist">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className={HEAD_CELL}>Exhibit</th>
              <th scope="col" className={HEAD_CELL}>Required</th>
              <th scope="col" className={HEAD_CELL}>Attached</th>
            </tr>
          </thead>
          <tbody>
            {evaluation.exhibits.map((check) => (
              <tr key={check.key}>
                <td className={CELL}>{check.label}</td>
                <td className={CELL}>{check.is_required ? 'Yes' : 'Optional'}</td>
                <td className={CELL}>{check.attached_count > 0 ? check.attached_count : 'None'}</td>
              </tr>
            ))}
          </tbody>
        </table>

        {entries.length > 0 ? (
          <table className="w-full border-collapse text-sm">
            <caption className="pb-1 text-left text-sm text-muted-foreground">
              Attached exhibits. The numbers match exhibit-index.csv in the exhibit ZIP.
            </caption>
            <thead>
              <tr>
                <th scope="col" className={HEAD_CELL}>No.</th>
                <th scope="col" className={HEAD_CELL}>Role</th>
                <th scope="col" className={HEAD_CELL}>Exhibit</th>
                <th scope="col" className={HEAD_CELL}>File</th>
              </tr>
            </thead>
            <tbody>
              {entries.map(({ exhibit, row }) => (
                <tr key={exhibit.link.id} className="break-inside-avoid">
                  <td className={CELL}>{row.position}</td>
                  <td className={CELL}>{row.role}</td>
                  <td className={CELL}>
                    <span className="font-medium">{row.title}</span>
                    <span className="block text-xs text-muted-foreground">
                      {row.record_type}
                      {row.detail ? ` · ${row.detail}` : ''}
                    </span>
                    {row.notes && <span className="block text-xs text-muted-foreground">{row.notes}</span>}
                  </td>
                  <td className={`${CELL} break-all text-xs`}>{row.file ?? row.file_note ?? 'No file'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="text-sm text-muted-foreground">No exhibits are attached to this project.</p>
        )}
      </Section>

      {photoEntries.length > 0 && (
        <Section title="Photos">
          <ul className="grid grid-cols-2 gap-4">
            {photoEntries.map(({ exhibit, row }) => (
              <li key={exhibit.link.id} className="break-inside-avoid space-y-1">
                {/* Signed storage URL that expires in an hour, so next/image caching does not apply. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={exhibit.file_url ?? undefined}
                  alt={exhibit.link.alt_text ?? row.title}
                  className="max-h-72 w-full rounded border border-border object-contain"
                />
                <p className="text-xs text-foreground">
                  Exhibit {row.position}: {row.title}
                </p>
                {row.notes && <p className="text-xs text-muted-foreground">{row.notes}</p>}
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title="Readiness">
        <table className="w-full border-collapse text-sm">
          <thead>
            <tr>
              <th scope="col" className={HEAD_CELL}>Part</th>
              <th scope="col" className={HEAD_CELL}>Complete</th>
              <th scope="col" className={`${HEAD_CELL} text-right`}>Points</th>
            </tr>
          </thead>
          <tbody>
            {evaluation.readiness.components.map((component) => (
              <tr key={component.key}>
                <td className={CELL}>{component.label}</td>
                <td className={CELL}>
                  {component.weight === 0 ? 'Not counted for a grant-only project' : `${component.completed} of ${component.total}`}
                </td>
                <td className={`${CELL} text-right`}>
                  {component.weight === 0 ? 'None' : `${Math.round(component.earned)} of ${component.weight}`}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <th scope="row" colSpan={2} className={`${CELL} text-left font-semibold`}>Readiness score</th>
              <td className={`${CELL} text-right font-semibold`}>{evaluation.readiness.score}%</td>
            </tr>
          </tfoot>
        </table>
        <p className="text-sm text-muted-foreground">
          The score is computed from the live records when this page is opened.
          {evaluation.readiness.community_engagement_applies
            ? ` Community engagement: ${evaluation.engagement.definition}`
            : ''}
        </p>
        {(missingFields.length > 0 || missingExhibits.length > 0) && (
          <div className="space-y-1 text-sm">
            <h3 className="font-semibold text-foreground">Still missing</h3>
            <ul className="list-disc space-y-0.5 pl-5 text-foreground">
              {missingFields.map((check) => (
                <li key={check.key}>
                  {check.label}
                  {check.scope === 'building' || check.scope === 'facility' || check.scope === 'district'
                    ? ` (${check.record_name})`
                    : ''}
                </li>
              ))}
              {missingExhibits.map((check) => (
                <li key={check.key}>Exhibit: {check.label}</li>
              ))}
            </ul>
          </div>
        )}
      </Section>
    </article>
  );
}
