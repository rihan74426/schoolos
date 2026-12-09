import { describe, expect, it } from "vitest";
import { graphemes, newPdf, textWidth, wrapLines } from "@/server/pdf/kit";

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
});
