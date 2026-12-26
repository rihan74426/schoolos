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

describe("renderPaper rich text", () => {
  const rich = (lang: "bn" | "en" | "ar", text: string) => base({ lang, sections: [{ title: "T", kind: "LONG", marksEach: 5, items: [{ ...long, text }] }], fullMarks: 5 });
  it("bold and underline render in en, bn and ar, across wrapped lines", async () => {
    const long40 = "**" + "alpha beta ".repeat(40) + "** and ++under++";
    for (const [lang, t] of [["en", long40], ["bn", "**ব্যাখ্যা** কর ++নীচে++ " + "শব্দ ".repeat(60)], ["ar", "**اختر** ++الإجابة++ الصحيحة"]] as const) {
      expect(isPdf(await renderPaper(rich(lang, t)))).toBe(true);
    }
  });
  it("forged control characters and lone markers do not break rendering", async () => {
    expect(isPdf(await renderPaper(rich("en", "a \uE000 b ** c ++ d ______")))).toBe(true);
  });
  it("markup-free paper is unchanged and bold output differs", async () => {
    const a = await renderPaper(rich("en", "plain words"));
    const b = await renderPaper(rich("en", "**plain** words"));
    expect(a.toString("base64") === b.toString("base64")).toBe(false);
    expect(pages(a)).toBe(pages(b));
  });
  it("MCQ options accept markup", async () => {
    const b = await renderPaper(base({ sections: [{ title: "T", kind: "MCQ", marksEach: 1, items: [{ ...mcq, options: ["**ক**", "++খ++", "গ", "ঘ"] }] }], fullMarks: 1 }));
    expect(isPdf(b)).toBe(true);
  });
});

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

describe("renderPaper writing boxes", () => {
  const boxPaper = (lang: "bn" | "en" | "ar", items: PaperDoc["sections"][number]["items"]) => base({ lang, fullMarks: 10, sections: [{ title: "T", kind: "BOX", marksEach: 5, items }] });
  const blank = { options: [] as string[], parts: [] as Array<{ text: string; marks: number }> };
  it("renders letters, empty boxes and many boxes that wrap, in all three languages", async () => {
    for (const lang of ["bn", "en", "ar"] as const) {
      const b = await renderPaper(boxPaper(lang, [{ ...blank, text: "লেখো", cells: "A,,C,,E" }, { ...blank, text: "লেখো", boxes: 20 }]));
      expect(isPdf(b)).toBe(true);
    }
  });
  it("boxes draw something: the same paper without them is different", async () => {
    const withBoxes = await renderPaper(boxPaper("en", [{ ...blank, text: "Write", boxes: 6 }, { ...blank, text: "Write", boxes: 6 }]));
    const plain = await renderPaper({ ...boxPaper("en", [{ ...blank, text: "Write" }, { ...blank, text: "Write" }]), sections: [{ title: "T", kind: "SHORT", marksEach: 5, items: [{ ...blank, text: "Write" }, { ...blank, text: "Write" }] }] });
    expect(withBoxes.toString("base64") === plain.toString("base64")).toBe(false);
  });
});

describe("renderPaper page options", () => {
  const doc = (page: PaperDoc["page"], over: Partial<PaperDoc> = {}) => base({ sections: secs, page, ...over });
  const size = (b: Buffer) => b.toString("latin1").match(/\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/)?.slice(1, 3).map(Number) ?? [];
  it("no options prints A4 landscape as before", async () => {
    const [w, h] = size(await renderPaper(doc(undefined)));
    expect(Math.round(w)).toBe(842);
    expect(Math.round(h)).toBe(595);
  });
  it("paper size and orientation change the page", async () => {
    const [w, h] = size(await renderPaper(doc({ size: "A5", orientation: "PORTRAIT" })));
    expect(Math.round(w)).toBe(420);
    expect(Math.round(h)).toBe(595);
    const [lw] = size(await renderPaper(doc({ size: "LEGAL", orientation: "PORTRAIT" })));
    expect(Math.round(lw)).toBe(612);
  });
  it("one column, bigger font, rules, info line and MCQ per row all render, and change the output", async () => {
    const plain = await renderPaper(doc(undefined));
    for (const page of [{ columns: 1 }, { fontSize: 13 }, { columnRule: true }, { infoBox: true }, { mcqPerRow: 1 }, { mcqPerRow: 2 }, { margin: 36 }] as const) {
      const b = await renderPaper(doc({ ...page }));
      expect(isPdf(b)).toBe(true);
      expect(b.toString("base64")).not.toBe(plain.toString("base64"));
    }
  });
  it("a bigger font needs at least as many pages", async () => {
    const small = await renderPaper(doc({ fontSize: 9 }, { sections: Array.from({ length: 6 }, () => secs[0]) }));
    const big = await renderPaper(doc({ fontSize: 14 }, { sections: Array.from({ length: 6 }, () => secs[0]) }));
    expect(pages(big)).toBeGreaterThanOrEqual(pages(small));
  });
  it("numbering styles and every language render, with RTL info line", async () => {
    for (const numbering of ["PAREN", "BULLET"] as const) {
      for (const lang of ["bn", "en", "ar"] as const) {
        const b = await renderPaper(base({ lang, page: { infoBox: true }, sections: [{ title: "T", kind: "SHORT", numbering, marksEach: 2, items: [long, long] }], fullMarks: 4 }));
        expect(isPdf(b)).toBe(true);
      }
    }
  });
  it("oral layout and out-of-range stored values still render", async () => {
    expect(isPdf(await renderPaper(doc({ infoBox: true, fontSize: 9 }, { layout: "ORAL", sections: [{ title: "T", kind: "ORAL", items: [{ ...long, marks: 5 }] }] })))).toBe(true);
    expect(isPdf(await renderPaper(doc({ columns: 9 as never, margin: 999, fontSize: 1 })))).toBe(true);
  });
});
