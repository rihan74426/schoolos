import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { applicantKey, institutionPolicySchema, publicApplicationSchema } from "@schoolos/core";
import { AcademicYear, Application, AuditEvent, GradeLevel, Institution, InstitutionPolicy } from "@schoolos/db";
import { notifyApplicationReceived } from "./inapp";
import { withinLimit } from "./rate-limit";

const MIN_FILL_MS = 3_000; // a human needs a few seconds; scripts post instantly
const MAX_AGE_MS = 2 * 60 * 60 * 1000;
const PER_IP_HOURLY = 5;
type Inst = { _id: unknown; name: string };

const secret = () => process.env.PUBLIC_FORM_SECRET ?? "";
const sign = (institutionId: string, issued: number) => createHmac("sha256", secret()).update(`${institutionId}.${issued}`).digest("base64url");
export const issueToken = (institutionId: string, now = Date.now()) => `${now}.${sign(institutionId, now)}`;

export function checkToken(institutionId: string, token: string, now = Date.now()): boolean {
  const [t, sig] = token.split(".");
  const issued = Number(t);
  if (!secret() || !sig || !Number.isInteger(issued)) return false;
  const age = now - issued;
  if (age < MIN_FILL_MS || age > MAX_AGE_MS) return false;
  const want = new TextEncoder().encode(sign(institutionId, issued)), got = new TextEncoder().encode(sig);
  return want.length === got.length && timingSafeEqual(want, got);
}

async function openSchool(slug: string): Promise<(Inst & { dailyLimit: number }) | null> {
  if (!secret() || !/^[a-z0-9-]{1,60}$/.test(slug)) return null;
  const inst = (await Institution.findOne({ slug }, "name").lean()) as unknown as Inst | null;
  if (!inst) return null;
  const row = (await InstitutionPolicy.findOne({ institutionId: inst._id }).lean()) as unknown as { policy?: unknown } | null;
  const parsed = institutionPolicySchema.safeParse(row?.policy);
  if (!parsed.success || !parsed.data.admissions.publicForm.enabled) return null;
  return { ...inst, dailyLimit: parsed.data.admissions.publicForm.dailyLimit };
}

/** What the public page may show: school name, class names, a signed form token. Null when the form is off (same as unknown school). */
export async function getPublicForm(slug: string) {
  const inst = await openSchool(slug);
  if (!inst) return null;
  const levels = (await GradeLevel.find({ institutionId: inst._id }, "name").sort({ sortOrder: 1, name: 1 }).lean()) as unknown as Array<{ _id: unknown; name: string }>;
  return { schoolName: inst.name, classes: levels.map((l) => ({ id: String(l._id), name: l.name })), token: issueToken(String(inst._id)) };
}

const SAME = { ok: true as const }; // duplicates and silent drops look identical to a real submit, so the form leaks nothing about who applied

/**
 * Public submit. Order: honeypot, token (signed, 3 s to 2 h old), rate limits (per IP hash, per school per day), validation,
 * class and year checks, upsert-style create. Failures that help an attacker are not explained.
 */
export async function submitPublicApplication(slug: string, raw: Record<string, unknown>, ip: string): Promise<{ ok: true } | { ok: false; error: string }> {
  const inst = await openSchool(slug);
  if (!inst) return { ok: false, error: "This form is not available" };
  const id = String(inst._id);
  if (String(raw.website ?? "") !== "") return SAME; // honeypot field, hidden from people
  if (!checkToken(id, String(raw.token ?? ""))) return { ok: false, error: "The form expired, reload the page and try again" };
  const ipHash = createHash("sha256").update(`${secret()}|${ip}`).digest("hex").slice(0, 32);
  if (!(await withinLimit(inst._id, `apply:ip:${ipHash}`, PER_IP_HOURLY, 3600)) || !(await withinLimit(inst._id, "apply:day", inst.dailyLimit, 86_400))) {
    return { ok: false, error: "Too many applications right now. Please try again later or contact the school." };
  }
  const parsed = publicApplicationSchema.safeParse(raw.data);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Please check the form" };
  const { dateOfBirth, guardian, gradeLevelId, consent: _consent, ...rest } = parsed.data;
  void _consent;
  const [year, level] = await Promise.all([
    AcademicYear.findOne({ institutionId: inst._id, isCurrent: true }, "_id").lean() as unknown as Promise<{ _id: unknown } | null>,
    GradeLevel.exists({ _id: gradeLevelId, institutionId: inst._id }),
  ]);
  if (!year || !level) return { ok: false, error: "Please choose a class from the list" };
  const res = await Application.updateOne(
    { institutionId: inst._id, academicYearId: year._id, gradeLevelId, nameKey: applicantKey(rest.firstName, rest.lastName), "guardian.phone": guardian.phone, status: { $in: ["APPLIED", "SHORTLISTED", "ACCEPTED", "ENROLLED"] } },
    { $setOnInsert: { institutionId: inst._id, academicYearId: year._id, gradeLevelId, ...rest, guardian, nameKey: applicantKey(rest.firstName, rest.lastName), ...(dateOfBirth ? { dateOfBirth: new Date(`${dateOfBirth}T00:00:00Z`) } : {}), source: "PUBLIC", consentAt: new Date(), status: "APPLIED" } },
    { upsert: true },
  ).catch((e: { code?: number }) => { if (e.code === 11000) return null; throw e; });
  if (res?.upsertedId) await AuditEvent.create({ institutionId: inst._id, action: "APPLICATION_SUBMITTED_PUBLIC", entityType: "Application", entityId: String(res.upsertedId), metadata: { gradeLevelId } });
  if (res?.upsertedId) await notifyApplicationReceived(inst._id, res.upsertedId, [rest.firstName, rest.lastName].filter(Boolean).join(" "));
  return SAME;
}
