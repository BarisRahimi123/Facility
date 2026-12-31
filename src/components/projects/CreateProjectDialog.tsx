'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import { createCapitalProject } from '@/app/actions/capital-projects';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { FUNDING_PATH_LABELS, PROJECT_TYPE_LABELS } from '@/lib/grants/labels';
import {
  CapitalProjectTypes,
  FundingPaths,
  type CapitalProjectType,
  type FundingPath,
} from '@/types/grants';
import { projectHref } from './sections';

export interface ProjectFacilityChoice {
  id: string;
  name: string;
  district_name?: string | null;
}

interface CreateProjectDialogProps {
  /** Schools the caller may create a project for. Ignored when `fixedFacility` is set. */
  facilities?: ProjectFacilityChoice[];
  /** Create-from-facility flow: the school is already chosen. */
  fixedFacility?: ProjectFacilityChoice;
  triggerLabel?: string;
}

export function CreateProjectDialog({
  facilities = [],
  fixedFacility,
  triggerLabel = 'New project',
}: CreateProjectDialogProps) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [facilityId, setFacilityId] = useState(fixedFacility?.id ?? (facilities.length === 1 ? facilities[0].id : ''));
  const [name, setName] = useState('');
  const [projectType, setProjectType] = useState<CapitalProjectType>(CapitalProjectTypes.MODERNIZATION);
  const [fundingPath, setFundingPath] = useState<FundingPath>(FundingPaths.GRANT);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!facilityId) {
      setError('Choose the school this project is for.');
      return;
    }
    setIsSaving(true);
    setError(null);

    const result = await createCapitalProject({
      facility_id: facilityId,
      name,
      project_type: projectType,
      funding_path: fundingPath,
    });

    if (!result.ok) {
      setError(result.error);
      setIsSaving(false);
      return;
    }

    toast.success('Project created');
    router.push(projectHref(result.data.id));
  }

  return (
    <Dialog open={isOpen} onOpenChange={(open) => !isSaving && setIsOpen(open)}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="mr-2 h-4 w-4" aria-hidden="true" />
          {triggerLabel}
        </Button>
      </DialogTrigger>
      <DialogContent className="bg-background text-foreground border border-border sm:max-w-lg">
        <form onSubmit={handleSubmit} className="space-y-5">
          <DialogHeader>
            <DialogTitle>New capital project</DialogTitle>
            <DialogDescription>
              {fixedFacility
                ? `Starts a project for ${fixedFacility.name}. You add the need, scope, and evidence next.`
                : 'Starts a project for one school. You add the need, scope, and evidence next.'}
            </DialogDescription>
          </DialogHeader>

          {!fixedFacility && (
            <div className="space-y-1.5">
              <Label htmlFor="new-project-facility">School</Label>
              <Select value={facilityId} onValueChange={setFacilityId} disabled={isSaving}>
                <SelectTrigger id="new-project-facility">
                  <SelectValue placeholder="Choose a school" />
                </SelectTrigger>
                <SelectContent className="max-h-[300px] overflow-y-auto">
                  {facilities.map((facility) => (
                    <SelectItem key={facility.id} value={facility.id}>
                      {facility.district_name ? `${facility.name} (${facility.district_name})` : facility.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="new-project-name">Project name</Label>
            <Input
              id="new-project-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Example: Roof and HVAC modernization"
              maxLength={200}
              required
              disabled={isSaving}
            />
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="new-project-type">Project type</Label>
              <Select
                value={projectType}
                onValueChange={(value) => setProjectType(value as CapitalProjectType)}
                disabled={isSaving}
              >
                <SelectTrigger id="new-project-type">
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
              <Label htmlFor="new-project-funding">Funding path</Label>
              <Select
                value={fundingPath}
                onValueChange={(value) => setFundingPath(value as FundingPath)}
                disabled={isSaving}
              >
                <SelectTrigger id="new-project-funding">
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
          </div>

          {error && (
            <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              {error}
            </p>
          )}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setIsOpen(false)} disabled={isSaving}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSaving}>
              {isSaving ? 'Creating...' : 'Create project'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
