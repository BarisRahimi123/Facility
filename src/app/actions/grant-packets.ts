'use server';

import { revalidatePath } from 'next/cache';
import { assertDistrictWrite, requireGrantUser } from '@/lib/grants/access';
import { writeGrantAudit } from '@/lib/grants/audit';
import {
  normalizePacketAnswers,
  savePacketAnswersSchema,
  type SavePacketAnswersInput,
} from '@/lib/grants/packetAnswers';
import {
  assertPacketCanBeReady,
  evaluatePacket,
  loadPacketSource,
  syncPacketReadiness,
} from '@/lib/grants/packetStore';
import { firstIssue, type ActionResult } from '@/lib/grants/schemas';
import type { SnapshotClient } from '@/lib/grants/snapshot';
import { getServiceRoleClient } from '@/lib/supabase/server';
import { GrantPacketStatuses, type GrantPacket, type JsonObject } from '@/types/grants';

// Grant packet actions for the Grant Packet section of the staff workspace.
//
// Starting a packet and refreshing its facts stay in capital-projects.ts
// (createGrantPacket, refreshGrantPacketSnapshot). Every action here and there
// recomputes the readiness score on the server; no caller can set it.

type AdminClient = ReturnType<typeof getServiceRoleClient>;

async function run<T>(work: () => Promise<T>): Promise<ActionResult<T>> {
  try {
    return { ok: true, data: await work() };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'Something went wrong' };
  }
}

async function loadPacket(admin: AdminClient, packetId: string): Promise<GrantPacket> {
  const { data, error } = await admin.from('grant_packets').select('*').eq('id', packetId).maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) throw new Error('Grant packet not found');
  return data as GrantPacket;
}

function revalidatePacket(projectId: string) {
  revalidatePath(`/projects/${projectId}`, 'layout');
}

/** Saves the need narrative and budget. Other keys already stored in `answers` are kept. */
export async function saveGrantPacketAnswers(
  packetId: string,
  input: SavePacketAnswersInput
): Promise<ActionResult<GrantPacket>> {
  return run(async () => {
    const user = await requireGrantUser();
    const parsed = savePacketAnswersSchema.safeParse(input);
    if (!parsed.success) throw new Error(firstIssue(parsed.error));

    const admin = getServiceRoleClient();
    const packet = await loadPacket(admin, packetId);
    await assertDistrictWrite(user.id, packet.district_id);

    const answers = normalizePacketAnswers(parsed.data);
    const { data, error } = await admin
      .from('grant_packets')
      .update({ answers: { ...packet.answers, ...answers } as unknown as JsonObject })
      .eq('id', packet.id)
      .eq('district_id', packet.district_id)
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not save the packet');

    const saved = await syncPacketReadiness(admin, data as GrantPacket);
    await writeGrantAudit(admin, {
      district_id: packet.district_id,
      actor_id: user.id,
      actor_email: user.email,
      action: 'grant_packet.answers_update',
      resource_type: 'grant_packet',
      resource_id: packet.id,
      metadata: { project_id: packet.project_id, template_key: packet.template_key },
    });
    revalidatePacket(packet.project_id);
    return saved;
  });
}

/**
 * Marks a packet ready to submit, or reopens it as a draft. Ready is refused
 * below the minimum readiness score, which is computed here from live rows.
 */
export async function setGrantPacketStatus(
  packetId: string,
  status: typeof GrantPacketStatuses.DRAFT | typeof GrantPacketStatuses.READY
): Promise<ActionResult<GrantPacket>> {
  return run(async () => {
    const user = await requireGrantUser();
    if (status !== GrantPacketStatuses.DRAFT && status !== GrantPacketStatuses.READY) {
      throw new Error('Unknown packet status');
    }

    const admin = getServiceRoleClient();
    const packet = await loadPacket(admin, packetId);
    await assertDistrictWrite(user.id, packet.district_id);

    const source = await loadPacketSource(admin as unknown as SnapshotClient, packet.project_id);
    const evaluation = evaluatePacket(packet.template_key, packet.answers, source);
    if (status === GrantPacketStatuses.READY) assertPacketCanBeReady(evaluation);

    const { data, error } = await admin
      .from('grant_packets')
      .update({ status, readiness_score: evaluation.readiness.score })
      .eq('id', packet.id)
      .eq('district_id', packet.district_id)
      .select('*')
      .single();
    if (error || !data) throw new Error(error?.message || 'Could not change the packet status');

    await writeGrantAudit(admin, {
      district_id: packet.district_id,
      actor_id: user.id,
      actor_email: user.email,
      action: 'grant_packet.status_update',
      resource_type: 'grant_packet',
      resource_id: packet.id,
      metadata: { project_id: packet.project_id, status, readiness_score: evaluation.readiness.score },
    });
    revalidatePacket(packet.project_id);
    return data as GrantPacket;
  });
}
