import { describe, expect, it } from 'vitest';
import { isProtectedPath } from './routeProtection';

describe('isProtectedPath', () => {
  it('protects the capital projects workspace', () => {
    expect(isProtectedPath('/projects')).toBe(true);
    expect(isProtectedPath('/projects/8f6a3c1e-0000-4000-8000-000000000001')).toBe(true);
    expect(isProtectedPath('/projects/8f6a3c1e-0000-4000-8000-000000000001/packet')).toBe(true);
    expect(isProtectedPath('/projects/8f6a3c1e-0000-4000-8000-000000000001/packet/print')).toBe(true);
    expect(isProtectedPath('/projects/8f6a3c1e-0000-4000-8000-000000000001/public-page')).toBe(true);
  });

  it('leaves the public project page and its API open', () => {
    expect(isProtectedPath('/p')).toBe(false);
    expect(isProtectedPath('/p/some-public-token')).toBe(false);
    expect(isProtectedPath('/api/public/projects/some-public-token')).toBe(false);
    expect(isProtectedPath('/api/public/projects/some-public-token/feedback')).toBe(false);
  });

  it('does not treat a shared prefix as a match', () => {
    expect(isProtectedPath('/projects-archive')).toBe(false);
    expect(isProtectedPath('/pricing')).toBe(false);
    expect(isProtectedPath('/share/abc')).toBe(false);
  });

  it('keeps the routes that were already protected', () => {
    for (const path of ['/facilities', '/facility/1', '/buildings', '/people', '/plans/x', '/onboarding/agreement']) {
      expect(isProtectedPath(path)).toBe(true);
    }
  });
});
