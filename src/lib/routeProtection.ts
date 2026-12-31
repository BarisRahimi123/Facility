// Route prefixes that need a signed-in session. Used by src/middleware.ts.
//
// `/p/[token]` (public capital project pages) and `/api/public/*` are
// deliberately absent: they are reached without a login and authorise
// themselves with a token.

export const PROTECTED_ROUTE_PREFIXES = [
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
  '/projects',
  '/onboarding',
] as const;

/** True when `pathname` is a protected prefix or sits below one. */
export function isProtectedPath(pathname: string): boolean {
  return PROTECTED_ROUTE_PREFIXES.some(
    (prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`)
  );
}
