import { NextResponse } from 'next/server';
import { handlePublicSubmission, PUBLIC_API_MESSAGES } from '@/lib/grants/publicIntake';
import { PublicInputKinds } from '@/lib/grants/publicationSchemas';

export const dynamic = 'force-dynamic';

interface PublicFeedbackRouteContext {
  params: Promise<{ token: string }>;
}

/** Public, no login. Stores one survey response for a published project page. */
export async function POST(request: Request, { params }: PublicFeedbackRouteContext) {
  const { token } = await params;
  try {
    const result = await handlePublicSubmission(request, token, PublicInputKinds.FEEDBACK);
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { 'Cache-Control': 'no-store', ...result.headers },
    });
  } catch (error) {
    console.error('Public feedback could not be saved:', error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: PUBLIC_API_MESSAGES.UNAVAILABLE },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
