import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { config } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

config({ path: '.env.local' });

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

const districtA = '11111111-1111-4111-8111-111111111111';
const districtB = '22222222-2222-4222-8222-222222222222';
const facilityB = '33333333-3333-4333-8333-333333333333';
const buildingB = '44444444-4444-4444-8444-444444444444';
const roomB = '55555555-5555-4555-8555-555555555555';
const sheetB = '66666666-6666-4666-8666-666666666666';
const password = 'isolation-test-pass';
const emailA = 'district-a-isolation@example.com';
const emailB = 'district-b-isolation@example.com';

function requireEnv() {
  if (!url || !anonKey || !serviceKey) {
    throw new Error('Local Supabase env vars are required for the isolation test');
  }
}

async function createDistrictUser(admin: SupabaseClient, email: string, districtId: string) {
  const created = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  if (created.error || !created.data.user) {
    throw new Error(created.error?.message || `Could not create ${email}`);
  }

  const userId = created.data.user.id;
  const { error: profileError } = await admin.from('users').upsert({
    id: userId,
    email,
    role: 'staff',
    full_name: email,
  });
  if (profileError) throw new Error(profileError.message);

  const { error: membershipError } = await admin.from('district_memberships').upsert({
    district_id: districtId,
    user_id: userId,
    role: 'district_admin',
    is_active: true,
  });
  if (membershipError) throw new Error(membershipError.message);
  return userId;
}

async function signIn(email: string) {
  const client = createClient(url!, anonKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await client.auth.signInWithPassword({ email, password });
  if (error) throw new Error(error.message);
  return client;
}

describe('district isolation', () => {
  const admin = (() => {
    requireEnv();
    return createClient(url!, serviceKey!, { auth: { persistSession: false, autoRefreshToken: false } });
  })();
  const createdUserIds: string[] = [];

  beforeAll(async () => {
    requireEnv();

    await admin.from('districts').upsert({
      id: districtB,
      name: 'Isolation District B',
      slug: 'isolation-district-b',
      agreement_status: 'signed',
    });

    await admin.from('facilities').upsert({
      id: facilityB,
      name: 'District B School',
      district_id: districtB,
      is_public: false,
      status: 'active',
    });

    await admin.from('buildings').upsert({
      id: buildingB,
      facility_id: facilityB,
      district_id: districtB,
      name: 'District B Building',
    });

    await admin.from('rooms').upsert({
      id: roomB,
      building_id: buildingB,
      room_number: 'B101',
      room_function: 'Classroom',
      square_footage: 800,
    });

    await admin.from('sheets').upsert({
      id: sheetB,
      district_id: districtB,
      facility_id: facilityB,
      sheet_number: 'B1.01',
      sheet_number_sort: 'B0001.01',
      title: 'District B Sheet',
      discipline: 'A',
    });

    createdUserIds.push(await createDistrictUser(admin, emailA, districtA));
    createdUserIds.push(await createDistrictUser(admin, emailB, districtB));
  });

  afterAll(async () => {
    await admin.from('sheets').delete().eq('id', sheetB);
    await admin.from('rooms').delete().eq('id', roomB);
    await admin.from('buildings').delete().eq('id', buildingB);
    await admin.from('facilities').delete().eq('id', facilityB);
    await admin.from('district_memberships').delete().eq('district_id', districtB);
    await admin.from('districts').delete().eq('id', districtB);
    for (const userId of createdUserIds) {
      await admin.from('users').delete().eq('id', userId);
      await admin.auth.admin.deleteUser(userId);
    }
  });

  it('lets district A read its own facilities and blocks district B rows', async () => {
    const client = await signIn(emailA);

    const ownFacilities = await client.from('facilities').select('id').eq('district_id', districtA);
    expect(ownFacilities.error).toBeNull();
    expect((ownFacilities.data || []).length).toBeGreaterThan(0);

    const foreignFacilities = await client.from('facilities').select('id').eq('id', facilityB);
    expect(foreignFacilities.data || []).toEqual([]);

    const foreignBuildings = await client.from('buildings').select('id').eq('id', buildingB);
    expect(foreignBuildings.data || []).toEqual([]);

    const foreignRooms = await client.from('rooms').select('id').eq('id', roomB);
    expect(foreignRooms.data || []).toEqual([]);

    const foreignSheets = await client.from('sheets').select('id').eq('id', sheetB);
    expect(foreignSheets.data || []).toEqual([]);

    const foreignUsers = await client.from('users').select('id, email').eq('email', emailB);
    expect(foreignUsers.data || []).toEqual([]);
  });

  it('lets district B read its own school and sheet', async () => {
    const client = await signIn(emailB);

    const facilities = await client.from('facilities').select('id').eq('id', facilityB);
    expect(facilities.data).toEqual([{ id: facilityB }]);

    const sheets = await client.from('sheets').select('id').eq('id', sheetB);
    expect(sheets.data).toEqual([{ id: sheetB }]);
  });
});
