'use client';

import { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { updateBuilding } from '@/app/actions/buildings';
import { updateBuildingGrantData } from '@/app/actions/statutory-fields';
import { BuildingGrantDataFields } from '@/components/grants/BuildingGrantDataFields';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/components/ui/use-toast';
import {
  changedFields,
  buildingGrantFormFromRow,
  buildingGrantInputFromForm,
  type BuildingGrantForm,
} from '@/lib/grants/statutorySchemas';

interface EditBuildingModalProps {
  building: any;
  isOpen: boolean;
  onClose: () => void;
  /** Open scrolled to the grant and master-plan section, for links from a capital project. */
  focusGrantData?: boolean;
}

const buildingTypes = [
  'office',
  'residential',
  'commercial',
  'industrial',
  'educational',
  'healthcare',
  'retail',
  'warehouse',
  'mixed_use',
  'other'
];

const inputClass = 'bg-input border-border text-foreground placeholder:text-muted-foreground';

export default function EditBuildingModal({ building, isOpen, onClose, focusGrantData = false }: EditBuildingModalProps) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();
  const { toast } = useToast();

  // Form state
  const [name, setName] = useState('');
  const [buildingNumber, setBuildingNumber] = useState('');
  const [buildingType, setBuildingType] = useState('');
  const [squareFootage, setSquareFootage] = useState('');
  const [constructionDate, setConstructionDate] = useState('');
  const [yearBuilt, setYearBuilt] = useState('');
  const [notes, setNotes] = useState('');
  const [initialGrantForm, setInitialGrantForm] = useState<BuildingGrantForm>(() => buildingGrantFormFromRow({}));
  const [grantForm, setGrantForm] = useState<BuildingGrantForm>(initialGrantForm);
  const [grantError, setGrantError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const grantSectionRef = useRef<HTMLDivElement>(null);

  // Initialize form values when building changes
  useEffect(() => {
    if (building) {
      setName(building.name || '');
      setBuildingNumber(building.building_number || '');
      setBuildingType(building.building_type || '');
      setSquareFootage(building.square_footage?.toString() || '');
      setConstructionDate(building.construction_date || '');
      setYearBuilt(building.year_built?.toString() || '');
      setNotes(building.notes || '');
      const nextGrantForm = buildingGrantFormFromRow(building);
      setInitialGrantForm(nextGrantForm);
      setGrantForm(nextGrantForm);
      setGrantError(null);
      setSaveError(null);
    }
  }, [building]);

  useEffect(() => {
    if (!isOpen || !focusGrantData) return;
    // The dialog content mounts in a portal after the open animation starts.
    const timer = window.setTimeout(() => {
      grantSectionRef.current?.scrollIntoView({ block: 'start' });
    }, 50);
    return () => window.clearTimeout(timer);
  }, [isOpen, focusGrantData]);

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setLoading(true);
    setGrantError(null);
    setSaveError(null);

    try {
      const formData = new FormData();
      formData.append('name', name);
      formData.append('building_number', buildingNumber);
      formData.append('building_type', buildingType);
      formData.append('square_footage', squareFootage);
      formData.append('construction_date', constructionDate);
      formData.append('year_built', yearBuilt);
      formData.append('notes', notes);

      await updateBuilding(building.id, formData);

      // Grant and master-plan data has its own district-checked action. Only the
      // fields that changed are sent.
      const grantChanges = changedFields(
        buildingGrantInputFromForm(initialGrantForm),
        buildingGrantInputFromForm(grantForm)
      );
      if (Object.keys(grantChanges).length > 0) {
        const grantResult = await updateBuildingGrantData(building.id, grantChanges);
        if (!grantResult.ok) {
          setGrantError(grantResult.error);
          grantSectionRef.current?.scrollIntoView({ block: 'start' });
          router.refresh();
          return;
        }
      }

      toast({
        title: 'Building updated',
        description: 'The building has been updated successfully.',
        variant: 'success',
      });

      onClose();
      router.refresh();
    } catch (error) {
      console.error('Error updating building:', error);
      setSaveError(error instanceof Error ? error.message : 'An unknown error occurred');
      toast({
        title: 'Failed to update building',
        description: error instanceof Error ? error.message : 'An unknown error occurred',
        variant: 'destructive',
      });
    } finally {
      setLoading(false);
    }
  }

  if (!building) return null;

  // Buildings created elsewhere can carry a type outside this list. Keep the
  // stored value selectable so the form can still be saved.
  const storedType = typeof building.building_type === 'string' ? building.building_type : '';
  const typeOptions = storedType && !buildingTypes.includes(storedType) ? [storedType, ...buildingTypes] : buildingTypes;

  return (
    <Dialog open={isOpen} onOpenChange={(open) => { if (!open) onClose(); }}>
      <DialogContent className="sm:max-w-[640px] bg-background text-foreground border border-border max-h-[85vh] overflow-y-auto">
        <form onSubmit={handleSubmit}>
          <DialogHeader>
            <DialogTitle className="text-foreground">Edit Building</DialogTitle>
            <DialogDescription className="text-muted-foreground">
              Update the details for this building.
            </DialogDescription>
          </DialogHeader>

          <div className="grid gap-4 py-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="name" className="text-foreground mb-2 block">
                  Building Name *
                </Label>
                <Input
                  id="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g., Main Building"
                  className={inputClass}
                  required
                />
              </div>

              <div>
                <Label htmlFor="buildingNumber" className="text-foreground mb-2 block">
                  Building Number
                </Label>
                <Input
                  id="buildingNumber"
                  value={buildingNumber}
                  onChange={(e) => setBuildingNumber(e.target.value)}
                  placeholder="e.g., 1A, B-200"
                  className={inputClass}
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="buildingType" className="text-foreground mb-2 block">
                  Building Type *
                </Label>
                <Select value={buildingType} onValueChange={setBuildingType} required>
                  <SelectTrigger id="buildingType" className="bg-input border-border text-foreground">
                    <SelectValue placeholder="Select building type" />
                  </SelectTrigger>
                  <SelectContent className="bg-popover border-border">
                    {typeOptions.map((type) => (
                      <SelectItem key={type} value={type}>
                        {type.replace('_', ' ').charAt(0).toUpperCase() + type.replace('_', ' ').slice(1)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div>
                <Label htmlFor="squareFootage" className="text-foreground mb-2 block">
                  Square Footage *
                </Label>
                <Input
                  id="squareFootage"
                  type="number"
                  value={squareFootage}
                  onChange={(e) => setSquareFootage(e.target.value)}
                  placeholder="e.g., 5000"
                  className={inputClass}
                  required
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <Label htmlFor="constructionDate" className="text-foreground mb-2 block">
                  Construction Date
                </Label>
                <Input
                  id="constructionDate"
                  type="date"
                  value={constructionDate}
                  onChange={(e) => setConstructionDate(e.target.value)}
                  className={inputClass}
                />
              </div>

              <div>
                <Label htmlFor="yearBuilt" className="text-foreground mb-2 block">
                  Year Built
                </Label>
                <Input
                  id="yearBuilt"
                  type="number"
                  value={yearBuilt}
                  onChange={(e) => setYearBuilt(e.target.value)}
                  placeholder="e.g., 2010"
                  min="1800"
                  max={new Date().getFullYear()}
                  className={inputClass}
                />
              </div>
            </div>

            <div>
              <Label htmlFor="notes" className="text-foreground mb-2 block">
                Notes
              </Label>
              <Textarea
                id="notes"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Additional notes about the building..."
                className={`${inputClass} min-h-[80px]`}
              />
            </div>

            <div ref={grantSectionRef} className="space-y-4 border-t border-border pt-4 scroll-mt-4">
              <div>
                <h3 className="text-base font-semibold text-foreground">Grant and Master-Plan Data</h3>
                <p className="text-sm text-muted-foreground">
                  Used by capital projects and grant packets. Leave a field blank if it has not been recorded.
                </p>
              </div>

              <BuildingGrantDataFields value={grantForm} onChange={setGrantForm} disabled={loading} />

              {grantError && (
                <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
                  Grant and master-plan data was not saved: {grantError}
                </p>
              )}
            </div>
          </div>

          {saveError && (
            <p role="alert" className="mb-4 rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
              The building was not saved: {saveError}
            </p>
          )}

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={loading}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? 'Updating...' : 'Update Building'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
