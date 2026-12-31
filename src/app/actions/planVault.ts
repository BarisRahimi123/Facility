'use server';

import { createHash, randomUUID } from 'crypto';
import { execFile } from 'child_process';
import { mkdtemp, readFile, readdir, rm, writeFile } from 'fs/promises';
import os from 'os';
import path from 'path';
import { promisify } from 'util';
import { PDFDocument, rgb } from 'pdf-lib';
import { assertDistrictAccess, requirePlanUser } from '@/lib/planAccess';
import { buildTilePyramid } from '@/lib/planTiles';
import { disciplineOf, sheetNumberSort } from '@/lib/sheetNumber';
import { getServiceRoleClient } from '@/lib/supabase/server';

const execFileAsync = promisify(execFile);

export interface PlanSheetCard {
  id: string;
  sheetNumber: string;
  title: string;
  discipline: string;
  revisionId: string;
  revisionLabel: string;
  isCurrent: boolean;
  thumbnailUrl: string | null;
}

export interface PlanRevisionOption {
  id: string;
  label: string;
  isCurrent: boolean;
}

export interface PlanSheetView {
  sheetId: string;
  sheetNumber: string;
  title: string;
  revisionId: string;
  revisionLabel: string;
  isCurrent: boolean;
  imageUrl: string;
  previousImageUrl: string | null;
  tileUrl: string | null;
  maxZoom: number;
  width: number;
  height: number;
  pixelsPerFoot: number | null;
  districtName: string;
  userEmail: string;
  planTier: string;
  revisions: PlanRevisionOption[];
}

function pngSize(buffer: Buffer) {
  return {
    width: buffer.readUInt32BE(16),
    height: buffer.readUInt32BE(20),
  };
}

async function signedUrl(bucket: string, objectPath: string) {
  const admin = getServiceRoleClient();
  const { data, error } = await admin.storage.from(bucket).createSignedUrl(objectPath, 60 * 15);
  if (error || !data?.signedUrl) throw new Error(error?.message || 'Could not sign plan URL');
  return data.signedUrl;
}

async function facilityDistrict(facilityId: string) {
  const admin = getServiceRoleClient();
  const { data, error } = await admin
    .from('facilities')
    .select('id, district_id')
    .eq('id', facilityId)
    .single();
  if (error || !data?.district_id) throw new Error('This school is not assigned to a district yet');
  return data.district_id as string;
}

export async function listFacilitySheets(facilityId: string): Promise<PlanSheetCard[]> {
  const user = await requirePlanUser();
  const districtId = await facilityDistrict(facilityId);
  await assertDistrictAccess(user.id, districtId);
  const admin = getServiceRoleClient();

  const { data: sheets, error } = await admin
    .from('sheets')
    .select('id, sheet_number, sheet_number_sort, title, discipline, current_revision_id')
    .eq('facility_id', facilityId)
    .order('sheet_number_sort', { ascending: true });

  if (error) throw new Error(error.message);
  if (!sheets?.length) return [];

  const revisionIds = sheets.map((sheet) => sheet.current_revision_id).filter(Boolean);
  const { data: revisions } = await admin
    .from('sheet_revisions')
    .select('id, revision_label, is_current, thumbnail_storage_path')
    .in('id', revisionIds);

  const revisionById = new Map((revisions || []).map((revision) => [revision.id, revision]));

  return Promise.all(sheets.map(async (sheet) => {
    const revision = sheet.current_revision_id ? revisionById.get(sheet.current_revision_id) : null;
    let thumbnailUrl: string | null = null;
    if (revision?.thumbnail_storage_path) {
      thumbnailUrl = await signedUrl('district-tiles', revision.thumbnail_storage_path);
    }
    return {
      id: sheet.id,
      sheetNumber: sheet.sheet_number,
      title: sheet.title,
      discipline: sheet.discipline,
      revisionId: revision?.id || '',
      revisionLabel: revision?.revision_label || '',
      isCurrent: revision?.is_current ?? true,
      thumbnailUrl,
    };
  }));
}

export async function getPlanSheetView(sheetId: string, revisionId?: string): Promise<PlanSheetView> {
  const user = await requirePlanUser();
  const admin = getServiceRoleClient();

  const { data: sheet, error } = await admin
    .from('sheets')
    .select('id, sheet_number, title, current_revision_id, district_id')
    .eq('id', sheetId)
    .single();
  if (error || !sheet) throw new Error('Sheet not found');
  await assertDistrictAccess(user.id, sheet.district_id);

  const selectedRevisionId = revisionId || sheet.current_revision_id;
  if (!selectedRevisionId) throw new Error('Sheet image not found');

  const { data: revision, error: revisionError } = await admin
    .from('sheet_revisions')
    .select('id, revision_label, is_current, thumbnail_storage_path, tile_base_path, tile_max_zoom, tile_width_px, tile_height_px, pixels_per_foot, revision_number')
    .eq('id', selectedRevisionId)
    .single();
  if (revisionError || !revision?.thumbnail_storage_path) throw new Error('Sheet image not found');

  const { data: revisions } = await admin
    .from('sheet_revisions')
    .select('id, revision_label, is_current, revision_number')
    .eq('sheet_id', sheet.id)
    .order('revision_number', { ascending: false });

  const previous = (revisions || []).find((item) => item.revision_number === revision.revision_number - 1);
  let previousImageUrl: string | null = null;
  if (previous) {
    const { data: previousRevision } = await admin
      .from('sheet_revisions')
      .select('thumbnail_storage_path')
      .eq('id', previous.id)
      .maybeSingle();
    if (previousRevision?.thumbnail_storage_path) {
      previousImageUrl = await signedUrl('district-tiles', previousRevision.thumbnail_storage_path);
    }
  }

  const { data: district } = await admin
    .from('districts')
    .select('name, plan_tier')
    .eq('id', sheet.district_id)
    .single();

  await admin.from('audit_logs').insert({
    district_id: sheet.district_id,
    actor_id: user.id,
    actor_email: user.email,
    action: 'sheet.view',
    resource_type: 'sheet',
    resource_id: sheet.id,
  });

  return {
    sheetId: sheet.id,
    sheetNumber: sheet.sheet_number,
    title: sheet.title,
    revisionId: revision.id,
    revisionLabel: revision.revision_label,
    isCurrent: revision.is_current,
    imageUrl: await signedUrl('district-tiles', revision.thumbnail_storage_path),
    previousImageUrl,
    tileUrl: revision.tile_base_path ? `/api/tiles/${revision.id}/{z}/{x}/{y}` : null,
    maxZoom: revision.tile_max_zoom || 0,
    width: revision.tile_width_px || 1,
    height: revision.tile_height_px || 1,
    pixelsPerFoot: revision.pixels_per_foot ? Number(revision.pixels_per_foot) : null,
    districtName: district?.name || 'District',
    userEmail: user.email || '',
    planTier: district?.plan_tier || 'free_pilot',
    revisions: (revisions || []).map((item) => ({
      id: item.id,
      label: item.revision_label,
      isCurrent: item.is_current,
    })),
  };
}

export async function exportWatermarkedPdf(revisionId: string) {
  const user = await requirePlanUser();
  const admin = getServiceRoleClient();
  const { data: revision, error } = await admin
    .from('sheet_revisions')
    .select('district_id, pdf_storage_path, sheet_id')
    .eq('id', revisionId)
    .single();
  if (error || !revision) throw new Error('Revision not found');
  await assertDistrictAccess(user.id, revision.district_id);

  const { data: file, error: downloadError } = await admin.storage.from('district-plans').download(revision.pdf_storage_path);
  if (downloadError || !file) throw new Error('Could not download sheet PDF');

  const { data: district } = await admin.from('districts').select('name').eq('id', revision.district_id).single();
  const pdf = await PDFDocument.load(await file.arrayBuffer());
  const stamp = `${district?.name || 'District'} • ${user.email || ''} • ${new Date().toISOString()} • CONFIDENTIAL`;
  for (const page of pdf.getPages()) {
    page.drawText(stamp, { x: 24, y: 18, size: 9, color: rgb(0.4, 0.4, 0.4), opacity: 0.7 });
  }

  await admin.from('audit_logs').insert({
    district_id: revision.district_id,
    actor_id: user.id,
    actor_email: user.email,
    action: 'sheet.download',
    resource_type: 'sheet_revision',
    resource_id: revisionId,
  });

  return {
    fileName: 'sheet-watermarked.pdf',
    base64: Buffer.from(await pdf.save()).toString('base64'),
  };
}

export async function setSheetScale(revisionId: string, pixelsPerFoot: number) {
  const user = await requirePlanUser();
  const admin = getServiceRoleClient();
  const { data: revision } = await admin.from('sheet_revisions').select('district_id').eq('id', revisionId).single();
  if (!revision) throw new Error('Revision not found');
  await assertDistrictAccess(user.id, revision.district_id);
  const { error } = await admin.from('sheet_revisions').update({ pixels_per_foot: pixelsPerFoot }).eq('id', revisionId);
  if (error) throw new Error(error.message);
  return { success: true };
}

export async function uploadPlanSet(formData: FormData) {
  const user = await requirePlanUser();
  const admin = getServiceRoleClient();

  const facilityId = String(formData.get('facility_id') || '');
  const buildingId = String(formData.get('building_id') || '') || null;
  const setName = String(formData.get('set_name') || '').trim();
  const file = formData.get('file');

  if (!facilityId || !(file instanceof File)) {
    return { error: 'Choose a PDF plan set' };
  }
  if (file.type !== 'application/pdf' && !file.name.toLowerCase().endsWith('.pdf')) {
    return { error: 'Plan sets must be PDF files' };
  }

  const { data: facility, error: facilityError } = await admin
    .from('facilities')
    .select('id, name, district_id')
    .eq('id', facilityId)
    .single();
  if (facilityError || !facility?.district_id) {
    return { error: 'This school is not assigned to a district yet' };
  }

  try {
    await assertDistrictAccess(user.id, facility.district_id);
  } catch (accessError) {
    return { error: accessError instanceof Error ? accessError.message : 'No access' };
  }

  const workDir = await mkdtemp(path.join(os.tmpdir(), 'plan-vault-'));
  const sourcePath = path.join(workDir, 'source.pdf');
  const bytes = Buffer.from(await file.arrayBuffer());
  await writeFile(sourcePath, bytes);

  const { data: job } = await admin
    .from('ingestion_jobs')
    .insert({
      district_id: facility.district_id,
      facility_id: facilityId,
      source_filename: file.name,
      provenance_source: 'district_provided',
      status: 'splitting',
      created_by: user.id,
    })
    .select('id')
    .single();

  try {
    const { stdout } = await execFileAsync('pdfinfo', [sourcePath]);
    const pageCount = Number(stdout.match(/Pages:\s+(\d+)/)?.[1] || '1');

    const pageDir = path.join(workDir, 'pages');
    await execFileAsync('mkdir', ['-p', pageDir]);
    if (pageCount === 1) {
      await writeFile(path.join(pageDir, 'page-1.pdf'), bytes);
    } else {
      await execFileAsync('pdfseparate', [sourcePath, path.join(pageDir, 'page-%d.pdf')]);
    }

    const { data: sheetSet, error: setError } = await admin
      .from('sheet_sets')
      .insert({
        district_id: facility.district_id,
        facility_id: facilityId,
        building_id: buildingId,
        name: setName || file.name.replace(/\.pdf$/i, ''),
        provenance_source: 'district_provided',
        legal_clearance_status: 'cleared',
        created_by: user.id,
      })
      .select('id')
      .single();
    if (setError || !sheetSet) throw new Error(setError?.message || 'Could not create sheet set');

    const pageFiles = (await readdir(pageDir)).filter((name) => name.endsWith('.pdf')).sort((a, b) => {
      return Number(a.match(/\d+/)?.[0] || 0) - Number(b.match(/\d+/)?.[0] || 0);
    });

    const baseName = file.name.replace(/\.pdf$/i, '');

    for (let index = 0; index < pageFiles.length; index += 1) {
      const pageNumber = index + 1;
      const pagePath = path.join(pageDir, pageFiles[index]);
      const pageBytes = await readFile(pagePath);
      const { stdout: pageText } = await execFileAsync('pdftotext', ['-layout', pagePath, '-']);
      const textSheet = pageText.match(/\b([A-Z]{1,2}\d+(?:\.\d+)?)\b/i)?.[1]?.toUpperCase();
      const fileSheet = baseName.match(/\b([A-Z]{1,2}\d+(?:\.\d+)?)\b/i)?.[1]?.toUpperCase();
      const detected = textSheet || fileSheet;
      const sheetNumber = pageFiles.length === 1 && detected
        ? detected
        : detected
          ? `${detected}-${pageNumber}`
          : `P${pageNumber}`;

      const rasterPrefix = path.join(workDir, `sheet-${pageNumber}`);
      await execFileAsync('pdftoppm', ['-png', '-r', '100', '-singlefile', pagePath, rasterPrefix]);
      const pngBytes = await readFile(`${rasterPrefix}.png`);
      const size = pngSize(pngBytes);
      const sha256 = createHash('sha256').update(pageBytes).digest('hex');

      const tileDir = path.join(workDir, `tiles-${pageNumber}`);
      const pyramid = await buildTilePyramid(`${rasterPrefix}.png`, tileDir, size.width, size.height);

      const { data: existing } = await admin
        .from('sheets')
        .select('id')
        .eq('facility_id', facilityId)
        .eq('sheet_number', sheetNumber)
        .maybeSingle();

      let sheetId = existing?.id;
      let revisionNumber = 1;
      if (sheetId) {
        const { data: current } = await admin
          .from('sheet_revisions')
          .select('revision_number')
          .eq('sheet_id', sheetId)
          .order('revision_number', { ascending: false })
          .limit(1)
          .maybeSingle();
        revisionNumber = (current?.revision_number || 1) + 1;
        await admin.from('sheet_revisions').update({ is_current: false }).eq('sheet_id', sheetId);
      } else {
        const { data: created, error: sheetError } = await admin
          .from('sheets')
          .insert({
            district_id: facility.district_id,
            facility_id: facilityId,
            building_id: buildingId,
            discipline: disciplineOf(sheetNumber),
            sheet_number: sheetNumber,
            sheet_number_sort: sheetNumberSort(sheetNumber),
            title: setName || baseName,
          })
          .select('id')
          .single();
        if (sheetError || !created) throw new Error(sheetError?.message || 'Could not create sheet');
        sheetId = created.id;
      }

      const revisionId = randomUUID();
      const buildingSegment = buildingId || 'campus';
      const pdfPath = `${facility.district_id}/${facilityId}/${buildingSegment}/${sheetId}/${revisionId}/sheet.pdf`;
      const imagePath = `${facility.district_id}/${facilityId}/${sheetId}/${revisionId}/preview.png`;
      const tileBase = `${facility.district_id}/${facilityId}/${sheetId}/${revisionId}`;

      const pdfUpload = await admin.storage.from('district-plans').upload(pdfPath, pageBytes, {
        contentType: 'application/pdf',
        upsert: false,
      });
      if (pdfUpload.error) throw new Error(pdfUpload.error.message);

      const imageUpload = await admin.storage.from('district-tiles').upload(imagePath, pngBytes, {
        contentType: 'image/png',
        upsert: false,
      });
      if (imageUpload.error) throw new Error(imageUpload.error.message);

      for (const tile of pyramid.files) {
        const tileBytes = await readFile(tile.absolutePath);
        const tileUpload = await admin.storage.from('district-tiles').upload(`${tileBase}/${tile.relativePath}`, tileBytes, {
          contentType: 'image/png',
          upsert: false,
        });
        if (tileUpload.error) throw new Error(tileUpload.error.message);
      }

      const { error: revisionError } = await admin.from('sheet_revisions').insert({
        id: revisionId,
        district_id: facility.district_id,
        sheet_id: sheetId,
        sheet_set_id: sheetSet.id,
        revision_number: revisionNumber,
        revision_label: `Rev ${revisionNumber}`,
        is_current: true,
        pdf_storage_path: pdfPath,
        thumbnail_storage_path: imagePath,
        tile_base_path: tileBase,
        tile_width_px: size.width,
        tile_height_px: size.height,
        tile_max_zoom: pyramid.maxZoom,
        render_dpi: 100,
        file_size_bytes: pageBytes.length,
        sha256_hash: sha256,
        ocr_full_text: pageText.slice(0, 20000),
        needs_ocr_review: !detected,
        provenance_source: 'district_provided',
        legal_clearance_status: 'cleared',
        uploaded_by: user.id,
      });
      if (revisionError) throw new Error(revisionError.message);

      await admin.from('sheets').update({ current_revision_id: revisionId, title: setName || baseName }).eq('id', sheetId);
    }

    if (job?.id) {
      await admin.from('ingestion_jobs').update({
        status: 'completed',
        total_pages: pageCount,
        processed_pages: pageFiles.length,
      }).eq('id', job.id);
    }

    return { success: true, pages: pageFiles.length };
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Plan upload failed';
    if (job?.id) {
      await admin.from('ingestion_jobs').update({ status: 'failed', error_message: message }).eq('id', job.id);
    }
    return { error: message };
  } finally {
    await rm(workDir, { recursive: true, force: true });
  }
}
