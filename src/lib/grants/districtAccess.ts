import { GRANT_WRITE_ROLES } from '@/types/grants';

// Mirrors the SQL helpers used by the grant table policies:
// is_platform_admin(), user_active_district_ids(), user_has_district_role().

export interface DistrictAccessFacts {
  /** `public.users.role` of the caller. */
  profile_role: string | null;
  /** `district_memberships.role` for this district, if a membership row exists. */
  membership_role: string | null;
  membership_is_active: boolean;
  /** `districts.agreement_status`. */
  agreement_status: string | null;
}

export interface DistrictAccess {
  is_platform_admin: boolean;
  district_role: string | null;
  /** Active member of a district with a signed agreement, or platform admin. */
  can_read: boolean;
  /** district_admin or site_manager, or platform admin. */
  can_write: boolean;
  /** district_admin or platform admin. Used for district-level funding data. */
  can_manage_district: boolean;
}

export function resolveDistrictAccess(facts: DistrictAccessFacts): DistrictAccess {
  const isPlatformAdmin = facts.profile_role === 'master_admin';
  const isActiveMember =
    facts.membership_role !== null && facts.membership_is_active && facts.agreement_status === 'signed';
  const districtRole = isActiveMember ? facts.membership_role : null;
  const hasWriteRole = districtRole !== null && (GRANT_WRITE_ROLES as readonly string[]).includes(districtRole);

  return {
    is_platform_admin: isPlatformAdmin,
    district_role: districtRole,
    can_read: isPlatformAdmin || isActiveMember,
    can_write: isPlatformAdmin || hasWriteRole,
    can_manage_district: isPlatformAdmin || districtRole === 'district_admin',
  };
}
