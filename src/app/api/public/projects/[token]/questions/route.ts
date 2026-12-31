import { NextResponse } from 'next/server';
import { handlePublicSubmission, PUBLIC_API_MESSAGES } from '@/lib/grants/publicIntake';
import { PublicInputKinds } from '@/lib/grants/publicationSchemas';

export const dynamic = 'force-dynamic';

interface PublicQuestionRouteContext {
  params: Promise<{ token: string }>;
}

/** Public, no login. Stores one question for district staff to answer. */
export async function POST(request: Request, { params }: PublicQuestionRouteContext) {
  const { token } = await params;
  try {
    const result = await handlePublicSubmission(request, token, PublicInputKinds.QUESTION);
    return NextResponse.json(result.body, {
      status: result.status,
      headers: { 'Cache-Control': 'no-store', ...result.headers },
    });
  } catch (error) {
    console.error('Public question could not be saved:', error instanceof Error ? error.message : error);
    return NextResponse.json(
      { error: PUBLIC_API_MESSAGES.UNAVAILABLE },
      { status: 500, headers: { 'Cache-Control': 'no-store' } }
    );
  }
}
