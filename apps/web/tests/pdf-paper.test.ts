import { describe, expect, it } from "vitest";
import { renderPaper, type PaperDoc } from "@/server/pdf/paper";
import { makePng } from "./helpers-png";

const isPdf = (b: Buffer) => b.subarray(0, 5).toString() === "%PDF-";
const pages = (b: Buffer) => b.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
const base = (over: Partial<PaperDoc>): PaperDoc => ({
  lang: "bn", layout: "WRITTEN", header: { schoolName: "মাদ্রাসা", examName: "বার্ষিক পরীক্ষা", className: "৫ম", subjectName: "আকাইদ" },
  durationMinutes: 150, fullMarks: 40, showPartMarks: true, sections: [], ...over,
});
const mcq = { text: "প্রশ্ন", options: ["ক", "খ", "গ", "ঘ"], correctIndex: 1, parts: [] as Array<{ text: string; marks: number }> };
const long = { text: "ব্যাখ্যা কর", options: [] as string[], parts: [] as Array<{ text: string; marks: number }> };
const creative = { text: "উদ্দীপক পড়ে উত্তর দাও", options: [] as string[], parts: [{ text: "জ্ঞানমূলক", marks: 1 }, { text: "অনুধাবন", marks: 2 }, { text: "প্রয়োগ", marks: 3 }, { text: "উচ্চতর", marks: 4 }] };
const secs: PaperDoc["sections"] = [
  { title: "সঠিক উত্তর", kind: "MCQ", marksEach: 1, items: Array.from({ length: 10 }, () => mcq) },
  { title: "ব্যাখ্যা", kind: "LONG", marksEach: 5, answerCount: 2, items: [long, long, long] },
  { title: "সৃজনশীল", kind: "CREATIVE", marksEach: 10, items: [creative] },
];

describe("renderPaper", () => {
  it("bn written paper with MCQ, long and creative", async () => {
    const b = await renderPaper(base({ sections: secs }));
    expect(isPdf(b)).toBe(true);
    expect(pages(b)).toBeGreaterThanOrEqual(1);
  });
  it("en and ar render", async () => {
    for (const lang of ["en", "ar"] as const) {
      const b = await renderPaper(base({ lang, header: { schoolName: "Madrasa", examName: "Annual", className: "Five", subjectName: "Fiqh" }, sections: secs.map((s) => ({ ...s, title: lang === "ar" ? "اختر الإجابة الصحيحة" : "Choose" })) }));
      expect(isPdf(b)).toBe(true);
    }
  });
  it("a 300-character question and an unbroken long word render across lines and pages", async () => {
    const text = "প্রতিষ্ঠানিক শিক্ষাব্যবস্থায় ".repeat(12) + "অতিদীর্ঘশব্দ".repeat(15);
    const items = Array.from({ length: 6 }, () => ({ ...long, text }));
    const b = await renderPaper(base({ header: { schoolName: "অতিদীর্ঘ নামের একটি মাদ্রাসা ও এতিমখানা ".repeat(2), examName: "বার্ষিক পরীক্ষা ".repeat(4), className: "পঞ্চম", subjectName: "ফিকহ" }, sections: [{ title: "ব্যাখ্যা", kind: "LONG", marksEach: 5, items }], fullMarks: 30 }));
    expect(isPdf(b)).toBe(true);
  });
  it("oral layout renders", async () => {
    const b = await renderPaper(base({ layout: "ORAL", sections: [{ title: "", kind: "ORAL", marksEach: 2, items: Array.from({ length: 12 }, (_, i) => ({ ...long, text: `মৌখিক ${i}`, marks: 2 })) }], fullMarks: 24 }));
    expect(isPdf(b)).toBe(true);
  });
  it("logo and draft mark render", async () => {
    const plain = await renderPaper(base({ sections: secs }));
    const withLogo = await renderPaper(base({ sections: secs, draft: true, logo: { bytes: makePng(64), placement: "BOTH" } }));
    expect(withLogo.length).toBeGreaterThan(plain.length);
  });
  it("long paper flows over several pages", async () => {
    const b = await renderPaper(base({ sections: [{ title: "x", kind: "LONG", marksEach: 1, items: Array.from({ length: 120 }, () => long) }] }));
    expect(pages(b)).toBeGreaterThan(1);
  });
});
