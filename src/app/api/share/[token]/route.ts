import { createHash } from 'crypto';
import { NextResponse } from 'next/server';
import { getServiceRoleClient } from '@/lib/supabase/server';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> }
) {
  const { token } = await params;
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const admin = getServiceRoleClient();
  const { data: link } = await admin
    .from('share_links')
    .select('scope_ids, expires_at, revoked_at, allow_download')
    .eq('token_hash', tokenHash)
    .maybeSingle();

  if (!link || link.revoked_at || new Date(link.expires_at).getTime() < Date.now()) {
    return NextResponse.json({ error: 'Share link is invalid or expired' }, { status: 403 });
  }

  const sheetId = link.scope_ids[0];
  const { data: sheet } = await admin
    .from('sheets')
    .select('sheet_number, title, current_revision_id')
    .eq('id', sheetId)
    .maybeSingle();
  if (!sheet?.current_revision_id) {
    return NextResponse.json({ error: 'Sheet not found' }, { status: 404 });
  }

  const { data: revision } = await admin
    .from('sheet_revisions')
    .select('thumbnail_storage_path, tile_width_px, tile_height_px')
    .eq('id', sheet.current_revision_id)
    .maybeSingle();
  if (!revision?.thumbnail_storage_path) {
    return NextResponse.json({ error: 'Sheet image not found' }, { status: 404 });
  }

  const { data: signed } = await admin.storage
    .from('district-tiles')
    .createSignedUrl(revision.thumbnail_storage_path, 60 * 15);

  return NextResponse.json({
    sheetNumber: sheet.sheet_number,
    title: sheet.title,
    imageUrl: signed?.signedUrl,
    width: revision.tile_width_px,
    height: revision.tile_height_px,
    allowDownload: link.allow_download,
  });
}
