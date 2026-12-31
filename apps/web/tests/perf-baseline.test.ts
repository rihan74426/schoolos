import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { buildInitialPolicy } from "@schoolos/core";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AcademicYear, AttendanceSession, Assessment, Exam, ExamSeat, GradeLevel, InstitutionPolicy, Invoice, ResultSnapshot, Room, Section, Student } from "@schoolos/db";
import { getKpis } from "@/server/dashboard";
import { listStudents } from "@/server/students";
import { getRoster, sectionsMissingAttendance } from "@/server/attendance";
import { collectionSummary, listInvoices, overdueInvoiceCount } from "@/server/invoices";
import { getResults } from "@/server/results";
import { examCandidates } from "@/server/candidates";
import { getSeatingPlan } from "@/server/seating";
import { todayInDhaka } from "@/server/dates";

// A pilot-sized school (24 sections, 600 students, 3,600 invoices, 1,440 attendance days) plus a second school of the same
// size, so every read also proves it ignores the neighbour. Prints one line per read: median ms and number of database calls.
// The limits are loose on purpose (shared CI machines); the printed numbers are the baseline, kept in docs/PROGRESS.md.
let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const SECTIONS = 24, PER = 25, PERIODS = 6, DAYS = 60;
const schools = [oid(), oid()];
const [school] = schools;
const principal = { institutionId: school, membershipId: oid(), role: "PRINCIPAL" };
const ids = { exam: oid(), firstSection: oid(), firstGrade: oid() };
const today = todayInDhaka();
const dayN = (n: number) => new Date(Date.parse(`${today}T00:00:00Z`) - n * 86_400_000).toISOString().slice(0, 10);

let calls = 0;
mongoose.set("debug", () => { calls += 1; });

// Latency is about (sequential waves) x (round trip), not the number of queries: parallel queries cost one round trip.
// A wave is a group of commands that overlap in time; the next wave starts only after the previous one answered.
const DATA = new Set(["find", "aggregate", "count", "distinct", "insert", "update", "delete", "findAndModify", "getMore"]);
let spans: Array<[number, number]> = [];
const open = new Map<number, number>();
function watchCommands() {
  const client = mongoose.connection.getClient();
  client.on("commandStarted", (e) => { if (DATA.has(e.commandName)) open.set(e.requestId, performance.now()); });
  const done = (e: { requestId: number }) => { const s = open.get(e.requestId); if (s !== undefined) { spans.push([s, performance.now()]); open.delete(e.requestId); } };
  client.on("commandSucceeded", done);
  client.on("commandFailed", done);
}
function waveCount(list: Array<[number, number]>) {
  const sorted = [...list].sort((a, b) => a[0] - b[0]);
  let waves = 0, end = -1;
  for (const [s, e] of sorted) { if (s >= end) { waves += 1; end = e; } else end = Math.max(end, e); }
  return waves;
}

async function measure<T>(name: string, fn: () => Promise<T>, limitMs: number, limitCalls: number, limitWaves = 12) {
  await fn(); // warm up the connection and plans
  const runs: Array<{ ms: number; calls: number; waves: number }> = [];
  for (let i = 0; i < 5; i++) {
    calls = 0;
    spans = [];
    const t0 = performance.now();
    await fn();
    runs.push({ ms: performance.now() - t0, calls, waves: waveCount(spans) });
  }
  runs.sort((a, b) => a.ms - b.ms);
  const mid = runs[2];
  console.log(`PERF ${name.padEnd(34)} ${mid.ms.toFixed(0).padStart(5)} ms  ${String(mid.calls).padStart(3)} db calls  ${String(mid.waves).padStart(2)} waves`);
  expect(mid.ms, `${name} took ${mid.ms.toFixed(0)} ms`).toBeLessThan(limitMs);
  expect(mid.calls, `${name} made ${mid.calls} db calls`).toBeLessThanOrEqual(limitCalls);
  expect(mid.waves, `${name} needs ${mid.waves} sequential round trips`).toBeLessThanOrEqual(limitWaves);
}

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri(), { monitorCommands: true });
  watchCommands();
  await Promise.all([Student, Invoice, AttendanceSession, Section, ExamSeat, Assessment, ResultSnapshot].map((m) => m.syncIndexes()));
  for (const inst of schools) {
    // Without a policy, collectionSummary exits before it reads any invoices.
    const fees = { currency: "BDT", lateFee: { mode: "FLAT", flatMinor: 10000, graceDays: 2 }, scholarshipCapPercent: 50 };
    await InstitutionPolicy.create({ institutionId: inst, policy: buildInitialPolicy("bd-school", { fees, calendar: { termsPerYear: 3, weekendDays: [] } }), version: 1 });
    const year = oid(), grade = oid(), plan = oid();
    await AcademicYear.collection.insertOne({ _id: year, institutionId: inst, name: "2026", startsOn: "2026-01-01", endsOn: "2026-12-31", isCurrent: true });
    await GradeLevel.collection.insertOne({ _id: grade, institutionId: inst, name: "Class 6", sortOrder: 6 });
    const sections = Array.from({ length: SECTIONS }, (_, i) => ({ _id: inst === school && i === 0 ? ids.firstSection : oid(), institutionId: inst, academicYearId: year, gradeLevelId: grade, name: `S${i}`, status: "ACTIVE" }));
    await Section.collection.insertMany(sections);
    const students = sections.flatMap((s, si) => Array.from({ length: PER }, (_, k) => ({ _id: oid(), institutionId: inst, studentNumber: `${si}-${k}`, firstName: `Kid${si}x${k}`, lastName: "Khan", sectionId: s._id, status: "ACTIVE" })));
    await Student.collection.insertMany(students);
    await Invoice.collection.insertMany(students.flatMap((st, i) => Array.from({ length: PERIODS }, (_, p) => ({
      _id: oid(), institutionId: inst, studentId: st._id, planId: plan, invoiceNumber: `INV-${i}-${p}`, period: `2026-${String(p + 1).padStart(2, "0")}`, dueDate: dayN(p < 4 ? 90 : 7),
      status: p < 4 ? "PAID" : "OPEN", lines: [{ title: "Tuition", amountMinor: 150000 }], subtotalMinor: 150000, discountMinor: 0, lateRemitMinor: 0, paidMinor: p < 4 ? 150000 : 0,
    }))));
    const recorder = oid();
    await AttendanceSession.collection.insertMany(sections.flatMap((s, si) => Array.from({ length: DAYS }, (_, d) => ({
      _id: oid(), institutionId: inst, sectionId: s._id, date: dayN(d), status: "ACTIVE", recordedByMembershipId: recorder, submittedAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
      entries: students.slice(si * PER, si * PER + PER).map((st, k) => ({ studentId: st._id, status: k % 9 === 0 ? "ABSENT" : "PRESENT" })),
    }))));
    if (inst === school) {
      ids.firstGrade = grade;
      // one exam over 8 sections x 5 subjects, published with 200 results, plus a seating plan for those 200
      const subjects = Array.from({ length: 5 }, () => oid());
      await Exam.collection.insertOne({ _id: ids.exam, institutionId: inst, name: "Annual", status: "PUBLISHED", resultVersion: 1, passRule: "ALL_SUBJECTS", academicYearId: year, gradeLevelId: grade, publishedAt: new Date() });
      await Assessment.collection.insertMany(sections.slice(0, 8).flatMap((s) => subjects.map((sub) => ({ _id: oid(), institutionId: inst, examId: ids.exam, sectionId: s._id, subjectId: sub, maxMarks: 100 }))));
      const cands = students.slice(0, 8 * PER);
      await ResultSnapshot.collection.insertOne({ _id: oid(), institutionId: inst, examId: ids.exam, version: 1, examName: "Annual", scheme: {}, publishedAt: new Date(), results: cands.map((st, i) => ({ studentId: String(st._id), sectionId: String(st.sectionId), studentNumber: st.studentNumber, name: st.firstName, passed: i % 7 !== 0, subjects: [] })) });
      const rooms = Array.from({ length: 4 }, (_, i) => ({ _id: oid(), institutionId: inst, name: `Hall ${i}`, nameKey: `hall ${i}`, capacity: 60, rows: 6, columns: 10, status: "ACTIVE" }));
      await Room.collection.insertMany(rooms);
      await ExamSeat.collection.insertMany(cands.map((st, i) => ({ institutionId: inst, examId: ids.exam, studentId: st._id, roomId: rooms[Math.floor(i / 50)]._id, row: Math.floor((i % 50) / 10) + 1, column: (i % 10) + 1 })));
    }
  }
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("pilot-size baseline (600 students, 24 sections)", () => {
  it("dashboard, lists and registers stay inside generous limits", async () => {
    await measure("dashboard KPIs (principal)", () => getKpis(principal), 1500, 60);
    await measure("student list, first page", () => listStudents(principal, { page: 1 }), 1000, 15);
    await measure("student search by name", () => listStudents(principal, { q: "Kid7x3", page: 1 }), 1000, 15);
    await measure("attendance register (one section)", () => getRoster(principal, String(ids.firstSection), today), 1000, 15);
    await measure("sections missing attendance today", () => sectionsMissingAttendance(principal, today), 1000, 15);
  }, 120_000);

  it("fees, exams and results stay inside generous limits", async () => {
    await measure("invoice list", () => listInvoices(principal, {}), 1500, 15);
    // Validate the real path runs, rather than timing the no-policy early return.
    expect((await collectionSummary(principal)).invoices).toBe(SECTIONS * PER * PERIODS);
    expect(await overdueInvoiceCount(principal)).toBe(SECTIONS * PER * 2);
    expect((await getKpis(principal)).find((k) => k.key === "overdue")?.value).toBe(String(SECTIONS * PER * 2));
    await measure("overdue dashboard count", () => overdueInvoiceCount(principal), 2000, 20, 4);
    await measure("fee collection summary", () => collectionSummary(principal), 2000, 20, 4);
    await measure("exam candidates (200)", () => examCandidates(school, ids.exam), 1000, 10);
    await measure("seating plan (200 seats)", () => getSeatingPlan(principal, String(ids.exam)), 1500, 20, 6);
    await measure("published results (200 rows)", () => getResults(principal, String(ids.exam)), 1500, 15);
  }, 120_000);

  it("the hot filters use an index, not a collection scan", async () => {
    const plans: Array<[string, { find: (f: object) => { explain: (v: string) => Promise<unknown> } }, object]> = [
      ["Student by section + status", Student.collection as never, { institutionId: school, sectionId: ids.firstSection, status: "ACTIVE" }],
      ["Invoice by period + status", Invoice.collection as never, { institutionId: school, period: "2026-05", status: "OPEN" }],
      ["Invoice overdue (status + due)", Invoice.collection as never, { institutionId: school, status: "OPEN", dueDate: { $lt: today } }],
      ["Invoice by student", Invoice.collection as never, { institutionId: school, studentId: oid() }],
      ["Attendance by section + date", AttendanceSession.collection as never, { institutionId: school, sectionId: ids.firstSection, date: today }],
      ["Attendance by date + status", AttendanceSession.collection as never, { institutionId: school, date: today, status: "ACTIVE" }],
      ["Seat by exam", ExamSeat.collection as never, { institutionId: school, examId: ids.exam }],
      ["Assessment by exam", Assessment.collection as never, { institutionId: school, examId: ids.exam }],
    ];
    const scans: string[] = [];
    for (const [name, coll, filter] of plans) {
      const explained = JSON.stringify(await coll.find(filter).explain("queryPlanner"));
      const scan = explained.includes('"COLLSCAN"');
      console.log(`PLAN ${name.padEnd(32)} ${scan ? "COLLECTION SCAN" : "index"}`);
      if (scan) scans.push(name);
    }
    expect(scans).toEqual([]);
  });
});
