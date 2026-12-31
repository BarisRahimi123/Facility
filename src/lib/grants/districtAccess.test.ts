import { describe, expect, it } from 'vitest';
import { resolveDistrictAccess, type DistrictAccessFacts } from './districtAccess';

function facts(overrides: Partial<DistrictAccessFacts> = {}): DistrictAccessFacts {
  return {
    profile_role: 'staff',
    membership_role: 'district_admin',
    membership_is_active: true,
    agreement_status: 'signed',
    ...overrides,
  };
}

describe('resolveDistrictAccess', () => {
  it('lets a district admin read, write, and manage district funding data', () => {
    expect(resolveDistrictAccess(facts())).toEqual({
      is_platform_admin: false,
      district_role: 'district_admin',
      can_read: true,
      can_write: true,
      can_manage_district: true,
    });
  });

  it('lets a site manager read and write but not manage district funding data', () => {
    const access = resolveDistrictAccess(facts({ membership_role: 'site_manager' }));
    expect(access).toMatchObject({ can_read: true, can_write: true, can_manage_district: false });
  });

  it.each(['maintenance_staff', 'read_only_viewer'])('keeps %s read-only', (role) => {
    const access = resolveDistrictAccess(facts({ membership_role: role }));
    expect(access).toMatchObject({ can_read: true, can_write: false, can_manage_district: false });
  });

  it('gives no access without a membership', () => {
    const access = resolveDistrictAccess(facts({ membership_role: null, membership_is_active: false }));
    expect(access).toMatchObject({ can_read: false, can_write: false, can_manage_district: false });
  });

  it('gives no access through an inactive membership', () => {
    const access = resolveDistrictAccess(facts({ membership_is_active: false }));
    expect(access).toMatchObject({ district_role: null, can_read: false, can_write: false });
  });

  it.each(['pending', 'terminated', null])('gives no access when the agreement is %s', (status) => {
    const access = resolveDistrictAccess(facts({ agreement_status: status }));
    expect(access).toMatchObject({ can_read: false, can_write: false, can_manage_district: false });
  });

  it('gives the platform admin full access without a membership', () => {
    const access = resolveDistrictAccess(
      facts({ profile_role: 'master_admin', membership_role: null, membership_is_active: false, agreement_status: 'pending' })
    );
    expect(access).toEqual({
      is_platform_admin: true,
      district_role: null,
      can_read: true,
      can_write: true,
      can_manage_district: true,
    });
  });

  it.each(['sub_admin', 'staff', 'district_approver', null])(
    'does not treat profile role %s as a platform admin',
    (role) => {
      const access = resolveDistrictAccess(
        facts({ profile_role: role, membership_role: null, membership_is_active: false })
      );
      expect(access.can_read).toBe(false);
    }
  );
});
