import { createServerSupabaseClient, getServiceRoleClient } from '@/lib/supabase/server';
import { resolveDistrictAccess, type DistrictAccess } from './districtAccess';

export async function requireGrantUser() {
  const supabase = await createServerSupabaseClient();
  const {
    data: { user },
    error,
  } = await supabase.auth.getUser();
  if (error || !user) throw new Error('Sign in to work on capital projects');
  return user;
}

export async function getDistrictAccess(userId: string, districtId: string): Promise<DistrictAccess> {
  const admin = getServiceRoleClient();

  const [{ data: profile }, { data: membership }, { data: district }] = await Promise.all([
    admin.from('users').select('role').eq('id', userId).maybeSingle(),
    admin
      .from('district_memberships')
      .select('role, is_active')
      .eq('user_id', userId)
      .eq('district_id', districtId)
      .maybeSingle(),
    admin.from('districts').select('agreement_status').eq('id', districtId).maybeSingle(),
  ]);

  return resolveDistrictAccess({
    profile_role: profile?.role ?? null,
    membership_role: membership?.role ?? null,
    membership_is_active: membership?.is_active === true,
    agreement_status: district?.agreement_status ?? null,
  });
}

export async function assertDistrictRead(userId: string, districtId: string): Promise<DistrictAccess> {
  const access = await getDistrictAccess(userId, districtId);
  if (!access.can_read) throw new Error('You do not have access to this district');
  return access;
}

export async function assertDistrictWrite(userId: string, districtId: string): Promise<DistrictAccess> {
  const access = await getDistrictAccess(userId, districtId);
  if (!access.can_write) {
    throw new Error('Only district admins and site managers can change capital projects');
  }
  return access;
}

export async function assertDistrictManage(userId: string, districtId: string): Promise<DistrictAccess> {
  const access = await getDistrictAccess(userId, districtId);
  if (!access.can_manage_district) {
    throw new Error('Only district admins can change district funding data');
  }
  return access;
}

/** Districts where the caller may create or change capital projects. */
export async function listWritableDistrictIds(userId: string): Promise<'all' | string[]> {
  const admin = getServiceRoleClient();
  const [{ data: profile }, { data: memberships }] = await Promise.all([
    admin.from('users').select('role').eq('id', userId).maybeSingle(),
    admin
      .from('district_memberships')
      .select('district_id, role, is_active, districts(agreement_status)')
      .eq('user_id', userId),
  ]);
  if (profile?.role === 'master_admin') return 'all';

  return (memberships ?? [])
    .filter((membership) => {
      const district = membership.districts as
        | { agreement_status?: string }
        | { agreement_status?: string }[]
        | null;
      const agreementStatus = Array.isArray(district)
        ? district[0]?.agreement_status
        : district?.agreement_status;
      return resolveDistrictAccess({
        profile_role: profile?.role ?? null,
        membership_role: membership.role ?? null,
        membership_is_active: membership.is_active === true,
        agreement_status: agreementStatus ?? null,
      }).can_write;
    })
    .map((membership) => membership.district_id as string);
}
