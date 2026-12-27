import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AiDraft, AiUsage, AuditEvent, ClassSubject, GradeLevel, Subject, Syllabus } from "@schoolos/db";
import { approveSyllabusDraft, listSyllabusDrafts, rejectSyllabusDraft, requestSyllabusDraft } from "@/server/ai-syllabus";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
let grade: mongoose.Types.ObjectId, math: mongoose.Types.ObjectId, art: mongoose.Types.ObjectId;
const req = (o: Record<string, unknown> = {}) => ({ gradeLevelId: String(grade), subjectId: String(math), chapterCount: 3, ...o });
const approval = (o: Record<string, unknown> = {}) => ({
  gradeLevelId: String(grade), subjectId: String(math), startsOn: "2026-01-04", endsOn: "2026-06-27", periodsPerWeek: 5,
  chapters: [{ title: "Edited", periods: 10 }], ...o,
});

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([AiDraft, AiUsage, Syllabus].map((m) => m.syncIndexes()));
  grade = (await GradeLevel.create({ institutionId: school, name: "Class 6" }))._id;
  [math, art] = (await Subject.create([{ institutionId: school, code: "MTH", name: "Math" }, { institutionId: school, code: "ART", name: "Art" }])).map((s: { _id: unknown }) => s._id);
  await ClassSubject.create({ institutionId: school, gradeLevelId: grade, subjectId: math, defaultMaxMarks: 100 });
  await AcademicYear.create({ institutionId: school, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
});
beforeEach(async () => { vi.unstubAllEnvs(); await Promise.all([AiDraft.collection.deleteMany({}), AiUsage.collection.deleteMany({}), Syllabus.collection.deleteMany({}), AuditEvent.collection.deleteMany({})]); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("requestSyllabusDraft", () => {
  it("makes a DRAFT only: nothing live changes", async () => {
    const r = await requestSyllabusDraft(req(), admin);
    expect(r.ok).toBe(true);
    expect(await Syllabus.countDocuments({ institutionId: school })).toBe(0);
    expect(await AiDraft.countDocuments({ institutionId: school, status: "DRAFT" })).toBe(1);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "AI_DRAFT_CREATED" })).toBe(1);
  });
  it("rejects bad ids, operator ids, wrong class/subject pairs and other schools", async () => {
    expect(await requestSyllabusDraft(req({ subjectId: { $ne: null } }), admin)).toMatchObject({ ok: false });
    expect(await requestSyllabusDraft(req({ subjectId: "junk" }), admin)).toMatchObject({ ok: false });
    expect(await requestSyllabusDraft(req({ subjectId: String(art) }), admin)).toMatchObject({ ok: false, error: "That subject is not set up for this class" });
    expect(await requestSyllabusDraft(req(), { ...admin, institutionId: other })).toMatchObject({ ok: false });
    expect(await AiUsage.countDocuments({ institutionId: school })).toBe(0);
  });
  it("stops at the monthly limit, even under a race", async () => {
    vi.stubEnv("AI_MONTHLY_REQUEST_LIMIT", "2");
    const rs = await Promise.all(Array.from({ length: 5 }, () => requestSyllabusDraft(req(), admin)));
    expect(rs.filter((r) => r.ok)).toHaveLength(2);
    expect(rs.find((r) => !r.ok)).toMatchObject({ error: "This month's AI limit is used up" });
    expect((await AiUsage.findOne({ institutionId: school }))?.requests).toBe(2);
  });
  it("falls back to the next configured provider when the first fails, and audits who answered", async () => {
    vi.stubEnv("AI_PROVIDERS", "openrouter,gemini");
    vi.stubEnv("OPENROUTER_API_KEY", "k1"); vi.stubEnv("AI_OPENROUTER_MODEL", "m1");
    vi.stubEnv("GEMINI_API_KEY", "k2"); vi.stubEnv("AI_GEMINI_MODEL", "m2");
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      calls.push(url);
      if (url.includes("openrouter")) return new Response("busy", { status: 429 });
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"chapters":[{"title":"One","periods":4}]}' }] } }] }), { status: 200 });
    });
    try {
      const r = await requestSyllabusDraft(req(), admin);
      expect(r.ok).toBe(true);
      expect(calls).toHaveLength(2);
      expect(await AiDraft.findOne({ institutionId: school, provider: "gemini" })).toBeTruthy();
      expect(await AuditEvent.findOne({ institutionId: school, action: "AI_DRAFT_CREATED", "metadata.provider": "gemini" })).toMatchObject({ metadata: { fallbackFrom: ["openrouter:http_429"] } });
      expect(JSON.stringify(await AuditEvent.find({ institutionId: school }).lean())).not.toMatch(/k1|k2/);
      // Every provider down: nothing saved and the monthly request is given back.
      const before = (await AiUsage.findOne({ institutionId: school }))?.requests ?? 0;
      vi.stubGlobal("fetch", async () => new Response("down", { status: 500 }));
      expect(await requestSyllabusDraft(req(), admin)).toEqual({ ok: false, error: "The AI provider failed. Try again later." });
      expect((await AiUsage.findOne({ institutionId: school }))?.requests).toBe(before);
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("refuses the fake provider in production", async () => {
    vi.stubEnv("NODE_ENV", "production");
    expect(await requestSyllabusDraft(req(), admin)).toEqual({ ok: false, error: "AI is not set up yet" });
  });
});

describe("approve and reject", () => {
  it("applies the human's edited chapters through the normal syllabus service, once", async () => {
    const r = await requestSyllabusDraft(req(), admin);
    if (!r.ok) throw new Error("setup");
    expect(await approveSyllabusDraft(r.draftId, approval(), admin)).toEqual({ ok: true });
    expect((await Syllabus.findOne({ institutionId: school }))?.chapters[0]?.title).toBe("Edited");
    expect(await AuditEvent.findOne({ institutionId: school, action: "AI_DRAFT_APPROVED" })).toMatchObject({ metadata: { edited: true } });
    expect(await approveSyllabusDraft(r.draftId, approval(), admin)).toMatchObject({ ok: false });
  });
  it("a double approval race saves once", async () => {
    const r = await requestSyllabusDraft(req(), admin);
    if (!r.ok) throw new Error("setup");
    const rs = await Promise.all([approveSyllabusDraft(r.draftId, approval(), admin), approveSyllabusDraft(r.draftId, approval(), admin)]);
    expect(rs.filter((x) => x.ok)).toHaveLength(1);
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "AI_DRAFT_APPROVED" })).toBe(1);
  });
  it("a failed save puts the draft back so nothing is lost", async () => {
    const r = await requestSyllabusDraft(req(), admin);
    if (!r.ok) throw new Error("setup");
    expect(await approveSyllabusDraft(r.draftId, approval({ startsOn: "2025-01-01" }), admin)).toMatchObject({ ok: false });
    expect((await AiDraft.findOne({ _id: r.draftId, institutionId: school }))?.status).toBe("DRAFT");
  });
  it("never crosses schools and rejects bad ids", async () => {
    const r = await requestSyllabusDraft(req(), admin);
    if (!r.ok) throw new Error("setup");
    expect(await approveSyllabusDraft(r.draftId, approval(), { ...admin, institutionId: other })).toMatchObject({ ok: false });
    expect(await rejectSyllabusDraft(r.draftId, { ...admin, institutionId: other })).toMatchObject({ ok: false });
    expect(await approveSyllabusDraft({ $ne: null }, approval(), admin)).toMatchObject({ ok: false });
    expect(await rejectSyllabusDraft("junk", admin)).toMatchObject({ ok: false });
    expect(await listSyllabusDrafts(other, String(grade), String(math))).toEqual([]);
    expect(await listSyllabusDrafts(school, "junk", String(math))).toEqual([]);
  });
  it("reject discards and is audited", async () => {
    const r = await requestSyllabusDraft(req(), admin);
    if (!r.ok) throw new Error("setup");
    expect(await rejectSyllabusDraft(r.draftId, admin)).toEqual({ ok: true });
    expect(await rejectSyllabusDraft(r.draftId, admin)).toMatchObject({ ok: false });
    expect(await listSyllabusDrafts(school, String(grade), String(math))).toEqual([]);
  });
});
