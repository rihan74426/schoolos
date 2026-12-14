import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AiUsage, AuditEvent, GradeLevel, Institution, InstitutionPolicy, Paper, Section, Subject, TeachingAssignment } from "@schoolos/db";
import { createPaper, savePaper } from "@/server/papers";
import { suggestRemake } from "@/server/ai-paper";
import { fakeProvider, type AiProvider } from "@/server/ai/provider";

// Tests swap the provider through this variable; the real getProvider runs when it is null.
let override: AiProvider | null = null;
vi.mock("@/server/ai/provider", async (importOriginal) => {
  const real = await importOriginal<typeof import("@/server/ai/provider")>();
  return { ...real, getProvider: () => override ?? real.getProvider() };
});

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const mk = (role: string, institutionId = school) => ({ membershipId: oid(), institutionId, role });
const admin = mk("ADMIN"), teacher = mk("TEACHER"), stranger = mk("TEACHER"), foreign = mk("ADMIN", other), guardian = mk("GUARDIAN");
let level: mongoose.Types.ObjectId, subject: mongoose.Types.ObjectId;

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Paper, AuditEvent, AiUsage, GradeLevel, Subject, Section, TeachingAssignment, Institution, InstitutionPolicy].map((m) => m.syncIndexes()));
  level = oid(); subject = oid();
  await GradeLevel.collection.insertOne({ _id: level, institutionId: school, name: "Five", sortOrder: 1 });
  await Subject.collection.insertOne({ _id: subject, institutionId: school, name: "Fiqh", code: "FIQ" });
  const sec = oid();
  await Section.collection.insertOne({ _id: sec, institutionId: school, gradeLevelId: level, name: "A", status: "ACTIVE" });
  await TeachingAssignment.collection.insertOne({ institutionId: school, membershipId: teacher.membershipId, sectionId: sec, subjectId: subject, status: "ACTIVE" });
  await InstitutionPolicy.collection.insertOne({ institutionId: school, version: 1, policy: {} });
}, 120_000);
beforeEach(async () => { vi.unstubAllEnvs(); override = null; await Promise.all([AiUsage.collection.deleteMany({}), AuditEvent.collection.deleteMany({})]); });
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

const make = async (who = teacher) => { const r = await createPaper(who, { gradeLevelId: String(level), subjectId: String(subject), lang: "en", layout: "WRITTEN", examName: "E", durationMinutes: 60, fullMarks: 4 }); if (!r.ok) throw new Error(r.error); return r.id; };
const req = (paperId: string, over: Record<string, unknown> = {}) => ({ paperId, kind: "SHORT", item: { text: "What is 5 plus 6?" }, mode: "NEW_NUMBERS", lang: "en", ...over });

describe("suggestRemake", () => {
  it("returns a suggestion and changes nothing on the paper", async () => {
    const id = await make();
    const before = await Paper.findOne({ _id: id, institutionId: school }).lean();
    const r = await suggestRemake(teacher, req(id));
    expect(r).toMatchObject({ ok: true, item: { text: "What is 6 plus 7?" } });
    expect(await Paper.findOne({ _id: id, institutionId: school }).lean()).toEqual(before);
    const ev = await AuditEvent.findOne({ institutionId: school, action: "AI_ITEM_SUGGESTED" }).lean();
    expect(JSON.stringify(ev)).not.toContain("plus");
  });
  it("keeps marks and part marks from the original", async () => {
    const id = await make();
    const item = { text: "Story 3", parts: [{ text: "a", marks: 3 }, { text: "b", marks: 4 }], marks: 7 };
    const r = await suggestRemake(teacher, req(id, { kind: "CREATIVE", item }));
    expect(r).toMatchObject({ ok: true, item: { marks: 7, parts: [{ marks: 3 }, { marks: 4 }] } });
  });
  it("denies strangers, other schools, guardians, non-drafts and bad ids", async () => {
    const id = await make();
    expect(await suggestRemake(stranger, req(id))).toMatchObject({ ok: false });
    expect(await suggestRemake(foreign, req(id))).toMatchObject({ ok: false });
    expect(await suggestRemake(guardian, req(id))).toMatchObject({ ok: false });
    expect(await suggestRemake(teacher, req("junk"))).toMatchObject({ ok: false });
    expect(await suggestRemake(teacher, req({ $ne: null } as never))).toMatchObject({ ok: false });
    await Paper.updateOne({ _id: id, institutionId: school }, { $set: { status: "REVIEW" } });
    expect(await suggestRemake(teacher, req(id))).toMatchObject({ ok: false, error: "Paper not found" });
    expect(await AiUsage.countDocuments({ institutionId: school })).toBe(0);
  });
  it("refuses a provider that keeps prompts", async () => {
    const id = await make();
    override = { ...fakeProvider, name: "KEEPS", zeroRetention: false };
    expect(await suggestRemake(teacher, req(id))).toEqual({ ok: false, error: "This AI provider is not approved for exam questions" });
    expect(await AiUsage.countDocuments({ institutionId: school })).toBe(0);
  });
  it("free-tier providers in the chain are never called for exam questions; a zero-retention one still works", async () => {
    vi.stubEnv("AI_PROVIDERS", "openrouter,gemini");
    vi.stubEnv("OPENROUTER_API_KEY", "k1"); vi.stubEnv("AI_OPENROUTER_MODEL", "m1");
    vi.stubEnv("GEMINI_API_KEY", "k2"); vi.stubEnv("AI_GEMINI_MODEL", "m2");
    const urls: string[] = [];
    vi.stubGlobal("fetch", async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"text":"What is 3+3?","options":["5","6","7","8"],"correctIndex":1}' } }] }), { status: 200 });
    });
    try {
      const id = await make();
      expect(await suggestRemake(teacher, req(id))).toEqual({ ok: false, error: "This AI provider is not approved for exam questions" });
      expect(urls).toEqual([]);
      expect(await AiUsage.countDocuments({ institutionId: school })).toBe(0);
      vi.stubEnv("AI_OPENROUTER_ZERO_RETENTION", "true");
      const ok = await suggestRemake(teacher, req(id));
      expect(ok.ok).toBe(true);
      expect(urls).toHaveLength(1);
      expect(urls[0]).toContain("openrouter.ai"); // gemini (not zero retention) was not used
    } finally {
      vi.unstubAllGlobals();
    }
  });
  it("gives the request back when the answer is unusable", async () => {
    const id = await make();
    override = { ...fakeProvider, remakeItem: async () => ({ raw: { text: "" }, model: "m", costMicros: 0 }) };
    expect(await suggestRemake(teacher, req(id))).toMatchObject({ ok: false });
    expect((await AiUsage.findOne({ institutionId: school }))?.requests ?? 0).toBe(0);
  });
  it("shares the monthly limit, even under a race", async () => {
    const id = await make();
    vi.stubEnv("AI_MONTHLY_REQUEST_LIMIT", "2");
    const rs = await Promise.all(Array.from({ length: 5 }, () => suggestRemake(teacher, req(id))));
    expect(rs.filter((r) => r.ok)).toHaveLength(2);
  });
  it("the saved paper only changes when the teacher saves", async () => {
    const id = await make();
    const r = await suggestRemake(teacher, req(id));
    if (!r.ok) throw new Error("setup");
    const body = { lang: "en", layout: "WRITTEN", header: { schoolName: "S", examName: "E", className: "Five", subjectName: "Fiqh" }, durationMinutes: 60, fullMarks: 4, showPartMarks: false, sections: [{ title: "Short", kind: "SHORT", marksEach: 4, items: [r.item] }] };
    expect(await savePaper(teacher, id, 1, body)).toMatchObject({ ok: true });
    expect((await Paper.findOne({ _id: id, institutionId: school }).lean() as unknown as { content: { sections: Array<{ items: Array<{ text: string }> }> } }).content.sections[0]?.items[0]?.text).toBe("What is 6 plus 7?");
  });
});
