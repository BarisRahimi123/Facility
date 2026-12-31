'use server';

import { createHash, randomBytes } from 'crypto';
import { assertDistrictAccess, requirePlanUser } from '@/lib/planAccess';
import { getServiceRoleClient } from '@/lib/supabase/server';

export interface SheetMarkup {
  id: string;
  markupType: string;
  geometry: { points: { x: number; y: number }[]; text?: string };
  visibility: string;
  label: string | null;
  measuredValue: number | null;
  measuredUnit: string | null;
}

export interface SheetPin {
  id: string;
  x: number;
  y: number;
  title: string;
  status: string;
}

async function sheetDistrict(sheetId: string) {
  const admin = getServiceRoleClient();
  const { data, error } = await admin.from('sheets').select('id, district_id, facility_id').eq('id', sheetId).single();
  if (error || !data) throw new Error('Sheet not found');
  return data;
}

export async function listSheetMarkups(sheetId: string): Promise<SheetMarkup[]> {
  const user = await requirePlanUser();
  const sheet = await sheetDistrict(sheetId);
  await assertDistrictAccess(user.id, sheet.district_id);
  const admin = getServiceRoleClient();
  const { data, error } = await admin
    .from('sheet_markups')
    .select('id, markup_type, geometry, visibility, label, measured_value, measured_unit, created_by')
    .eq('sheet_id', sheetId);
  if (error) throw new Error(error.message);
  return (data || [])
    .filter((row) => row.visibility === 'public' || row.created_by === user.id)
    .map((row) => ({
      id: row.id,
      markupType: row.markup_type,
      geometry: row.geometry,
      visibility: row.visibility,
      label: row.label,
      measuredValue: row.measured_value ? Number(row.measured_value) : null,
      measuredUnit: row.measured_unit,
    }));
}

export async function saveSheetMarkup(input: {
  sheetId: string;
  revisionId: string;
  markupType: string;
  geometry: { points: { x: number; y: number }[]; text?: string };
  visibility: 'public' | 'private';
  label?: string;
  measuredValue?: number;
  measuredUnit?: string;
}) {
  const user = await requirePlanUser();
  const sheet = await sheetDistrict(input.sheetId);
  await assertDistrictAccess(user.id, sheet.district_id);
  const admin = getServiceRoleClient();
  const { error } = await admin.from('sheet_markups').insert({
    district_id: sheet.district_id,
    sheet_id: input.sheetId,
    created_on_revision_id: input.revisionId,
    markup_type: input.markupType,
    geometry: input.geometry,
    visibility: input.visibility,
    label: input.label || null,
    measured_value: input.measuredValue ?? null,
    measured_unit: input.measuredUnit || null,
    created_by: user.id,
  });
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function listSheetPins(sheetId: string): Promise<SheetPin[]> {
  const user = await requirePlanUser();
  const sheet = await sheetDistrict(sheetId);
  await assertDistrictAccess(user.id, sheet.district_id);
  const admin = getServiceRoleClient();
  const { data, error } = await admin.from('sheet_pins').select('id, x_norm, y_norm, title, status').eq('sheet_id', sheetId);
  if (error) throw new Error(error.message);
  return (data || []).map((row) => ({
    id: row.id,
    x: Number(row.x_norm),
    y: Number(row.y_norm),
    title: row.title,
    status: row.status,
  }));
}

export async function createSheetPin(input: { sheetId: string; x: number; y: number; title: string }) {
  const user = await requirePlanUser();
  const sheet = await sheetDistrict(input.sheetId);
  await assertDistrictAccess(user.id, sheet.district_id);
  const admin = getServiceRoleClient();

  const { data: task } = await admin
    .from('maintenance_tasks')
    .insert({
      title: input.title,
      description: 'Created from a plan sheet pin',
      status: 'pending',
      priority: 'medium',
      facility_id: sheet.facility_id,
    })
    .select('id')
    .maybeSingle();

  const { error } = await admin.from('sheet_pins').insert({
    district_id: sheet.district_id,
    sheet_id: input.sheetId,
    pin_type: 'maintenance_task',
    x_norm: input.x,
    y_norm: input.y,
    title: input.title,
    linked_maintenance_id: task?.id || null,
    created_by: user.id,
  });
  if (error) throw new Error(error.message);

  const { count } = await admin.from('sheet_pins').select('id', { count: 'exact', head: true }).eq('sheet_id', input.sheetId);
  await admin.from('sheets').update({ active_pin_count: count || 0 }).eq('id', input.sheetId);
  return { success: true };
}

export async function createSheetShareLink(sheetId: string) {
  const user = await requirePlanUser();
  const sheet = await sheetDistrict(sheetId);
  await assertDistrictAccess(user.id, sheet.district_id);
  const admin = getServiceRoleClient();
  const { data: district } = await admin.from('districts').select('plan_tier').eq('id', sheet.district_id).single();
  if (district?.plan_tier === 'free_pilot') {
    return { error: 'Share links are locked on the free pilot plan' };
  }

  const token = randomBytes(24).toString('hex');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await admin.from('share_links').insert({
    district_id: sheet.district_id,
    token_hash: tokenHash,
    scope_type: 'sheet',
    scope_ids: [sheetId],
    expires_at: expiresAt,
    created_by: user.id,
  });
  if (error) throw new Error(error.message);
  return { url: `/share/${token}`, expiresAt };
}

export async function getFacilityPlanGap(facilityId: string) {
  const user = await requirePlanUser();
  const admin = getServiceRoleClient();
  const { data: facility } = await admin.from('facilities').select('district_id, name').eq('id', facilityId).single();
  if (!facility?.district_id) return { counts: {}, missing: ['A', 'S', 'M', 'E', 'P'], requested: false };
  await assertDistrictAccess(user.id, facility.district_id);

  const { data: sheets } = await admin.from('sheets').select('discipline').eq('facility_id', facilityId);
  const counts: Record<string, number> = {};
  for (const sheet of sheets || []) {
    counts[sheet.discipline] = (counts[sheet.discipline] || 0) + 1;
  }
  const missing = ['A', 'S', 'M', 'E', 'P'].filter((discipline) => !counts[discipline]);
  return { counts, missing, facilityName: facility.name as string };
}

export async function requestFacilityScan(facilityId: string) {
  const user = await requirePlanUser();
  const admin = getServiceRoleClient();
  const { data: facility } = await admin.from('facilities').select('district_id').eq('id', facilityId).single();
  if (!facility?.district_id) throw new Error('Facility is not in a district');
  await assertDistrictAccess(user.id, facility.district_id);
  const { error } = await admin.from('plansrow_requests').insert({
    district_id: facility.district_id,
    facility_id: facilityId,
    service_type: 'lidar_scan',
    trigger_context: 'missing_discipline_gap_card',
    requested_by: user.id,
  });
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function getAgreementGate() {
  const user = await requirePlanUser();
  const admin = getServiceRoleClient();
  const { data: profile } = await admin.from('users').select('role, email, full_name').eq('id', user.id).maybeSingle();
  if (profile?.role === 'master_admin') return { required: false };

  const { data: membership } = await admin
    .from('district_memberships')
    .select('district_id, role, districts(name, agreement_status)')
    .eq('user_id', user.id)
    .eq('is_active', true)
    .maybeSingle();

  const district = membership?.districts as { name: string; agreement_status: string } | null;
  if (!membership || district?.agreement_status === 'signed') return { required: false };
  return {
    required: true,
    districtId: membership.district_id as string,
    districtName: district?.name || 'District',
    email: profile?.email || user.email || '',
    name: profile?.full_name || '',
  };
}

export async function signDistrictAgreement(formData: FormData) {
  const user = await requirePlanUser();
  const admin = getServiceRoleClient();
  const districtId = String(formData.get('district_id') || '');
  const signerName = String(formData.get('signer_name') || '').trim();
  const signerTitle = String(formData.get('signer_title') || '').trim();
  if (!districtId || !signerName || !signerTitle) return { error: 'Name and title are required' };

  const { data: membership } = await admin
    .from('district_memberships')
    .select('role')
    .eq('user_id', user.id)
    .eq('district_id', districtId)
    .eq('is_active', true)
    .maybeSingle();
  if (!membership || !['district_admin', 'site_manager'].includes(membership.role)) {
    return { error: 'Only a district admin can sign the agreement' };
  }

  const { error: agreementError } = await admin.from('district_data_agreements').insert({
    district_id: districtId,
    agreement_version: '2026-12',
    signer_name: signerName,
    signer_title: signerTitle,
    signer_email: user.email || '',
  });
  if (agreementError) return { error: agreementError.message };

  const { error: districtError } = await admin
    .from('districts')
    .update({ agreement_status: 'signed', agreement_signed_at: new Date().toISOString() })
    .eq('id', districtId);
  if (districtError) return { error: districtError.message };
  return { success: true };
}
