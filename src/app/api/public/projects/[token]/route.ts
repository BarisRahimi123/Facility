import { NextResponse } from 'next/server';
import { PUBLIC_API_MESSAGES } from '@/lib/grants/publicIntake';
import { loadPublicProjectPage } from '@/lib/grants/publicPage';

export const dynamic = 'force-dynamic';

interface PublicProjectRouteContext {
  params: Promise<{ token: string }>;
}

const NO_STORE = { 'Cache-Control': 'no-store' };

/**
 * Public, no login. Returns the allow-listed view of a published project page.
 * An unknown token, a draft, and a page that has not opened yet all get the same 404.
 */
export async function GET(_request: Request, { params }: PublicProjectRouteContext) {
  const { token } = await params;
  try {
    const page = await loadPublicProjectPage(token);
    if (!page) {
      return NextResponse.json({ error: PUBLIC_API_MESSAGES.NOT_AVAILABLE }, { status: 404, headers: NO_STORE });
    }
    return NextResponse.json(page, { headers: NO_STORE });
  } catch (error) {
    console.error('Public project page could not be loaded:', error instanceof Error ? error.message : error);
    return NextResponse.json({ error: PUBLIC_API_MESSAGES.UNAVAILABLE }, { status: 500, headers: NO_STORE });
  }
}
