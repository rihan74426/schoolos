import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, Guardian, Institution, Invitation, Membership, Staff } from "@schoolos/db";
import {
  acceptInvitation,
  createGuardianInvitation,
  createInvitation,
  hashToken,
  previewInvitation,
  revokeInvitation,
} from "@/server/invitations";
import { getStaffProfile, saveStaffProfile } from "@/server/staff";

let mongo: MongoMemoryServer;
let schoolA: mongoose.Types.ObjectId;
let schoolB: mongoose.Types.ObjectId;
const oid = () => new mongoose.Types.ObjectId();
const actor = (role: string, institutionId = schoolA) => ({ membershipId: oid(), institutionId, role });
const token = (r: { ok: boolean }) => (r as unknown as { token: string }).token;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Invitation, Membership, Staff, Guardian].map((m) => m.syncIndexes()));
  schoolA = (await Institution.create({ name: "Darul Ulum", slug: "darul-ulum" }))._id;
  schoolB = (await Institution.create({ name: "Other School", slug: "other-school" }))._id;
});
afterAll(async () => {
  await mongoose.disconnect();
  await mongo.stop();
});

describe("invitations", () => {
  it("limits roles by inviter and never stores the raw token", async () => {
    expect(await createInvitation({ role: "ADMIN" }, actor("ACADEMIC_COORDINATOR"))).toMatchObject({ ok: false });
    expect(await createInvitation({ role: "TEACHER" }, actor("TEACHER"))).toMatchObject({ ok: false });
    const made = await createInvitation({ role: "TEACHER", inviteeNote: "Maulana Karim" }, actor("ACADEMIC_COORDINATOR"));
    expect(made.ok).toBe(true);
    const stored = JSON.stringify(await Invitation.find({ institutionId: schoolA }).lean());
    expect(stored).not.toContain(token(made));
    const audit = JSON.stringify(await AuditEvent.find({ institutionId: schoolA, action: "INVITATION_CREATED" }).lean());
    expect(audit).not.toContain(token(made));
  });

  it("previews only school name and role; rejects junk tokens", async () => {
    const made = await createInvitation({ role: "TEACHER" }, actor("PRINCIPAL"));
    expect(await previewInvitation(token(made))).toMatchObject({ institutionName: "Darul Ulum", role: "TEACHER" });
    expect(await previewInvitation("nope")).toBeNull();
    expect(await previewInvitation("a".repeat(43))).toBeNull();
  });

  it("joins the inviting school once; a reused link fails", async () => {
    const made = await createInvitation({ role: "TEACHER" }, actor("PRINCIPAL"));
    const joined = await acceptInvitation(token(made), "user_new_teacher");
    expect(joined).toMatchObject({ ok: true, role: "TEACHER", alreadyMember: false });
    expect(await Membership.countDocuments({ institutionId: schoolA, clerkUserId: "user_new_teacher", role: "TEACHER", active: true })).toBe(1);
    expect(await acceptInvitation(token(made), "user_other")).toMatchObject({ ok: false });
    expect(await Membership.countDocuments({ institutionId: schoolA, clerkUserId: "user_other" })).toBe(0);
  });

  it("only one of two simultaneous accepts wins", async () => {
    const made = await createInvitation({ role: "TEACHER" }, actor("PRINCIPAL"));
    const results = await Promise.all([acceptInvitation(token(made), "user_race_1"), acceptInvitation(token(made), "user_race_2")]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
  });

  it("rejects expired and revoked links; revoke is tenant-scoped", async () => {
    const expired = await createInvitation({ role: "TEACHER" }, actor("PRINCIPAL"));
    await Invitation.collection.updateMany({ institutionId: schoolA, status: "PENDING" }, { $set: { expiresAt: new Date(Date.now() - 1000) } });
    expect(await acceptInvitation(token(expired), "user_late")).toMatchObject({ ok: false });

    const live = await createInvitation({ role: "TEACHER" }, actor("PRINCIPAL"));
    // Look up THIS invite by its own hash; an unfiltered findOne can return an older, expired one.
    const row = (await Invitation.findOne({ institutionId: schoolA, tokenHash: hashToken(token(live)) }).lean()) as unknown as { _id: unknown };
    expect(await revokeInvitation(String(row._id), actor("PRINCIPAL", schoolB))).toMatchObject({ ok: false });
    expect(await revokeInvitation(String(row._id), actor("PRINCIPAL"))).toEqual({ ok: true });
    expect(await acceptInvitation(token(live), "user_revoked")).toMatchObject({ ok: false });
  });

  it("never changes an existing member's role through a link", async () => {
    await Membership.create({ institutionId: schoolA, clerkUserId: "user_admin", role: "ADMIN", active: true });
    const made = await createInvitation({ role: "TEACHER" }, actor("PRINCIPAL"));
    expect(await acceptInvitation(token(made), "user_admin")).toMatchObject({ ok: true, alreadyMember: true });
    const m = (await Membership.findOne({ institutionId: schoolA, clerkUserId: "user_admin" }).lean()) as unknown as { role: string };
    expect(m.role).toBe("ADMIN");
  });
});

describe("staff profile", () => {
  it("saves a normalized profile for the caller's own membership, once per membership", async () => {
    const me = actor("TEACHER");
    expect(await saveStaffProfile({ fullName: "Abdul Karim", phone: "01712-345678", subjects: "Quran" }, me)).toEqual({ ok: true });
    expect(await saveStaffProfile({ fullName: "Abdul Karim K.", phone: "01712345678" }, me)).toEqual({ ok: true });
    expect(await Staff.countDocuments({ institutionId: schoolA, membershipId: me.membershipId })).toBe(1);
    expect(await getStaffProfile(schoolA, me.membershipId)).toMatchObject({ fullName: "Abdul Karim K.", phone: "+8801712345678" });
    expect(await getStaffProfile(schoolB, me.membershipId)).toBeNull();
    expect(await saveStaffProfile({ fullName: "X", phone: "bad" }, me)).toMatchObject({ ok: false });
  });
});

describe("guardian invitations", () => {
  const mk = async (institutionId = schoolA, phone = String(Math.random()).slice(2, 13)) =>
    String((await Guardian.create({ institutionId, fullName: "Rahim", phone, studentLinks: [{ studentId: oid(), relationship: "Father" }] }))._id);

  it("only staff with guardian:invite; guardian must be in the school, linked to a student, without a login", async () => {
    const g = await mk();
    expect((await createGuardianInvitation(g, actor("TEACHER"))).ok).toBe(false);
    expect((await createGuardianInvitation(g, actor("ACADEMIC_COORDINATOR", schoolB))).ok).toBe(false); // other school
    const bare = String((await Guardian.create({ institutionId: schoolA, fullName: "No Child" }))._id);
    expect((await createGuardianInvitation(bare, actor("ADMIN"))).ok).toBe(false);
    expect((await createGuardianInvitation("nope", actor("ADMIN"))).ok).toBe(false);
    expect((await createGuardianInvitation(g, actor("ADMIN"))).ok).toBe(true);
  });

  it("accepting links the guardian record to a GUARDIAN membership, once", async () => {
    const g = await mk();
    const made = await createGuardianInvitation(g, actor("ADMIN"));
    expect(await acceptInvitation(token(made), "user_parent1")).toMatchObject({ ok: true, role: "GUARDIAN" });
    const m = (await Membership.findOne({ institutionId: schoolA, clerkUserId: "user_parent1" }).lean()) as unknown as { _id: unknown; role: string };
    expect(m.role).toBe("GUARDIAN");
    const row = (await Guardian.findOne({ _id: g, institutionId: schoolA }).lean()) as unknown as { membershipId: unknown };
    expect(String(row.membershipId)).toBe(String(m._id));
    expect((await acceptInvitation(token(made), "user_other")).ok).toBe(false); // single use
    expect((await createGuardianInvitation(g, actor("ADMIN"))).ok).toBe(false); // already has a login
  });

  it("refuses a staff member, and a new link revokes the older one", async () => {
    await Membership.create({ institutionId: schoolA, clerkUserId: "user_staff_g", role: "TEACHER", active: true });
    const g = await mk();
    const first = await createGuardianInvitation(g, actor("ADMIN"));
    const second = await createGuardianInvitation(g, actor("ADMIN"));
    expect((await acceptInvitation(token(first), "user_late")).ok).toBe(false); // revoked
    expect((await acceptInvitation(token(second), "user_staff_g")).ok).toBe(false);
    const t = (await Membership.findOne({ institutionId: schoolA, clerkUserId: "user_staff_g" }).lean()) as unknown as { role: string };
    expect(t.role).toBe("TEACHER");
    // the refused attempt did not burn the link
    expect((await acceptInvitation(token(second), "user_parent2")).ok).toBe(true);
  });

  it("only one of two simultaneous guardian accepts wins", async () => {
    const g = await mk();
    const made = await createGuardianInvitation(g, actor("ADMIN"));
    const [a, b] = await Promise.all([acceptInvitation(token(made), "user_race_a"), acceptInvitation(token(made), "user_race_b")]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(await Guardian.countDocuments({ _id: g, institutionId: schoolA, membershipId: { $exists: true } })).toBe(1);
    expect(await Membership.countDocuments({ institutionId: schoolA, clerkUserId: { $in: ["user_race_a", "user_race_b"] }, role: "GUARDIAN" })).toBe(1);
  });

  it("re-links after the old login was deactivated, and refuses while it is active", async () => {
    const g = await mk();
    const first = await createGuardianInvitation(g, actor("ADMIN"));
    expect((await acceptInvitation(token(first), "user_gone")).ok).toBe(true);
    const old = (await Membership.findOne({ institutionId: schoolA, clerkUserId: "user_gone" }).lean()) as unknown as { _id: unknown };
    expect((await createGuardianInvitation(g, actor("ADMIN"))).ok).toBe(false); // still active
    await Membership.updateOne({ _id: old._id, institutionId: schoolA }, { $set: { active: false } }); // Clerk user deleted
    const second = await createGuardianInvitation(g, actor("ADMIN"));
    expect(second.ok).toBe(true);
    expect((await acceptInvitation(token(second), "user_new")).ok).toBe(true);
    const fresh = (await Membership.findOne({ institutionId: schoolA, clerkUserId: "user_new" }).lean()) as unknown as { _id: unknown; role: string };
    const row = (await Guardian.findOne({ _id: g, institutionId: schoolA }).lean()) as unknown as { membershipId: unknown };
    expect(fresh.role).toBe("GUARDIAN");
    expect(String(row.membershipId)).toBe(String(fresh._id));
    const audit = (await AuditEvent.findOne({ institutionId: schoolA, action: "INVITATION_ACCEPTED", actorMembershipId: fresh._id }).lean()) as unknown as { metadata: { replacedMembershipId?: string } };
    expect(audit.metadata.replacedMembershipId).toBe(String(old._id));
  });

  it("a login that already holds another guardian record is refused (no 500) and the link stays usable", async () => {
    const g1 = await mk();
    const g2 = await mk();
    const first = await createGuardianInvitation(g1, actor("ADMIN"));
    expect((await acceptInvitation(token(first), "user_two_records")).ok).toBe(true);
    const second = await createGuardianInvitation(g2, actor("ADMIN"));
    const res = await acceptInvitation(token(second), "user_two_records");
    expect(res.ok).toBe(false);
    const inv = (await Invitation.findOne({ institutionId: schoolA, guardianId: g2 }).lean()) as unknown as { status: string };
    expect(inv.status).toBe("PENDING"); // released, usable by another account
    expect((await acceptInvitation(token(second), "user_other_parent")).ok).toBe(true);
  });

  it("refuses a former staff member (inactive membership) and keeps their role", async () => {
    await Membership.create({ institutionId: schoolA, clerkUserId: "user_exstaff", role: "TEACHER", active: false });
    const g = await mk();
    const made = await createGuardianInvitation(g, actor("ADMIN"));
    expect((await acceptInvitation(token(made), "user_exstaff")).ok).toBe(false);
    const m = (await Membership.findOne({ institutionId: schoolA, clerkUserId: "user_exstaff" }).lean()) as unknown as { role: string; active: boolean };
    expect(m).toMatchObject({ role: "TEACHER", active: false });
  });

  it("rejects a GUARDIAN invitation without guardianId", async () => {
    await expect(Invitation.create({ institutionId: schoolA, tokenHash: "a".repeat(64), role: "GUARDIAN", expiresAt: new Date(Date.now() + 1000), createdByMembershipId: oid() })).rejects.toThrow();
  });
});
