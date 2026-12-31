import type { getServiceRoleClient } from '@/lib/supabase/server';
import type { JsonObject } from '@/types/grants';

type AdminClient = ReturnType<typeof getServiceRoleClient>;

export interface GrantAuditEntry {
  district_id: string;
  actor_id: string;
  actor_email: string | null | undefined;
  action: string;
  resource_type: string;
  resource_id: string;
  metadata?: JsonObject;
}

/** Writes one row to `audit_logs`. A failed audit write is logged, never thrown. */
export async function writeGrantAudit(admin: AdminClient, entry: GrantAuditEntry) {
  const { error } = await admin.from('audit_logs').insert({
    district_id: entry.district_id,
    actor_id: entry.actor_id,
    actor_email: entry.actor_email ?? null,
    action: entry.action,
    resource_type: entry.resource_type,
    resource_id: entry.resource_id,
    metadata: entry.metadata ?? {},
  });
  if (error) console.error('Grant audit log failed:', error.message);
}
