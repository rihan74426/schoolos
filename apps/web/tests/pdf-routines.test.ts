import { describe, expect, it } from "vitest";
import { renderClassRoutines, renderMaster, renderTeacherSheet, renderTeacherWeek } from "@/server/pdf/routines";
import { scriptRuns } from "@/server/pdf/kit";
import { effectDate, labelsFor, num, ordinal, weekOrder } from "@/server/pdf/labels";

const isPdf = (b: Buffer) => b.subarray(0, 5).toString() === "%PDF-";
const pageCount = (b: Buffer) => b.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
const bn = labelsFor("bn"), en = labelsFor("en");

describe("labels", () => {
  it("Bangla ordinals and digits, English ordinals", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((n) => ordinal(n, bn))).toEqual(["১ম", "২য়", "৩য়", "৪র্থ", "৫ম", "৬ষ্ঠ", "৭ম", "৮ম"]);
    expect(ordinal(11, bn)).toBe("১১তম");
    expect([1, 2, 3, 4, 11, 12, 13, 21].map((n) => ordinal(n, en))).toEqual(["1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st"]);
    expect(num("8.40", bn)).toBe("৮.৪০");
    expect(num("8.40", en)).toBe("8.40");
  });
  it("week starts Saturday and skips weekends; effect date is dd/mm/yy", () => {
    expect(weekOrder([0, 1, 2, 3, 4, 5, 6])).toEqual([6, 0, 1, 2, 3, 4, 5]);
    expect(weekOrder([0, 1, 2, 3, 4, 6])).toEqual([6, 0, 1, 2, 3, 4]);
    expect(effectDate("2024-02-05")).toBe("05/02/24");
    expect(effectDate("nope")).toBe("");
    expect(effectDate(undefined)).toBe("");
  });
});

describe("punctuation follows Bangla text", () => {
  it("uses the Bangla-side font for punctuation beside Bangla, Latin otherwise", () => {
    expect(scriptRuns("কুরআন + হি. কু.").map((r) => r.script)).toEqual(["bn", "bnp", "bn", "bnp", "bn", "bnp"]);
    expect(scriptRuns("Math + Arabic").map((r) => r.script)).toEqual(["latin"]);
  });
});

const sheet = (periods: number) => ({ title: "৩য়", weekdays: [0, 1, 2, 3, 4, 6], periods, slots: [{ weekday: 6, period: 1, subject: "কুরআন" }, { weekday: 0, period: 1, subject: "কুরআন" }, { weekday: 6, period: 2, subject: "কালিমা মাসায়েল এবং আদাবুস সালাত" }] });

describe("routine renderers", () => {
  it("class routines: two short classes share a page, more spill over", async () => {
    expect(pageCount(await renderClassRoutines({ school: "মাদ্রাসা", locale: "bn", effect: "2024-02-05", sheets: [sheet(6), sheet(4)] }))).toBe(1);
    expect(pageCount(await renderClassRoutines({ school: "মাদ্রাসা", locale: "bn", sheets: [1, 2, 3, 4, 5].map(() => sheet(6)) }))).toBe(3);
    expect(isPdf(await renderClassRoutines({ school: "S", sheets: [] }))).toBe(true);
  });
  it("teacher sheet paginates long lists and repeats the header", async () => {
    const rows = Array.from({ length: 40 }, (_, i) => ({ name: `শিক্ষক ${i}`, cells: Array.from({ length: 8 }, () => ({ subject: "আরবি ১ম আমেল", classes: "৭ম ৮ম" })) }));
    const pdf = await renderTeacherSheet({ school: "S", locale: "bn", times: ["৮.০০-৮.৪০"], groups: [{ title: "শনি – বৃহঃ", periods: 8, rows }] });
    expect(pageCount(pdf)).toBeGreaterThan(1);
  });
  it("master and single-teacher week render, including empty input", async () => {
    expect(isPdf(await renderMaster({ school: "S", groups: [{ department: "Kitab", title: "Sat – Thu", periods: 7, rows: [{ label: "Class 1", cells: [{ subject: "Quran", teacher: "A" }, null] }] }] }))).toBe(true);
    expect(isPdf(await renderMaster({ school: "S", groups: [] }))).toBe(true);
    expect(isPdf(await renderTeacherWeek({ school: "S", sheets: [{ title: "T", weekdays: [0, 1], periods: 3, slots: [{ weekday: 0, period: 1, subject: "Math", classes: "Class 1 – A" }] }] }))).toBe(true);
    expect(isPdf(await renderTeacherSheet({ school: "S", groups: [] }))).toBe(true);
  });
});
