import { describe, expect, it } from "vitest";
import { graphemes, newPdf, richText, textWidth, wrapLines } from "@/server/pdf/kit";

describe("pdf kit text fitting", () => {
  it("keeps a Bangla conjunct as one unit", () => {
    expect(graphemes("ক্ষমা")).toEqual(["ক্ষ", "মা"]);
  });

  it("splits an over-long word between graphemes, losing no text", () => {
    const doc = newPdf({ landscape: true, margin: 22 });
    const word = "প্রতিষ্ঠানিকশিক্ষাব্যবস্থার".repeat(3);
    const width = 90;
    const lines = wrapLines(doc, word, width, 10.5);
    expect(lines.length).toBeGreaterThan(1);
    expect(lines.join("")).toBe(word);
    for (const ln of lines) expect(textWidth(doc, ln, 10.5)).toBeLessThanOrEqual(width + 0.01);
  });

  it("richText turns markup into invisible controls and strips forged ones", () => {
    expect(richText("a **b** ++c++")).toBe("a \uE000b\uE001 \uE002c\uE003");
    expect(richText("x\uE000y")).toBe("xy");
    expect(richText("plain 2 ** 3")).toBe("plain 2 ** 3");
  });

  it("bold text measures wider than regular and controls add no width", () => {
    const doc = newPdf({ margin: 22 });
    const reg = textWidth(doc, "Hello world", 11);
    expect(textWidth(doc, richText("**Hello world**"), 11)).toBeGreaterThan(reg);
    expect(textWidth(doc, richText("++Hello world++"), 11)).toBeCloseTo(reg, 2);
  });

  it("wrapped lines re-open styles so each line stays balanced", () => {
    const doc = newPdf({ margin: 22 });
    const lines = wrapLines(doc, richText("**" + "word ".repeat(40).trim() + "**"), 120, 11);
    expect(lines.length).toBeGreaterThan(2);
    for (const ln of lines) {
      expect((ln.match(/\uE000/g) ?? []).length).toBe((ln.match(/\uE001/g) ?? []).length);
    }
  });
});
