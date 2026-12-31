import { NextResponse } from 'next/server';
import { assertDistrictAccess, requirePlanUser } from '@/lib/planAccess';
import { getServiceRoleClient } from '@/lib/supabase/server';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ revisionId: string; z: string; x: string; y: string }> }
) {
  try {
    const user = await requirePlanUser();
    const { revisionId, z, x, y } = await params;
    const tileName = y.replace(/\.png$/i, '');
    const admin = getServiceRoleClient();

    const { data: revision, error } = await admin
      .from('sheet_revisions')
      .select('district_id, tile_base_path')
      .eq('id', revisionId)
      .single();

    if (error || !revision?.tile_base_path) {
      return NextResponse.json({ error: 'Tile not found' }, { status: 404 });
    }

    await assertDistrictAccess(user.id, revision.district_id);

    const objectPath = `${revision.tile_base_path}/${z}/${x}_${tileName}.png`;
    const { data, error: downloadError } = await admin.storage.from('district-tiles').download(objectPath);
    if (downloadError || !data) {
      return NextResponse.json({ error: 'Tile not found' }, { status: 404 });
    }

    const bytes = Buffer.from(await data.arrayBuffer());
    return new NextResponse(bytes, {
      headers: {
        'Content-Type': 'image/png',
        'Cache-Control': 'private, max-age=3600',
      },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Tile request failed';
    const status = message.includes('Sign in') ? 401 : 403;
    return NextResponse.json({ error: message }, { status });
  }
}
