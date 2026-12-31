import { createServerSupabaseClient, getServiceRoleClient } from '@/lib/supabase/server';

export async function requirePlanUser() {
  const supabase = await createServerSupabaseClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Sign in to view plans');
  return user;
}

export async function assertDistrictAccess(userId: string, districtId: string) {
  const admin = getServiceRoleClient();
  const { data: profile } = await admin
    .from('users')
    .select('role')
    .eq('id', userId)
    .maybeSingle();

  if (profile?.role === 'master_admin') return;

  const { data: membership } = await admin
    .from('district_memberships')
    .select('id')
    .eq('user_id', userId)
    .eq('district_id', districtId)
    .eq('is_active', true)
    .maybeSingle();

  const { data: district } = await admin
    .from('districts')
    .select('agreement_status')
    .eq('id', districtId)
    .maybeSingle();

  if (!membership || district?.agreement_status !== 'signed') {
    throw new Error('You do not have access to this district');
  }
}

export async function listAccessibleDistrictIds(userId: string): Promise<'all' | string[]> {
  const admin = getServiceRoleClient();
  const { data: profile } = await admin
    .from('users')
    .select('role')
    .eq('id', userId)
    .maybeSingle();

  if (profile?.role === 'master_admin') return 'all';

  const { data: memberships } = await admin
    .from('district_memberships')
    .select('district_id, districts(agreement_status)')
    .eq('user_id', userId)
    .eq('is_active', true);

  return (memberships || [])
    .filter((membership) => {
      const district = membership.districts as { agreement_status?: string } | { agreement_status?: string }[] | null;
      const status = Array.isArray(district) ? district[0]?.agreement_status : district?.agreement_status;
      return status === 'signed';
    })
    .map((membership) => membership.district_id as string);
}

export async function assertFacilityAccess(userId: string, facilityId: string) {
  const admin = getServiceRoleClient();
  const { data: facility } = await admin
    .from('facilities')
    .select('district_id')
    .eq('id', facilityId)
    .maybeSingle();

  if (!facility?.district_id) throw new Error('You do not have access to this facility');
  await assertDistrictAccess(userId, facility.district_id);
}

export async function creatorDistrictId(userId: string) {
  const access = await listAccessibleDistrictIds(userId);
  if (access === 'all') {
    const admin = getServiceRoleClient();
    const { data } = await admin.from('districts').select('id').eq('agreement_status', 'signed').limit(1).maybeSingle();
    return data?.id ?? null;
  }
  return access[0] ?? null;
}
