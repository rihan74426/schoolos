import "server-only";
import type { ClientSession } from "mongoose";
import {
  gradingSchemeSchema,
  institutionPolicySchema,
} from "@schoolos/core";
import {
  AuditEvent,
  GradingScheme,
  InstitutionPolicy,
  TimetableSlot,
  withOptionalTransaction,
} from "@schoolos/db";
import type { Actor } from "./auth";

type Fail = { ok: false; error: string };

export async function getInstitutionPolicy(institutionId: unknown) {
  return (await InstitutionPolicy.findOne({ institutionId }).lean()) as {
    version: number;
    policy: unknown;
  } | null;
}

export async function updateInstitutionPolicy(
  input: unknown,
  expectedVersion: number,
  actor: Actor,
): Promise<Fail | { ok: true; version: number }> {
  const parsed = institutionPolicySchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid policy" };
  const { institutionId } = actor;

  const scheme = await GradingScheme.exists({
    institutionId,
    key: parsed.data.gradingSchemeKey,
    status: "ACTIVE",
  });
  if (!scheme) return { ok: false, error: "Unknown grading scheme" };

  const before = await getInstitutionPolicy(institutionId);
  const saved = await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    const updated = await InstitutionPolicy.findOneAndUpdate(
      { institutionId, version: expectedVersion },
      {
        $set: { policy: parsed.data, updatedByMembershipId: actor.membershipId },
        $inc: { version: 1 },
      },
      { new: true, ...opts },
    );
    if (!updated) return null;
    await AuditEvent.create(
      [
        {
          institutionId,
          actorMembershipId: actor.membershipId,
          action: "POLICY_UPDATED",
          entityType: "InstitutionPolicy",
          entityId: String(updated._id),
          metadata: { fromVersion: expectedVersion, before: before?.policy, after: parsed.data },
        },
      ],
      opts,
    );
    return updated;
  });
  if (!saved) return { ok: false, error: "Policy changed elsewhere. Reload and retry." };
  return { ok: true, version: saved.version };
}

export async function saveGradingScheme(
  input: unknown,
  options: { makeDefault?: boolean },
  actor: Actor,
): Promise<Fail | { ok: true; key: string }> {
  const parsed = gradingSchemeSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Invalid grading scheme" };
  const { institutionId } = actor;
  const scheme = parsed.data;

  await withOptionalTransaction(async (txn: ClientSession | null) => {
    const opts = txn ? { session: txn } : {};
    if (options.makeDefault) {
      await GradingScheme.updateMany(
        { institutionId, isDefault: true },
        { $set: { isDefault: false } },
        opts,
      );
    }
    const saved = await GradingScheme.findOneAndUpdate(
      { institutionId, key: scheme.key },
      {
        $set: { ...scheme, status: "ACTIVE", ...(options.makeDefault ? { isDefault: true } : {}) },
        $setOnInsert: { institutionId },
      },
      { new: true, upsert: true, runValidators: true, ...opts },
    );
    await AuditEvent.create(
      [
        {
          institutionId,
          actorMembershipId: actor.membershipId,
          action: "GRADING_SCHEME_SAVED",
          entityType: "GradingScheme",
          entityId: String(saved._id),
          metadata: { key: scheme.key, makeDefault: Boolean(options.makeDefault) },
        },
      ],
      opts,
    );
  });
  return { ok: true, key: scheme.key };
}

/** Periods per day and optional period times (printed on routines). Cannot shrink below a period already in use. */
export async function updateCalendarPolicy(
  input: { periodsPerDay: number; periodTimes: string[] },
  expectedVersion: number,
  actor: Actor,
): Promise<Fail | { ok: true; version: number }> {
  const current = await getInstitutionPolicy(actor.institutionId);
  if (!current) return { ok: false, error: "Policy not found" };
  const calendar = { ...((current.policy as { calendar?: Record<string, unknown> }).calendar ?? {}), ...input };
  const parsed = institutionPolicySchema.shape.calendar.safeParse(calendar);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid calendar settings" };
  const last = (await TimetableSlot.findOne({ institutionId: actor.institutionId }).sort({ period: -1 }).select("period").lean()) as unknown as { period: number } | null;
  if (last && parsed.data.periodsPerDay < last.period) return { ok: false, error: `Period ${last.period} is already in the timetable. Clear it before reducing periods.` };
  return updateInstitutionPolicy({ ...(current.policy as Record<string, unknown>), calendar: parsed.data }, expectedVersion, actor);
}

/** Default logo placement on printed documents (before/after audited like other policy). */
export async function updateBrandingPolicy(
  input: { logoPlacement: string },
  expectedVersion: number,
  actor: Actor,
): Promise<Fail | { ok: true; version: number }> {
  const parsed = institutionPolicySchema.shape.branding.safeParse(input);
  if (!parsed.success) return { ok: false, error: "Choose a placement" };
  const current = await getInstitutionPolicy(actor.institutionId);
  if (!current) return { ok: false, error: "Policy not found" };
  return updateInstitutionPolicy({ ...(current.policy as Record<string, unknown>), branding: parsed.data }, expectedVersion, actor);
}

/** Public admission form switch and daily cap (edited on its own: version check + before/after audit). */
export async function updateAdmissionsPolicy(
  input: { enabled: boolean; dailyLimit: number },
  expectedVersion: number,
  actor: Actor,
): Promise<Fail | { ok: true; version: number }> {
  const parsed = institutionPolicySchema.shape.admissions.safeParse({ publicForm: input });
  if (!parsed.success) return { ok: false, error: "Daily limit must be 1 to 500" };
  const current = await getInstitutionPolicy(actor.institutionId);
  if (!current) return { ok: false, error: "Policy not found" };
  return updateInstitutionPolicy({ ...(current.policy as Record<string, unknown>), admissions: parsed.data }, expectedVersion, actor);
}

/** Hifz units (pages per para, sabqi window, manzil cycle), edited on their own (version check + before/after audit). */
export async function updateHifzPolicy(
  input: { pagesPerPara: number; sabqiDays: number; manzilCycleDays: number },
  expectedVersion: number,
  actor: Actor,
): Promise<Fail | { ok: true; version: number }> {
  const parsed = institutionPolicySchema.shape.hifz.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid hifz settings" };
  const current = await getInstitutionPolicy(actor.institutionId);
  if (!current) return { ok: false, error: "Policy not found" };
  return updateInstitutionPolicy({ ...(current.policy as Record<string, unknown>), hifz: parsed.data }, expectedVersion, actor);
}

/** Messaging limits and fee-reminder switch, edited on their own (same version check + before/after audit). */
export async function updateMessagingPolicy(
  input: { maxRecipientsPerNotice: number; feeReminder: { enabled: boolean; daysBefore: number } },
  expectedVersion: number,
  actor: Actor,
): Promise<Fail | { ok: true; version: number }> {
  const parsed = institutionPolicySchema.shape.messaging.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Invalid messaging settings" };
  const current = await getInstitutionPolicy(actor.institutionId);
  if (!current) return { ok: false, error: "Policy not found" };
  return updateInstitutionPolicy({ ...(current.policy as Record<string, unknown>), messaging: parsed.data }, expectedVersion, actor);
}
