'use client';

import { useState, useTransition, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';
import { saveGrantPacketAnswers } from '@/app/actions/grant-packets';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatDollars } from '@/lib/grants/labels';
import {
  MAX_BUDGET_LINES,
  MAX_NEED_NARRATIVE_CHARACTERS,
  MIN_NEED_NARRATIVE_CHARACTERS,
  type PacketAnswers,
} from '@/lib/grants/packetAnswers';
import { needScopeHref } from './packetHrefs';

interface NarrativeBudgetFormProps {
  anchorId: string;
  packetId: string;
  projectId: string;
  /** Answers stored in the packet. */
  answers: PacketAnswers;
  /** The project's need statement, offered as a starting point until a narrative is saved. */
  projectNeedStatement: string | null;
  estimatedTotalCost: number | null;
  localMatchAmount: number | null;
  localMatchSource: string | null;
  hasFinancialHardship: boolean;
  canWrite: boolean;
}

interface BudgetLineDraft {
  id: string;
  label: string;
  /** As typed. Parsed when the form is saved. */
  amount: string;
}

const SUGGESTED_BUDGET_LABELS = [
  'Construction',
  'Design and engineering',
  'Testing and inspection',
  'Furniture and equipment',
  'Contingency',
];

const LINK_CLASS = 'font-medium text-primary underline underline-offset-4 hover:text-primary/80';

/** Reads a typed dollar amount. Null for blank, NaN for text that is not an amount. */
function parseAmount(value: string): number | null {
  const cleaned = value.replace(/[$,\s]/g, '');
  if (cleaned === '') return null;
  return /^\d+(\.\d{1,2})?$/.test(cleaned) ? Number(cleaned) : Number.NaN;
}

function toDrafts(answers: PacketAnswers): BudgetLineDraft[] {
  return answers.budget_lines.map((line) => ({
    id: line.id,
    label: line.label,
    amount: line.amount === null ? '' : String(line.amount),
  }));
}

/** The two parts of a packet staff write themselves: the need narrative and the budget. */
export function NarrativeBudgetForm({
  anchorId,
  packetId,
  projectId,
  answers,
  projectNeedStatement,
  estimatedTotalCost,
  localMatchAmount,
  localMatchSource,
  hasFinancialHardship,
  canWrite,
}: NarrativeBudgetFormProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const isStartedFromProject = answers.need_narrative === null && Boolean(projectNeedStatement);
  const [narrative, setNarrative] = useState(answers.need_narrative ?? projectNeedStatement ?? '');
  const [lines, setLines] = useState<BudgetLineDraft[]>(() => toDrafts(answers));
  const [notes, setNotes] = useState(answers.budget_notes ?? '');
  const [isDirty, setIsDirty] = useState(false);

  const narrativeLength = narrative.trim().length;
  const total = lines.reduce((sum, line) => {
    const amount = parseAmount(line.amount);
    return sum + (amount !== null && Number.isFinite(amount) ? amount : 0);
  }, 0);
  const difference = estimatedTotalCost !== null ? total - estimatedTotalCost : null;

  function markDirty() {
    setIsDirty(true);
    setError(null);
  }

  function addLine(label = '') {
    if (lines.length >= MAX_BUDGET_LINES) return;
    setLines((current) => [...current, { id: crypto.randomUUID(), label, amount: '' }]);
    markDirty();
  }

  function updateLine(id: string, patch: Partial<BudgetLineDraft>) {
    setLines((current) => current.map((line) => (line.id === id ? { ...line, ...patch } : line)));
    markDirty();
  }

  function removeLine(id: string) {
    setLines((current) => current.filter((line) => line.id !== id));
    markDirty();
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const kept = lines.filter((line) => line.label.trim() !== '' || line.amount.trim() !== '');
    const budgetLines = kept.map((line) => ({ id: line.id, label: line.label.trim(), amount: parseAmount(line.amount) }));
    const badLine = budgetLines.find((line) => line.amount !== null && !Number.isFinite(line.amount));
    if (badLine) {
      setError(`Enter the amount for "${badLine.label || 'the unnamed line'}" as dollars, for example 125000 or 125,000.50.`);
      return;
    }
    if (budgetLines.some((line) => line.label === '')) {
      setError('Name each budget line.');
      return;
    }

    setError(null);
    startTransition(async () => {
      const result = await saveGrantPacketAnswers(packetId, {
        need_narrative: narrative.trim() === '' ? null : narrative,
        budget_lines: budgetLines,
        budget_notes: notes.trim() === '' ? null : notes,
      });
      if (!result.ok) {
        setError(result.error);
        return;
      }
      setLines(kept);
      setIsDirty(false);
      toast.success('Narrative and budget saved');
      router.refresh();
    });
  }

  const matchSummary = hasFinancialHardship
    ? 'Flagged as a financial hardship application.'
    : localMatchAmount !== null && localMatchAmount > 0
      ? `${formatDollars(localMatchAmount)}${localMatchSource ? ` from ${localMatchSource}` : ', with no source recorded'}`
      : 'Not recorded';

  return (
    <Card id={anchorId} tabIndex={-1} className="bg-card border-border scroll-mt-6 focus:outline-none">
      <CardHeader>
        <CardTitle className="text-xl">Need narrative and budget</CardTitle>
        <CardDescription>
          The only parts of the packet written here. Everything else comes from the school&apos;s records.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {canWrite ? (
          <form onSubmit={handleSubmit} className="space-y-8" noValidate>
            <div className="space-y-2">
              <Label htmlFor={`${anchorId}-narrative`}>Need narrative</Label>
              <Textarea
                id={`${anchorId}-narrative`}
                value={narrative}
                onChange={(event) => {
                  setNarrative(event.target.value);
                  markDirty();
                }}
                rows={10}
                maxLength={MAX_NEED_NARRATIVE_CHARACTERS}
                aria-describedby={`${anchorId}-narrative-help`}
                className="bg-input"
              />
              <p id={`${anchorId}-narrative-help`} className="text-sm text-muted-foreground">
                {narrativeLength.toLocaleString('en-US')} characters. Counts toward readiness at{' '}
                {MIN_NEED_NARRATIVE_CHARACTERS} or more. Say what is wrong, who it affects, and what the project
                fixes.
                {isStartedFromProject && !isDirty && " Started from the project's need statement; save to keep it in this packet."}
              </p>
            </div>

            <fieldset className="space-y-3">
              <legend className="text-sm font-medium text-foreground">Budget</legend>
              {lines.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No budget lines yet. Add the cost categories your estimate uses.
                </p>
              ) : (
                <ul className="space-y-3">
                  {lines.map((line, index) => (
                    <li key={line.id} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_12rem_auto] sm:items-end">
                      <div className="space-y-1">
                        <Label htmlFor={`${anchorId}-label-${line.id}`} className={index > 0 ? 'sm:sr-only' : undefined}>
                          Budget line
                        </Label>
                        <Input
                          id={`${anchorId}-label-${line.id}`}
                          value={line.label}
                          onChange={(event) => updateLine(line.id, { label: event.target.value })}
                          maxLength={200}
                          className="bg-input"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label htmlFor={`${anchorId}-amount-${line.id}`} className={index > 0 ? 'sm:sr-only' : undefined}>
                          Amount in dollars
                        </Label>
                        <Input
                          id={`${anchorId}-amount-${line.id}`}
                          value={line.amount}
                          onChange={(event) => updateLine(line.id, { amount: event.target.value })}
                          inputMode="decimal"
                          className="bg-input text-right"
                        />
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        onClick={() => removeLine(line.id)}
                        aria-label={`Remove budget line ${line.label || index + 1}`}
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                      </Button>
                    </li>
                  ))}
                </ul>
              )}

              <div className="flex flex-wrap items-center gap-2">
                <Button type="button" variant="outline" size="sm" onClick={() => addLine()} disabled={lines.length >= MAX_BUDGET_LINES}>
                  <Plus aria-hidden="true" className="mr-1 h-4 w-4" />
                  Add a line
                </Button>
                {SUGGESTED_BUDGET_LABELS.filter(
                  (label) => !lines.some((line) => line.label.trim().toLowerCase() === label.toLowerCase())
                ).map((label) => (
                  <Button
                    key={label}
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => addLine(label)}
                    disabled={lines.length >= MAX_BUDGET_LINES}
                    className="text-muted-foreground"
                  >
                    <Plus aria-hidden="true" className="mr-1 h-3 w-3" />
                    {label}
                  </Button>
                ))}
              </div>

              <BudgetSummary
                total={total}
                estimatedTotalCost={estimatedTotalCost}
                difference={difference}
                matchSummary={matchSummary}
                projectId={projectId}
              />
            </fieldset>

            <div className="space-y-2">
              <Label htmlFor={`${anchorId}-notes`}>Budget notes (optional)</Label>
              <Textarea
                id={`${anchorId}-notes`}
                value={notes}
                onChange={(event) => {
                  setNotes(event.target.value);
                  markDirty();
                }}
                rows={3}
                maxLength={5000}
                className="bg-input"
              />
              <p className="text-sm text-muted-foreground">
                For example, who prepared the estimate and when.
              </p>
            </div>

            {error && (
              <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                {error}
              </p>
            )}

            <div className="flex items-center gap-3">
              <Button type="submit" disabled={isPending}>
                {isPending ? 'Saving…' : 'Save narrative and budget'}
              </Button>
              {isDirty && !isPending && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
            </div>
          </form>
        ) : (
          <div className="space-y-8">
            <section className="space-y-2">
              <h3 className="text-sm font-medium text-foreground">Need narrative</h3>
              {answers.need_narrative ? (
                <p className="whitespace-pre-wrap text-sm text-foreground">{answers.need_narrative}</p>
              ) : (
                <p className="text-sm text-muted-foreground">No narrative has been saved in this packet yet.</p>
              )}
            </section>
            <section className="space-y-3">
              <h3 className="text-sm font-medium text-foreground">Budget</h3>
              {answers.budget_lines.length === 0 ? (
                <p className="text-sm text-muted-foreground">No budget has been saved in this packet yet.</p>
              ) : (
                <ul className="divide-y divide-border rounded-md border border-border text-sm">
                  {answers.budget_lines.map((line) => (
                    <li key={line.id} className="flex items-baseline justify-between gap-4 px-3 py-2">
                      <span className="text-foreground">{line.label}</span>
                      <span className="font-medium text-foreground">
                        {formatDollars(line.amount) ?? <span className="font-normal text-muted-foreground">No amount</span>}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
              <BudgetSummary
                total={total}
                estimatedTotalCost={estimatedTotalCost}
                difference={difference}
                matchSummary={matchSummary}
                projectId={projectId}
              />
              {answers.budget_notes && (
                <p className="whitespace-pre-wrap text-sm text-muted-foreground">{answers.budget_notes}</p>
              )}
            </section>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

interface BudgetSummaryProps {
  total: number;
  estimatedTotalCost: number | null;
  difference: number | null;
  matchSummary: string;
  projectId: string;
}

function BudgetSummary({ total, estimatedTotalCost, difference, matchSummary, projectId }: BudgetSummaryProps) {
  return (
    <div className="space-y-3 rounded-md border border-border bg-muted px-4 py-3 text-sm">
      <dl className="grid gap-x-8 gap-y-3 sm:grid-cols-3">
      <div>
        <dt className="text-muted-foreground">Budget total</dt>
        <dd className="mt-0.5 font-semibold text-foreground">{formatDollars(total)}</dd>
      </div>
      <div>
        <dt className="text-muted-foreground">Estimated total cost on the project</dt>
        <dd className="mt-0.5 font-medium text-foreground">
          {formatDollars(estimatedTotalCost) ?? <span className="font-normal text-muted-foreground">Not recorded</span>}
        </dd>
        {difference !== null && Math.abs(difference) >= 1 && total > 0 && (
          <dd className="mt-0.5 text-muted-foreground">
            The budget is {formatDollars(Math.abs(difference))} {difference > 0 ? 'above' : 'below'} the estimate.
          </dd>
        )}
      </div>
      <div>
        <dt className="text-muted-foreground">Local match</dt>
        <dd className="mt-0.5 font-medium text-foreground">{matchSummary}</dd>
      </div>
      </dl>
      <p className="text-muted-foreground">
        The estimated cost and the local match are set in{' '}
        <Link href={needScopeHref(projectId)} className={LINK_CLASS}>
          Need and Scope
        </Link>
        .
      </p>
    </div>
  );
}
