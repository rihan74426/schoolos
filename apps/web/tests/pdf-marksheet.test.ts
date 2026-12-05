import { describe, expect, it } from "vitest";
import { scriptRuns } from "@/server/pdf/kit";
import { renderMarksheet, type MarksheetRow } from "@/server/pdf/marksheet";

const row = (i: number, section = "A"): MarksheetRow => ({
  studentNumber: String(i), name: i % 2 ? "মোহাম্মদ আব্দুর রহমান" : "Amina Khatun", section,
  subjects: [{ name: "গণিত", status: "PRESENT", marks: 70 + (i % 20), passed: true }, { name: "English", status: i % 7 ? "PRESENT" : "ABSENT", marks: i % 7 ? 55 : null, passed: i % 7 ? true : false }],
  totalMarks: 125, totalMax: 200, percent: 62.5, gpa: 3.5, grade: "A-", passed: i % 7 !== 0,
});
const base = { school: "দারুল উলুম মাদ্রাসা", examName: "Half Yearly", className: "Class 9", version: 1, publishedOn: "2026-12-01" };

describe("pdf kit", () => {
  it("splits text into script runs and keeps spaces and joiners with the word", () => {
    expect(scriptRuns("Roll ১২ নাম").map((r) => r.script)).toEqual(["latin", "bn"]);
    expect(scriptRuns("ক্ষ‍ত")).toHaveLength(1);
    expect(scriptRuns("")).toEqual([]);
    expect(scriptRuns("আসবে।").map((r) => r.script)).toEqual(["bn"]); // danda stays with the Bangla font
  });
});

describe("renderMarksheet", () => {
  it("renders a valid PDF with Bangla and Latin text", async () => {
    const pdf = await renderMarksheet({ ...base, rows: [row(1), row(2)] });
    expect(pdf.subarray(0, 5).toString()).toBe("%PDF-");
    expect(pdf.length).toBeGreaterThan(5000);
  });
  it("paginates a large class and handles an empty one", async () => {
    const big = await renderMarksheet({ ...base, rows: Array.from({ length: 120 }, (_, i) => row(i + 1, i < 60 ? "A" : "B")) });
    const pages = big.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
    expect(pages).toBeGreaterThan(2);
    const empty = await renderMarksheet({ ...base, rows: [] });
    expect(empty.subarray(0, 5).toString()).toBe("%PDF-");
  });
});
