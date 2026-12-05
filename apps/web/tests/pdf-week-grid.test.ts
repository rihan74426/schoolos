import { describe, expect, it } from "vitest";
import { renderWeekGrid, type GridSheet } from "@/server/pdf/week-grid";
import { labelsFor } from "@/server/pdf/labels";

const isPdf = (b: Buffer) => b.subarray(0, 5).toString() === "%PDF-";
const pageCount = (b: Buffer) => b.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
const sheet = (title: string, periods = 7): GridSheet => ({
  title, weekdays: [0, 1, 2, 3, 4], periods,
  slots: [{ weekday: 0, period: 1, subject: "গণিত", line2: "মোহাম্মদ আব্দুর রহমান" }, { weekday: 1, period: 2, subject: "English", line2: "Class 9 – A" }, { weekday: 4, period: 7, subject: "قرآن" }],
});

describe("renderWeekGrid", () => {
  it("renders one landscape page per sheet", async () => {
    const one = await renderWeekGrid({ school: "দারুল উলুম মাদ্রাসা", kind: "class", locale: "bn", sheets: [sheet("Class 9 – A")] });
    expect(isPdf(one)).toBe(true);
    expect(pageCount(one)).toBe(1);
    expect(pageCount(await renderWeekGrid({ school: "S", kind: "teacher", sheets: [sheet("A"), sheet("B"), sheet("C")] }))).toBe(3);
  });
  it("copes with no sheets, no slots and 12 periods", async () => {
    expect(isPdf(await renderWeekGrid({ school: "S", kind: "class", sheets: [] }))).toBe(true);
    expect(isPdf(await renderWeekGrid({ school: "S", kind: "class", sheets: [{ title: "Empty", weekdays: [0, 1], periods: 12, slots: [] }] }))).toBe(true);
  });
  it("has routine labels in en and bn", () => {
    expect(labelsFor("en").teacherRoutine).toBe("Teacher Routine");
    expect(labelsFor("bn").classRoutine).toBe("শ্রেণি রুটিন");
  });
});
