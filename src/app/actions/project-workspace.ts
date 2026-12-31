'use server';

import { loadFacilityProjects, type FacilityProjectsView } from '@/lib/grants/projectWorkspace';
import type { ActionResult } from '@/lib/grants/schemas';

// Read actions for client components that cannot call the server loaders
// directly. Writes stay in capital-projects.ts.

/** Projects of one school, for the Projects tab on the facility page. */
export async function getFacilityProjects(facilityId: string): Promise<ActionResult<FacilityProjectsView>> {
  try {
    return { ok: true, data: await loadFacilityProjects(facilityId) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Something went wrong' };
  }
}
