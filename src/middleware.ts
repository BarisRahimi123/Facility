import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { NextResponse, type NextRequest } from 'next/server';

export async function middleware(request: NextRequest) {
  const response = NextResponse.next({
    request: {
      headers: request.headers,
    },
  });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error('Missing Supabase environment variables in middleware');
    return response;
  }

  const supabase = createServerClient(
    supabaseUrl,
    supabaseAnonKey,
    {
      cookies: {
        get(name: string) {
          return request.cookies.get(name)?.value;
        },
        set(name: string, value: string, options: CookieOptions) {
          response.cookies.set({
            name,
            value,
            ...options,
          });
        },
        remove(name: string, options: CookieOptions) {
          response.cookies.set({
            name,
            value: '',
            ...options,
            maxAge: 0,
          });
        },
      },
    }
  );

  // This will refresh the session if it exists
  const { data: { session } } = await supabase.auth.getSession();

  const pathname = request.nextUrl.pathname;
  const protectedPrefixes = [
    '/facilities',
    '/facility',
    '/buildings',
    '/people',
    '/maintenance',
    '/analytics',
    '/settings',
    '/staff',
    '/admin',
    '/user-dashboard',
    '/profile',
    '/plans',
    '/onboarding',
  ];
  const isProtected = protectedPrefixes.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );

  if (isProtected && !session) {
    const signInUrl = request.nextUrl.clone();
    signInUrl.pathname = '/auth/sign-in';
    signInUrl.searchParams.set('redirect', pathname);
    return NextResponse.redirect(signInUrl);
  }

  if (session && isProtected && !pathname.startsWith('/onboarding')) {
    const { data: profile } = await supabase
      .from('users')
      .select('role')
      .eq('id', session.user.id)
      .maybeSingle();

    if (profile?.role !== 'master_admin') {
      const { data: membership } = await supabase
        .from('district_memberships')
        .select('district_id, districts(agreement_status)')
        .eq('user_id', session.user.id)
        .eq('is_active', true)
        .maybeSingle();

      const district = membership?.districts as { agreement_status?: string } | null;
      if (membership && district?.agreement_status !== 'signed') {
        const agreementUrl = request.nextUrl.clone();
        agreementUrl.pathname = '/onboarding/agreement';
        agreementUrl.search = '';
        return NextResponse.redirect(agreementUrl);
      }
    }
  }

  return response;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except:
     * - _next/static (static files)
     * - _next/image (image optimization files)
     * - favicon.ico (favicon file)
     * - public folder
     * - auth routes (to prevent redirect loops)
     */
    '/((?!_next/static|_next/image|favicon.ico|public/|auth/).*)',
  ],
};  