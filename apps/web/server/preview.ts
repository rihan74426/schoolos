import "server-only";
import { AuditEvent } from "@schoolos/db";
import type { Actor } from "./auth";

/** Diagnostics only: who looked at which role's preview. No page content, no school data. */
export async function logPreview(actor: Actor, targetRole: string) {
  await AuditEvent.create({ institutionId: actor.institutionId, actorMembershipId: actor.membershipId, action: "ROLE_PREVIEW_VIEWED", entityType: "Role", entityId: targetRole, metadata: {} });
}
