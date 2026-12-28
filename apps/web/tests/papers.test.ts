import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, GradeLevel, Institution, InstitutionPolicy, Paper, PaperTemplate, Section, Subject, TeachingAssignment } from "@schoolos/db";
import { approvePaper, archiveTemplate, clonePaper, createPaper, createTemplateFromPaper, listTemplates, paperChoices, deletePaper, exportPaperPdf, getPaper, listPapers, returnPaper, savePaper, submitPaper } from "@/server/papers";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const mk = (role: string, institutionId = school) => ({ membershipId: oid(), institutionId, role });
const admin = mk("ADMIN"), principal = mk("PRINCIPAL"), principal2 = mk("PRINCIPAL"), teacher = mk("TEACHER"), stranger = mk("TEACHER"), foreign = mk("ADMIN", other), guardian = mk("GUARDIAN");
let level: mongoose.Types.ObjectId, subject: mongoose.Types.ObjectId, otherSubject: mongoose.Types.ObjectId;

const body = (over = {}) => ({
  lang: "en", layout: "WRITTEN", header: { schoolName: "S", examName: "E", className: "Five", subjectName: "Fiqh" }, durationMinutes: 60, fullMarks: 4, showPartMarks: false,
  sections: [{ title: "Short", kind: "SHORT", marksEach: 2, items: [{ text: "a" }, { text: "b" }] }], ...over,
});

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([Paper, PaperTemplate, AuditEvent, GradeLevel, Subject, Section, TeachingAssignment, Institution, InstitutionPolicy].map((m) => m.syncIndexes()));
  level = oid(); subject = oid(); otherSubject = oid();
  await GradeLevel.collection.insertOne({ _id: level, institutionId: school, name: "Five", sortOrder: 1 });
  await Subject.collection.insertMany([{ _id: subject, institutionId: school, name: "Fiqh", code: "FIQ" }, { _id: otherSubject, institutionId: school, name: "Hadith", code: "HAD" }]);
  const sec = oid();
  await Section.collection.insertOne({ _id: sec, institutionId: school, gradeLevelId: level, name: "A", status: "ACTIVE" });
  await TeachingAssignment.collection.insertOne({ institutionId: school, membershipId: teacher.membershipId, sectionId: sec, subjectId: subject, status: "ACTIVE" });
  await InstitutionPolicy.collection.insertOne({ institutionId: school, version: 1, policy: {} });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

const input = (over = {}) => ({ gradeLevelId: String(level), subjectId: String(subject), lang: "en", layout: "WRITTEN", examName: "E", durationMinutes: 60, fullMarks: 4, ...over });
const make = async (who = teacher) => { const r = await createPaper(who, input()); if (!r.ok) throw new Error(r.error); return r.id; };

describe("papers", () => {
  it("creation and bank choices are scoped to valid assigned class/subject pairs", async () => {
    const secondLevel = oid(), secondSection = oid(), otherLevel = oid(), otherSection = oid(), outsideSubject = oid();
    await GradeLevel.collection.insertMany([
      { _id: secondLevel, institutionId: school, name: "Six", sortOrder: 2 },
      { _id: otherLevel, institutionId: other, name: "Foreign class", sortOrder: 1 },
    ]);
    await Subject.collection.insertOne({ _id: outsideSubject, institutionId: other, name: "Foreign subject", code: "FOREIGN" });
    await Section.collection.insertMany([
      { _id: secondSection, institutionId: school, gradeLevelId: secondLevel, name: "B", status: "ACTIVE" },
      { _id: otherSection, institutionId: other, gradeLevelId: otherLevel, name: "B", status: "ACTIVE" },
    ]);
    await TeachingAssignment.collection.insertMany([
      { institutionId: school, membershipId: teacher.membershipId, sectionId: secondSection, subjectId: otherSubject, status: "ACTIVE" },
      { institutionId: school, membershipId: teacher.membershipId, sectionId: secondSection, subjectId: subject, status: "ENDED" },
      // A section-wide assignment does not confer permission to write every subject.
      { institutionId: school, membershipId: stranger.membershipId, sectionId: secondSection, status: "ACTIVE" },
      // Broken legacy references must never expose another school's records.
      { institutionId: school, membershipId: stranger.membershipId, sectionId: otherSection, subjectId: outsideSubject, status: "ACTIVE" },
    ]);
    const scoped = await paperChoices(teacher);
    expect(scoped.levels.map((l) => l.id)).toEqual([String(level), String(secondLevel)]);
    expect(scoped.subjects).toEqual([
      { id: String(subject), name: "Fiqh", levelIds: [String(level)] },
      { id: String(otherSubject), name: "Hadith", levelIds: [String(secondLevel)] },
    ]);
    expect(await paperChoices(stranger)).toEqual({ levels: [], subjects: [] });
    expect(await paperChoices(guardian)).toEqual({ levels: [], subjects: [] });
    const unrestricted = await paperChoices(admin);
    expect(unrestricted.subjects).toEqual([
      { id: String(subject), name: "Fiqh", levelIds: null },
      { id: String(otherSubject), name: "Hadith", levelIds: null },
    ]);
    expect(unrestricted.levels.map((l) => l.id)).not.toContain(String(otherLevel));
    expect(await createPaper(teacher, input({ gradeLevelId: String(secondLevel), subjectId: String(subject) }))).toMatchObject({ ok: false });
  });
  it("teacher writes only for an assigned subject; admin for any", async () => {
    expect(await createPaper(teacher, input({ subjectId: String(otherSubject) }))).toMatchObject({ ok: false });
    expect(await createPaper(stranger, input())).toMatchObject({ ok: false });
    expect(await createPaper(admin, input({ subjectId: String(otherSubject) }))).toMatchObject({ ok: true });
    expect(await createPaper(guardian, input())).toMatchObject({ ok: false });
  });
  it("rejects bad ids and a class from another school", async () => {
    expect(await createPaper(admin, input({ gradeLevelId: "nope" }))).toMatchObject({ ok: false });
    expect(await createPaper(foreign, input())).toMatchObject({ ok: false });
  });
  it("school isolation: another school cannot read, save, export or list it", async () => {
    const id = await make();
    expect(await getPaper(foreign, id)).toBeNull();
    expect(await savePaper(foreign, id, 1, body())).toMatchObject({ ok: false });
    expect(await exportPaperPdf(foreign, id, { draft: true })).toMatchObject({ ok: false });
    expect(await listPapers(foreign)).toEqual([]);
    expect(await getPaper(admin, "bad")).toBeNull();
  });
  it("a teacher sees only own papers; admin sees all", async () => {
    const id = await make();
    expect((await listPapers(stranger)).length).toBe(0);
    expect(await listPapers(admin)).toEqual(expect.arrayContaining([expect.objectContaining({ id, className: "Five", subjectName: "Fiqh", examName: "E", fullMarks: 4, status: "DRAFT" })]));
  });
  it("save is guarded by version; stale save fails", async () => {
    const id = await make();
    const doc = await Paper.findOne({ _id: id, institutionId: school }).lean() as unknown as { version: number };
    const [a, b] = await Promise.all([savePaper(teacher, id, doc.version, body()), savePaper(teacher, id, doc.version, body())]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
  });
  it("submit needs passing marks; approve needs role; only approved prints", async () => {
    const id = await make();
    expect(await submitPaper(teacher, id)).toMatchObject({ ok: false }); // no sections, marks 0 of 4
    const v = (await Paper.findOne({ _id: id, institutionId: school }).lean() as unknown as { version: number }).version;
    expect(await savePaper(teacher, id, v, body())).toMatchObject({ ok: true });
    expect(await submitPaper(teacher, id)).toMatchObject({ ok: true });
    expect(await savePaper(teacher, id, v + 1, body())).toMatchObject({ ok: false }); // locked in REVIEW
    expect(await approvePaper(teacher, id)).toMatchObject({ ok: false });
    expect(await exportPaperPdf(admin, id)).toMatchObject({ ok: false });
    expect(await approvePaper(admin, id)).toMatchObject({ ok: true });
    const pdf = await exportPaperPdf(teacher, id);
    expect(pdf.ok && pdf.pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(await approvePaper(admin, id)).toMatchObject({ ok: false }); // already approved
    expect(await returnPaper(admin, id, "no")).toMatchObject({ ok: false });
    expect(await returnPaper(admin, id, "fix section two")).toMatchObject({ ok: true });
    expect(await deletePaper(teacher, id)).toMatchObject({ ok: true });
    const actions = (await AuditEvent.find({ institutionId: school, entityId: id }).lean() as unknown as Array<{ action: string }>).map((e) => e.action);
    expect(actions).toEqual(expect.arrayContaining(["PAPER_CREATED", "PAPER_SUBMITTED", "PAPER_APPROVED", "PAPER_EXPORTED", "PAPER_REOPENED"]));
  });
  it("an author cannot approve their own paper unless OWNER/ADMIN, who is audited", async () => {
    const submitted = async (who: typeof admin) => {
      const id = await make(who);
      const v = (await Paper.findOne({ _id: id, institutionId: school }).lean() as unknown as { version: number }).version;
      await savePaper(who, id, v, body());
      expect(await submitPaper(who, id)).toMatchObject({ ok: true });
      return id;
    };
    const byPrincipal = await submitted(principal);
    expect(await approvePaper(principal, byPrincipal)).toMatchObject({ ok: false, error: expect.stringContaining("Another approver") });
    expect(await approvePaper(principal2, byPrincipal)).toMatchObject({ ok: true });
    const byAdmin = await submitted(admin);
    expect(await approvePaper(admin, byAdmin)).toMatchObject({ ok: true });
    const ev = (await AuditEvent.findOne({ institutionId: school, entityId: byAdmin, action: "PAPER_APPROVED" }).lean()) as unknown as { metadata: { selfApproved?: boolean } };
    expect(ev.metadata.selfApproved).toBe(true);
  });
  it("a paper edited behind the app's back after approval cannot be printed", async () => {
    const id = await make();
    const v = (await Paper.findOne({ _id: id, institutionId: school }).lean() as unknown as { version: number }).version;
    await savePaper(teacher, id, v, body());
    await submitPaper(teacher, id);
    expect(await approvePaper(admin, id)).toMatchObject({ ok: true });
    expect(await exportPaperPdf(teacher, id)).toMatchObject({ ok: true });
    await Paper.collection.updateOne({ _id: new mongoose.Types.ObjectId(id), institutionId: school }, { $set: { "content.header.examName": "Tampered" } });
    expect(await exportPaperPdf(teacher, id)).toMatchObject({ ok: false, error: expect.stringContaining("changed after approval") });
  });
  it("clone makes a new draft owned by the actor", async () => {
    const id = await make();
    const c = await clonePaper(admin, id);
    expect(c).toMatchObject({ ok: true });
    expect(await clonePaper(foreign, id)).toMatchObject({ ok: false });
  });
});

describe("paper templates", () => {
  const structure = body({ fullMarks: 6, durationMinutes: 90, sections: [{ title: "Short", kind: "SHORT", marksEach: 2, answerCount: 3, items: [{ text: "q1" }, { text: "q2" }, { text: "q3" }, { text: "q4" }] }] });
  it("saves structure without questions or names; teachers cannot", async () => {
    const id = await make();
    const v = (await Paper.findOne({ _id: id, institutionId: school }).lean() as unknown as { version: number }).version;
    await savePaper(teacher, id, v, structure);
    expect(await createTemplateFromPaper(teacher, id, "Annual")).toMatchObject({ ok: false });
    expect(await createTemplateFromPaper(admin, id, "x")).toMatchObject({ ok: false });
    const t = await createTemplateFromPaper(admin, id, "Annual");
    expect(t).toMatchObject({ ok: true });
    expect(await createTemplateFromPaper(admin, id, "annual")).toMatchObject({ ok: false }); // same name, any case
    const row = await PaperTemplate.findOne({ institutionId: school, name: "Annual" }).lean() as unknown as { structure: { sections: Array<{ items: unknown[] }>; header: { className: string } } };
    expect(row.structure.sections[0].items).toEqual([]);
    expect(row.structure.header.className).toBe("");
  });
  it("creating from a template copies the structure over the form values; other schools cannot use it", async () => {
    const [t] = await listTemplates(admin);
    const made = await createPaper(teacher, input({ templateId: t.id, fullMarks: 99, durationMinutes: 5 }));
    expect(made).toMatchObject({ ok: true });
    const g = await getPaper(teacher, (made as { id: string }).id);
    expect(g?.paper.content).toMatchObject({ fullMarks: 6, durationMinutes: 90, header: { className: "Five", subjectName: "Fiqh" } });
    expect(g?.paper.content.sections).toHaveLength(1);
    expect(g?.check.ok).toBe(false); // empty until questions are added
    expect(await createPaper(foreign, input({ templateId: t.id }))).toMatchObject({ ok: false });
    expect(await createPaper(teacher, input({ templateId: "bad" }))).toMatchObject({ ok: false });
    expect(await listTemplates(foreign)).toEqual([]);
  });
  it("archive needs role and school; archived template is unusable", async () => {
    const [t] = await listTemplates(admin);
    expect(await archiveTemplate(teacher, t.id)).toMatchObject({ ok: false });
    expect(await archiveTemplate(foreign, t.id)).toMatchObject({ ok: false });
    expect(await archiveTemplate(admin, t.id)).toMatchObject({ ok: true });
    expect(await createPaper(teacher, input({ templateId: t.id }))).toMatchObject({ ok: false });
  });
});

describe("papers from a built-in pattern", () => {
  it("fills sections, marks and language from the pattern; questions stay empty", async () => {
    const r = await createPaper(admin, input({ patternId: "c68", durationMinutes: 90, fullMarks: 7, lang: "en" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const got = await getPaper(admin, r.id);
    const c = got!.paper.content;
    expect(c.lang).toBe("bn");
    expect(c.fullMarks).toBe(100);
    expect(c.durationMinutes).toBe(90);
    expect(c.header).toMatchObject({ className: "Five", subjectName: "Fiqh" });
    expect(c.sections).toHaveLength(2);
    expect(got!.check.total).toBe(100);
    expect(got!.check.ok).toBe(false); // empty questions keep submit blocked
    expect((await submitPaper(admin, r.id)).ok).toBe(false);
  });
  it("auto picks by class and subject names; an unknown pattern is refused", async () => {
    const r = await createPaper(admin, input({ patternId: "auto" }));
    expect(r.ok).toBe(true);
    if (r.ok) expect((await getPaper(admin, r.id))!.paper.content.sections).toHaveLength(6); // islamic: Fiqh
    expect(await createPaper(admin, input({ patternId: "nope" }))).toMatchObject({ ok: false });
  });
  it("a pattern does not widen who may write", async () => {
    expect(await createPaper(stranger, input({ patternId: "c35" }))).toMatchObject({ ok: false });
    expect(await createPaper(teacher, input({ patternId: "c35", subjectId: String(otherSubject) }))).toMatchObject({ ok: false });
    expect(await createPaper(foreign, input({ patternId: "c35" }))).toMatchObject({ ok: false });
  });
  it("the pattern paper can be saved back unchanged", async () => {
    const r = await createPaper(teacher, input({ patternId: "c35" }));
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const got = await getPaper(teacher, r.id);
    expect(await savePaper(teacher, r.id, got!.paper.version, got!.paper.content)).toMatchObject({ ok: true });
  });
});
