import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import mongoose from "mongoose";
import { buildInitialPolicy } from "@schoolos/core";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, Application, AuditEvent, GradeLevel, Institution, InAppNotice, InstitutionPolicy, Membership, RateLimit } from "@schoolos/db";
import { getPublicForm, issueToken, submitPublicApplication } from "@/server/public-admission";
import { withinLimit } from "@/server/rate-limit";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), closed = oid(), level = oid();
const policy = (enabled: boolean, dailyLimit = 50) => ({ ...buildInitialPolicy(), admissions: { publicForm: { enabled, dailyLimit } } });

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Application, RateLimit, AuditEvent, GradeLevel, AcademicYear, Institution, InstitutionPolicy, InAppNotice, Membership].map((m) => m.syncIndexes()));
  await Institution.collection.insertMany([{ _id: school, name: "Open School", slug: "open" }, { _id: closed, name: "Closed School", slug: "closed" }]);
  await InstitutionPolicy.collection.insertMany([{ institutionId: school, version: 1, policy: policy(true) }, { institutionId: closed, version: 1, policy: policy(false) }]);
  await Membership.collection.insertMany([
    { institutionId: school, clerkUserId: "u1", role: "ADMIN", active: true },
    { institutionId: school, clerkUserId: "u2", role: "TEACHER", active: true },
    { institutionId: school, clerkUserId: "u3", role: "PRINCIPAL", active: false },
    { institutionId: closed, clerkUserId: "u4", role: "ADMIN", active: true },
  ]);
  await GradeLevel.collection.insertOne({ _id: level, institutionId: school, name: "Five", sortOrder: 1 });
  await AcademicYear.collection.insertOne({ institutionId: school, name: "2026", isCurrent: true });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); vi.unstubAllEnvs(); });
beforeEach(async () => { vi.stubEnv("PUBLIC_FORM_SECRET", "s3cret"); await RateLimit.collection.deleteMany({}); });

const old = () => issueToken(String(school), Date.now() - 10_000);
const body = (over: Record<string, unknown> = {}, name = "Amina") => ({
  token: old(), website: "",
  data: { firstName: name, gradeLevelId: String(level), guardian: { fullName: "Karim", phone: "01712345678" }, consent: true, ...over },
});

describe("public admission", () => {
  it("form is hidden when disabled, unknown, or secret missing", async () => {
    expect(await getPublicForm("closed")).toBeNull();
    expect(await getPublicForm("nope")).toBeNull();
    expect(await getPublicForm("BAD SLUG!")).toBeNull();
    expect(await getPublicForm("open")).toMatchObject({ schoolName: "Open School" });
    vi.stubEnv("PUBLIC_FORM_SECRET", "");
    expect(await getPublicForm("open")).toBeNull();
  });
  it("creates an APPLIED public application with consent, audited, without actor", async () => {
    expect(await submitPublicApplication("open", body(), "1.1.1.1")).toEqual({ ok: true });
    const a = await Application.findOne({ institutionId: school }).lean() as unknown as { status: string; source: string; consentAt: Date };
    expect(a).toMatchObject({ status: "APPLIED", source: "PUBLIC" });
    expect(a.consentAt).toBeInstanceOf(Date);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "APPLICATION_SUBMITTED_PUBLIC" })).toBe(1);
  });
  it("tells active admissions staff of that school once, not teachers, inactive or other schools", async () => {
    const notes = (await InAppNotice.find({ institutionId: school, kind: "APPLICATION_RECEIVED" }).lean()) as unknown as Array<{ title: string }>;
    expect(notes).toHaveLength(1); // only the active ADMIN
    expect(notes[0].title).toBe("Amina");
    expect(await InAppNotice.countDocuments({ institutionId: closed })).toBe(0);
    await submitPublicApplication("open", body(), "1.1.1.9"); // duplicate: no second note
    expect(await InAppNotice.countDocuments({ institutionId: school, kind: "APPLICATION_RECEIVED" })).toBe(1);
  });
  it("a closed school takes nothing", async () => {
    expect(await submitPublicApplication("closed", body(), "1.1.1.2")).toMatchObject({ ok: false });
  });
  it("honeypot, bad token and missing consent store nothing", async () => {
    const before = await Application.collection.countDocuments({});
    expect(await submitPublicApplication("open", { ...body(), website: "http://spam" }, "2.2.2.2")).toEqual({ ok: true });
    expect(await submitPublicApplication("open", { ...body(), token: "1.x" }, "2.2.2.2")).toMatchObject({ ok: false });
    expect(await submitPublicApplication("open", { ...body(), token: issueToken(String(school), Date.now()) }, "2.2.2.2")).toMatchObject({ ok: false }); // too fast
    expect(await submitPublicApplication("open", body({ consent: false }, "NoConsent"), "2.2.2.2")).toMatchObject({ ok: false });
    expect(await Application.collection.countDocuments({})).toBe(before);
  });
  it("class from another school or operators are refused", async () => {
    expect(await submitPublicApplication("open", body({ gradeLevelId: String(oid()) }, "Other"), "3.3.3.3")).toMatchObject({ ok: false });
    expect(await submitPublicApplication("open", body({ gradeLevelId: { $ne: 1 } }, "Op"), "3.3.3.3")).toMatchObject({ ok: false });
  });
  it("a duplicate looks like success but stores one row, even in parallel", async () => {
    await Application.collection.deleteMany({});
    const rs = await Promise.all([1, 2, 3].map((i) => submitPublicApplication("open", body({}, "Dup"), `9.9.9.${i}`)));
    expect(rs.every((r) => r.ok)).toBe(true);
    expect(await Application.countDocuments({ institutionId: school, nameKey: /dup/ })).toBe(1);
  });
  it("limits per IP and per school per day", async () => {
    await Application.collection.deleteMany({});
    for (let i = 0; i < 5; i++) expect(await submitPublicApplication("open", body({}, `Ip${i}`), "7.7.7.7")).toMatchObject({ ok: true });
    expect(await submitPublicApplication("open", body({}, "Ip6"), "7.7.7.7")).toMatchObject({ ok: false });
    await RateLimit.collection.deleteMany({});
    await InstitutionPolicy.collection.updateOne({ institutionId: school }, { $set: { policy: policy(true, 3) } });
    for (let i = 0; i < 3; i++) await submitPublicApplication("open", body({}, `Day${i}`), `8.8.8.${i}`);
    expect(await submitPublicApplication("open", body({}, "Day4"), "8.8.8.9")).toMatchObject({ ok: false }); // dailyLimit 3
    await InstitutionPolicy.collection.updateOne({ institutionId: school }, { $set: { policy: policy(true) } });
  });
});

describe("withinLimit", () => {
  it("counts per window and survives a race on the first hit", async () => {
    const rs = await Promise.all(Array.from({ length: 6 }, () => withinLimit(school, "t:race", 4, 60, 1_800_000_000_000)));
    expect(rs.filter(Boolean)).toHaveLength(4);
    expect(await withinLimit(school, "t:race", 4, 60, 1_800_000_000_000 + 61_000)).toBe(true); // next window
    expect(await withinLimit(closed, "t:race", 1, 60, 1_800_000_000_000)).toBe(true); // other school, own counter
  });
});
