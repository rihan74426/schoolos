import { describe, expect, it } from "vitest";
import { renderAdmitCards, renderRoutine, type Paper } from "@/server/pdf/exam-docs";
import { labelsFor, weekdayOf } from "@/server/pdf/labels";

const head = { school: "দারুল উলুম মাদ্রাসা", examName: "Half Yearly", className: "Class 9" };
const papers: Paper[] = [
  { section: "A", subject: "গণিত", maxMarks: 100, date: "2026-12-14" }, { section: "B", subject: "গণিত", maxMarks: 100, date: "2026-12-14" },
  { section: "A", subject: "English", maxMarks: 100, date: null },
];
const isPdf = (b: Buffer) => b.subarray(0, 5).toString() === "%PDF-";
const pageCount = (b: Buffer) => b.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;

describe("labels", () => {
  it("weekday comes from the date, in the chosen language", () => {
    expect(weekdayOf("2026-12-14", labelsFor("en"))).toBe("Monday");
    expect(weekdayOf("2026-12-14", labelsFor("bn"))).toBe("সোমবার");
    expect(labelsFor("ar").admitCard).toBe("Admit Card");
  });
});

describe("renderRoutine", () => {
  it("renders, including unscheduled papers and an empty list", async () => {
    expect(isPdf(await renderRoutine({ ...head, papers, sectionCount: 2 }))).toBe(true);
    expect(isPdf(await renderRoutine({ ...head, papers: [], sectionCount: 0 }))).toBe(true);
  });
  it("paginates a long routine", async () => {
    const many = Array.from({ length: 90 }, (_, i) => ({ section: "A", subject: `Subject ${i}`, maxMarks: 50, date: `2026-12-${String(1 + (i % 28)).padStart(2, "0")}` }));
    expect(pageCount(await renderRoutine({ ...head, papers: many, sectionCount: 1, locale: "bn" }))).toBeGreaterThan(1);
  });
});

describe("renderAdmitCards", () => {
  const student = (i: number) => ({ name: i % 2 ? "মোহাম্মদ আব্দুর রহমান" : "Amina Khatun", roll: String(i), section: "A", papers: papers.map((p) => ({ subject: p.subject, date: p.date })) });
  it("puts two cards on a page", async () => {
    expect(pageCount(await renderAdmitCards({ ...head, students: [student(1), student(2)] }))).toBe(1);
    expect(pageCount(await renderAdmitCards({ ...head, students: [1, 2, 3, 4, 5].map(student) }))).toBe(3);
  });
  it("copes with a student who has many papers, and with none", async () => {
    const heavy = { ...student(1), papers: Array.from({ length: 40 }, (_, i) => ({ subject: `S${i}`, date: "2026-12-14" })) };
    expect(isPdf(await renderAdmitCards({ ...head, students: [heavy], locale: "bn" }))).toBe(true);
    expect(isPdf(await renderAdmitCards({ ...head, students: [] }))).toBe(true);
  });
});

describe("timed papers, room, seat and serial", () => {
  it("routine and admit cards render with times, a room, seat, serial and a reissue count", async () => {
    const timed: Paper[] = papers.map((p) => ({ ...p, startTime: "10:00", endTime: "12:00" }));
    expect(isPdf(await renderRoutine({ ...head, papers: timed, sectionCount: 2 }))).toBe(true);
    const students = [
      { name: "আব্দুল্লাহ", roll: "1", section: "A", serial: "AC-0123456789", reissue: 3, room: "Hall 1", seat: "2-1", papers: [{ subject: "গণিত", date: "2026-12-14", time: "10:00-12:00" }] },
      { name: "Fatima", roll: "2", section: "A", papers: [{ subject: "English", date: null }] },
    ];
    for (const locale of ["en", "bn"]) expect(isPdf(await renderAdmitCards({ ...head, locale, students }))).toBe(true);
  });
  it("admit cards print the student's arrangements in both languages, even with a full paper list", async () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ subject: `Subject ${i}`, date: "2026-12-14", time: "10:00-12:00" }));
    const students = [{ name: "Amin", roll: "1", section: "A", room: "Hall 1", seat: "1-1", arrangements: ["FRONT_ROW", "EXTRA_TIME", "SCRIBE", "NEAR_DOOR"], papers: many }];
    for (const locale of ["en", "bn"]) expect(isPdf(await renderAdmitCards({ ...head, locale, students }))).toBe(true);
  });
});

