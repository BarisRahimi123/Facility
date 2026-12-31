'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { deleteCapitalProject, updateCapitalProject } from '@/app/actions/capital-projects';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { FUNDING_PATH_LABELS, PROJECT_STATUS_LABELS, PROJECT_TYPE_LABELS } from '@/lib/grants/labels';
import type { UpdateCapitalProjectInput } from '@/lib/grants/schemas';
import {
  CapitalProjectStatuses,
  CapitalProjectTypes,
  FundingPaths,
  type CapitalProject,
  type CapitalProjectStatus,
  type CapitalProjectType,
  type FundingPath,
} from '@/types/grants';

interface ProjectDetailsFormProps {
  project: CapitalProject;
  canWrite: boolean;
  /** `districts.uses_pla_default`, used when the project has no value of its own. */
  districtUsesPla: boolean;
}

const PlaChoices = {
  DISTRICT_DEFAULT: 'district_default',
  YES: 'yes',
  NO: 'no',
} as const;
type PlaChoice = typeof PlaChoices[keyof typeof PlaChoices];

interface ProjectDetailsState {
  name: string;
  project_type: CapitalProjectType;
  funding_path: FundingPath;
  status: CapitalProjectStatus;
  need_statement: string;
  scope_summary: string;
  estimated_total_cost: string;
  local_match_amount: string;
  local_match_source: string;
  financial_hardship: boolean;
  uses_pla: PlaChoice;
  target_application_date: string;
}

function moneyText(value: number | string | null): string {
  return value === null || value === '' ? '' : String(Number(value));
}

function stateFromProject(project: CapitalProject): ProjectDetailsState {
  return {
    name: project.name,
    project_type: project.project_type,
    funding_path: project.funding_path,
    status: project.status,
    need_statement: project.need_statement ?? '',
    scope_summary: project.scope_summary ?? '',
    estimated_total_cost: moneyText(project.estimated_total_cost),
    local_match_amount: moneyText(project.local_match_amount),
    local_match_source: project.local_match_source ?? '',
    financial_hardship: project.financial_hardship,
    uses_pla:
      project.uses_pla === null ? PlaChoices.DISTRICT_DEFAULT : project.uses_pla ? PlaChoices.YES : PlaChoices.NO,
    target_application_date: project.target_application_date ?? '',
  };
}

function inputFromState(state: ProjectDetailsState): UpdateCapitalProjectInput {
  const money = (value: string) => (value.trim() === '' ? null : Number(value));
  const text = (value: string) => (value.trim() === '' ? null : value);
  return {
    name: state.name,
    project_type: state.project_type,
    funding_path: state.funding_path,
    status: state.status,
    need_statement: text(state.need_statement),
    scope_summary: text(state.scope_summary),
    estimated_total_cost: money(state.estimated_total_cost),
    local_match_amount: money(state.local_match_amount),
    local_match_source: text(state.local_match_source),
    financial_hardship: state.financial_hardship,
    uses_pla: state.uses_pla === PlaChoices.DISTRICT_DEFAULT ? null : state.uses_pla === PlaChoices.YES,
    target_application_date: state.target_application_date || null,
  };
}

export function ProjectDetailsForm({ project, canWrite, districtUsesPla }: ProjectDetailsFormProps) {
  const router = useRouter();
  const [saved, setSaved] = useState(() => stateFromProject(project));
  const [form, setForm] = useState(saved);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isDirty = JSON.stringify(form) !== JSON.stringify(saved);
  const isLocked = !canWrite || isSaving || isDeleting;

  function set<K extends keyof ProjectDetailsState>(key: K, value: ProjectDetailsState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setIsSaving(true);
    setError(null);

    const result = await updateCapitalProject(project.id, inputFromState(form));
    setIsSaving(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }

    const next = stateFromProject(result.data);
    setSaved(next);
    setForm(next);
    toast.success('Project saved');
    router.refresh();
  }

  async function handleDelete() {
    setIsDeleting(true);
    setError(null);
    const result = await deleteCapitalProject(project.id);
    if (!result.ok) {
      setIsDeleting(false);
      setError(result.error);
      return;
    }
    toast.success('Project deleted');
    router.push('/projects');
  }

  return (
    <Card className="bg-card border-border">
      <CardHeader>
        <CardTitle className="text-xl">Project details</CardTitle>
        <CardDescription>
          The need and scope in the district&apos;s own words. Grant packets and the public page start from
          this text.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5 md:col-span-2">
              <Label htmlFor="project-name">Project name</Label>
              <Input
                id="project-name"
                value={form.name}
                onChange={(event) => set('name', event.target.value)}
                maxLength={200}
                required
                disabled={isLocked}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-type">Project type</Label>
              <Select
                value={form.project_type}
                onValueChange={(value) => set('project_type', value as CapitalProjectType)}
                disabled={isLocked}
              >
                <SelectTrigger id="project-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(CapitalProjectTypes).map((type) => (
                    <SelectItem key={type} value={type}>
                      {PROJECT_TYPE_LABELS[type]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-funding-path">Funding path</Label>
              <Select
                value={form.funding_path}
                onValueChange={(value) => set('funding_path', value as FundingPath)}
                disabled={isLocked}
              >
                <SelectTrigger id="project-funding-path">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(FundingPaths).map((path) => (
                    <SelectItem key={path} value={path}>
                      {FUNDING_PATH_LABELS[path]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-status">Status</Label>
              <Select
                value={form.status}
                onValueChange={(value) => set('status', value as CapitalProjectStatus)}
                disabled={isLocked}
              >
                <SelectTrigger id="project-status">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {Object.values(CapitalProjectStatuses).map((status) => (
                    <SelectItem key={status} value={status}>
                      {PROJECT_STATUS_LABELS[status]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="project-target-date">Target application date</Label>
              <Input
                id="project-target-date"
                type="date"
                value={form.target_application_date}
                onChange={(event) => set('target_application_date', event.target.value)}
                disabled={isLocked}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="project-need">Need statement</Label>
            <Textarea
              id="project-need"
              value={form.need_statement}
              onChange={(event) => set('need_statement', event.target.value)}
              placeholder="What is wrong today, who it affects, and why it cannot wait."
              className="min-h-[140px]"
              disabled={isLocked}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="project-scope">Scope summary</Label>
            <Textarea
              id="project-scope"
              value={form.scope_summary}
              onChange={(event) => set('scope_summary', event.target.value)}
              placeholder="The work this project will do, building by building."
              className="min-h-[140px]"
              disabled={isLocked}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="project-cost">Estimated total cost (dollars)</Label>
              <Input
                id="project-cost"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.estimated_total_cost}
                onChange={(event) => set('estimated_total_cost', event.target.value)}
                disabled={isLocked}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-match-amount">Local match amount (dollars)</Label>
              <Input
                id="project-match-amount"
                type="number"
                inputMode="decimal"
                min="0"
                step="0.01"
                value={form.local_match_amount}
                onChange={(event) => set('local_match_amount', event.target.value)}
                disabled={isLocked}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="project-match-source">Local match source</Label>
              <Input
                id="project-match-source"
                value={form.local_match_source}
                onChange={(event) => set('local_match_source', event.target.value)}
                placeholder="Measure B bond, developer fees"
                maxLength={500}
                disabled={isLocked}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="project-pla">Project labor agreement</Label>
              <Select
                value={form.uses_pla}
                onValueChange={(value) => set('uses_pla', value as PlaChoice)}
                disabled={isLocked}
              >
                <SelectTrigger id="project-pla">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value={PlaChoices.DISTRICT_DEFAULT}>
                    Use the district setting ({districtUsesPla ? 'Yes' : 'No'})
                  </SelectItem>
                  <SelectItem value={PlaChoices.YES}>Yes, this project uses one</SelectItem>
                  <SelectItem value={PlaChoices.NO}>No, this project does not</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="flex items-start gap-3 md:pt-7">
              <Checkbox
                id="project-hardship"
                checked={form.financial_hardship}
                onCheckedChange={(checked) => set('financial_hardship', checked === true)}
                disabled={isLocked}
                className="mt-0.5"
              />
              <Label htmlFor="project-hardship" className="font-normal leading-snug">
                The district is applying under financial hardship for this project
              </Label>
            </div>
          </div>

          {error && (
            <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          {canWrite && (
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-4">
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="ghost" className="text-destructive hover:text-destructive" disabled={isLocked}>
                    Delete project
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent className="bg-background text-foreground border border-border">
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete {saved.name}?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This removes the project, its scope and exhibit links, and any grant packets started
                      for it. The school, its buildings, photos, and documents are not changed. This cannot
                      be undone. To keep the record, set the status to Archived instead.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep project</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={handleDelete}
                      className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                    >
                      Delete project
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>

              <div className="flex items-center gap-3">
                {isDirty && !isSaving && <span className="text-sm text-muted-foreground">Unsaved changes</span>}
                <Button type="button" variant="outline" onClick={() => setForm(saved)} disabled={!isDirty || isLocked}>
                  Discard changes
                </Button>
                <Button type="submit" disabled={!isDirty || isLocked}>
                  {isSaving ? 'Saving...' : 'Save details'}
                </Button>
              </div>
            </div>
          )}
        </form>
      </CardContent>
    </Card>
  );
}
