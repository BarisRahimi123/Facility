import { redirect } from 'next/navigation';
import { getAgreementGate, signDistrictAgreement } from '@/app/actions/planTools';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

export default async function AgreementPage() {
  const gate = await getAgreementGate();
  if (!gate.required) redirect('/facilities');

  async function submit(formData: FormData) {
    'use server';
    const result = await signDistrictAgreement(formData);
    if (!result.error) redirect('/facilities');
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-xl flex-col justify-center gap-6 bg-background px-6 text-foreground">
      <div>
        <h1 className="text-2xl font-semibold">District data agreement</h1>
        <p className="mt-2 text-muted-foreground">
          {gate.districtName} must sign the data authorization agreement before plan sheets can be opened.
        </p>
      </div>
      <form action={submit} className="space-y-4 rounded-lg border border-border bg-card p-6">
        <input type="hidden" name="district_id" value={gate.districtId} />
        <div className="space-y-2">
          <Label htmlFor="signer_name">Signer name</Label>
          <Input id="signer_name" name="signer_name" defaultValue={gate.name} required />
        </div>
        <div className="space-y-2">
          <Label htmlFor="signer_title">Title</Label>
          <Input id="signer_title" name="signer_title" required />
        </div>
        <Button type="submit">Sign agreement</Button>
      </form>
    </main>
  );
}
