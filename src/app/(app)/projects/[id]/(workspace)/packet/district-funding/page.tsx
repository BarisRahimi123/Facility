import Link from 'next/link';
import { notFound } from 'next/navigation';
import { ChevronLeft } from 'lucide-react';
import { getDistrictFundingProfile } from '@/app/actions/capital-projects';
import { DistrictFundingForm } from '@/components/projects/packet/DistrictFundingForm';
import { PACKET_TEMPLATE_PARAM, packetHref } from '@/components/projects/packet/packetHrefs';
import { loadProjectContext } from '@/lib/grants/projectWorkspace';
import { isGrantTemplateKey } from '@/lib/grants/templates';

interface DistrictFundingPageProps {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}

// District funding profile: the Proposition 2 sliding-scale inputs on the
// district record. Read by every project in the district; changed only by a
// district admin.
export default async function DistrictFundingPage({ params, searchParams }: DistrictFundingPageProps) {
  const { id } = await params;
  const context = await loadProjectContext(id);
  if (!context) notFound();

  const requestedTemplate = (await searchParams)[PACKET_TEMPLATE_PARAM];
  const templateKey = isGrantTemplateKey(requestedTemplate) ? requestedTemplate : null;
  const profile = await getDistrictFundingProfile(context.project.district_id);

  return (
    <div className="space-y-6">
      <Link
        href={packetHref(context.project.id, templateKey)}
        className="inline-flex items-center gap-1 text-sm font-medium text-primary underline-offset-4 hover:underline"
      >
        <ChevronLeft aria-hidden="true" className="h-4 w-4" />
        Back to the grant packet
      </Link>

      {profile.ok ? (
        <DistrictFundingForm
          profile={profile.data}
          canManage={context.can_manage_district && profile.data.can_manage}
          projectType={context.project.project_type}
        />
      ) : (
        <p role="alert" className="rounded-md border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          The district funding profile could not be loaded. {profile.error}
        </p>
      )}
    </div>
  );
}
