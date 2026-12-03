import "server-only";
import { createHash, randomBytes } from "node:crypto";
import { isObjectIdOrHexString } from "mongoose";
import type { ClientSession } from "mongoose";
import { can, invitableRoles } from "@schoolos/core";
import {
  AuditEvent,
  Guardian,
  Institution,
  Invitation,
  Membership,
  Student,
  withOptionalTransaction,
} from "@schoolos/db";
import type { Actor } from "./auth";

const INVITE_TTL_MS = 7 * 24 * 3_600_000;
const TOKEN_RE = /^[A-Za-z0-9_-]{43}$/;

export const hashToken = (token: string) => createHash("sha256").update(token).digest("hex");
type Fail = { ok: false; error: string };
class LinkRefused extends Error {}

export async function createInvitation(
  input: { role: string; inviteeNote?: string },
  actor: Actor,
): Promise<Fail | { ok: true; token: string; expiresAt: Date }> {
  if (!invitableRoles(actor.role).includes(input.role)) {
    return { ok: false, error: "You cannot invite that role" };
  }
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const note = input.inviteeNote?.trim().slice(0, 80) || undefined;
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const [invite] = await Invitation.create(
      [{
        institutionId: actor.institutionId,
        tokenHash: hashToken(token),
        role: input.role,
        inviteeNote: note,
        expiresAt,
        createdByMembershipId: actor.membershipId,
      }],
      opts,
    );
    await AuditEvent.create(
      [{
        institutionId: actor.institutionId,
        actorMembershipId: actor.membershipId,
        action: "INVITATION_CREATED",
        entityType: "Invitation",
        entityId: String(invite._id),
        metadata: { role: input.role, inviteeNote: note }, // never the token
      }],
      opts,
    );
  });
  return { ok: true, token, expiresAt };
}

/** One-time link that makes a specific guardian record loginable. Only staff with guardian:invite; the guardian must have a linked student and no login yet. */
export async function createGuardianInvitation(
  guardianId: string,
  actor: Actor,
): Promise<Fail | { ok: true; token: string; expiresAt: Date }> {
  if (!can(actor.role, "guardian:invite")) return { ok: false, error: "You cannot invite guardians" };
  if (!isObjectIdOrHexString(guardianId)) return { ok: false, error: "Invalid guardian" };
  const { institutionId } = actor;
  const guardian = (await Guardian.findOne({ _id: guardianId, institutionId }).lean()) as unknown as
    | { fullName: string; membershipId?: unknown; studentLinks?: unknown[] }
    | null;
  if (!guardian) return { ok: false, error: "Guardian not found" };
  // A login whose membership was deactivated (e.g. deleted Clerk user) no longer counts: allow a fresh link.
  if (guardian.membershipId && (await Membership.exists({ _id: guardian.membershipId as never, institutionId, active: true }))) {
    return { ok: false, error: "This guardian already has a login" };
  }
  if (!guardian.studentLinks?.length) return { ok: false, error: "Link a student to this guardian first" };

  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    // A new link replaces any earlier pending one for the same guardian.
    await Invitation.updateMany({ institutionId, guardianId, status: "PENDING" }, { $set: { status: "REVOKED" } }, opts);
    const [invite] = await Invitation.create(
      [{ institutionId, tokenHash: hashToken(token), role: "GUARDIAN", guardianId, inviteeNote: guardian.fullName.slice(0, 80), expiresAt, createdByMembershipId: actor.membershipId }],
      opts,
    );
    await AuditEvent.create(
      [{ institutionId, actorMembershipId: actor.membershipId, action: "GUARDIAN_INVITATION_CREATED", entityType: "Invitation", entityId: String(invite._id), metadata: { guardianId } }],
      opts,
    );
  });
  return { ok: true, token, expiresAt };
}

export async function listPendingInvitations(institutionId: unknown) {
  return (await Invitation.find({
    institutionId,
    status: "PENDING",
    expiresAt: { $gt: new Date() },
  })
    .sort({ createdAt: -1 })
    .limit(50)
    .lean()) as unknown as Array<{ _id: unknown; role: string; inviteeNote?: string; expiresAt: Date }>;
}

export async function revokeInvitation(invitationId: string, actor: Actor): Promise<Fail | { ok: true }> {
  if (!isObjectIdOrHexString(invitationId)) return { ok: false, error: "Invalid invitation" };
  const done = await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const row = await Invitation.findOneAndUpdate(
      { _id: invitationId, institutionId: actor.institutionId, status: "PENDING" },
      { $set: { status: "REVOKED" } },
      { new: true, ...opts },
    );
    if (!row) return false;
    await AuditEvent.create(
      [{
        institutionId: actor.institutionId,
        actorMembershipId: actor.membershipId,
        action: "INVITATION_REVOKED",
        entityType: "Invitation",
        entityId: invitationId,
        metadata: {},
      }],
      opts,
    );
    return true;
  });
  return done ? { ok: true } : { ok: false, error: "Invitation not found" };
}

// Public: what the join page may show before sign-in. Reveals only school name + role.
export async function previewInvitation(token: string) {
  if (!TOKEN_RE.test(token)) return null;
  const invite = (await Invitation.findOne({
    tokenHash: hashToken(token),
    status: "PENDING",
    expiresAt: { $gt: new Date() },
  }).lean()) as unknown as { institutionId: unknown; role: string; inviteeNote?: string; guardianId?: unknown } | null;
  if (!invite) return null;
  const institution = (await Institution.findOne({ _id: invite.institutionId }).lean()) as unknown as { name: string } | null;
  if (!institution) return null;
  // For guardian links, show first names of the linked children so a wrong-phone mix-up is noticed before accepting.
  let children: string[] = [];
  if (invite.guardianId) {
    const g = (await Guardian.findOne({ _id: invite.guardianId, institutionId: invite.institutionId }).lean()) as unknown as
      | { studentLinks?: Array<{ studentId: unknown }> }
      | null;
    const ids = g?.studentLinks?.map((l) => l.studentId) ?? [];
    if (ids.length) {
      const kids = (await Student.find({ institutionId: invite.institutionId, _id: { $in: ids } }).lean()) as unknown as Array<{ firstName: string }>;
      children = kids.map((k) => k.firstName);
    }
  }
  return { institutionName: institution.name, role: invite.role, inviteeNote: invite.inviteeNote, children };
}

export async function acceptInvitation(
  token: string,
  clerkUserId: string,
): Promise<Fail | { ok: true; institutionId: string; role: string; alreadyMember: boolean }> {
  const invalid: Fail = { ok: false, error: "This invitation is invalid or has expired" };
  if (!TOKEN_RE.test(token)) return invalid;
  const tokenHash = hashToken(token);

  let claimed: { _id: unknown; institutionId: unknown; role: string; guardianId?: unknown } | null = null;
  try {
    return await withOptionalTransaction(async (txn: ClientSession | null) => {
      const opts = txn ? { session: txn } : {};
      // Atomic single-use claim: only one request can flip PENDING -> ACCEPTED.
      claimed = (await Invitation.findOneAndUpdate(
        { tokenHash, status: "PENDING", expiresAt: { $gt: new Date() } },
        { $set: { status: "ACCEPTED", acceptedByClerkUserId: clerkUserId, acceptedAt: new Date() } },
        opts,
      )) as unknown as typeof claimed;
      if (!claimed) return invalid;

      const { institutionId, role, guardianId } = claimed;
      const existing = (await Membership.findOne({ institutionId, clerkUserId }, null, opts).lean()) as unknown as
        | { _id: unknown; active: boolean; role: string }
        | null;
      let membershipId: unknown;
      let alreadyMember = false;
      let replacedMembershipId: string | undefined;
      // A guardian link only ever attaches a guardian login. A person already in this school under any other role
      // (one membership per school) is refused rather than changed.
      if (role === "GUARDIAN" && existing && (existing.role !== "GUARDIAN" || !existing.active)) throw new LinkRefused();
      if (existing?.active) {
        membershipId = existing._id; // never change an existing active member's role via a link
        alreadyMember = true;
      } else if (existing) {
        await Membership.updateOne({ _id: existing._id, institutionId }, { $set: { active: true, role } }, opts);
        membershipId = existing._id;
      } else {
        const [created] = await Membership.create([{ institutionId, clerkUserId, role, active: true }], opts);
        membershipId = created._id;
      }
      if (role === "GUARDIAN") {
        // Claim the guardian record once. Fails (and rolls everything back) if it already has a different login.
        const current = (await Guardian.findOne({ _id: guardianId, institutionId }, null, opts).lean()) as unknown as { membershipId?: unknown } | null;
        if (!current) throw new LinkRefused();
        const oldId = current.membershipId && String(current.membershipId) !== String(membershipId) ? current.membershipId : null;
        // A different login is replaceable only when its membership is inactive (deleted Clerk user).
        if (oldId && (await Membership.findOne({ _id: oldId, institutionId, active: true }, null, opts).lean())) throw new LinkRefused();
        const linked = await Guardian.updateOne(
          // Guarded on the exact value we read, so two racing accepts cannot both win.
          { _id: guardianId, institutionId, membershipId: current.membershipId ?? { $exists: false } },
          { $set: { membershipId } },
          opts,
        );
        if (!linked.matchedCount) throw new LinkRefused();
        if (oldId) replacedMembershipId = String(oldId);
      }
      await AuditEvent.create(
        [{
          institutionId,
          actorMembershipId: membershipId,
          action: "INVITATION_ACCEPTED",
          entityType: "Invitation",
          entityId: String(claimed._id),
          metadata: { role, alreadyMember, ...(replacedMembershipId ? { replacedMembershipId } : {}) },
        }],
        opts,
      );
      return { ok: true as const, institutionId: String(institutionId), role, alreadyMember };
    });
  } catch (error) {
    // 11000: this login already holds another guardian record ({institutionId, membershipId} is unique): refuse, not 500.
    if (error instanceof LinkRefused || (error as { code?: number }).code === 11000) {
      // Release the claim (standalone Mongo has no rollback); the link stays usable by the right person.
      if (claimed) {
        await Invitation.findOneAndUpdate(
          { tokenHash, status: "ACCEPTED", acceptedByClerkUserId: clerkUserId },
          { $set: { status: "PENDING" }, $unset: { acceptedByClerkUserId: 1, acceptedAt: 1 } },
        ).catch(() => null);
      }
      return { ok: false, error: "This link cannot be used with this account" };
    }
    // Standalone Mongo has no transaction: release the claim so the link is not burned by a failure.
    if (claimed) {
      await Invitation.findOneAndUpdate(
        { tokenHash, status: "ACCEPTED", acceptedByClerkUserId: clerkUserId },
        { $set: { status: "PENDING" }, $unset: { acceptedByClerkUserId: 1, acceptedAt: 1 } },
      ).catch(() => null);
    }
    throw error;
  }
}
