import { describe, expect, it } from "vitest";
import { formatItems, parseItems } from "@/lib/paper-text";

describe("paper quick entry", () => {
  it("MCQ round trip with correct option", () => {
    const items = parseItems("MCQ", "Q? | a | b | c | d | 2");
    expect(items[0]).toMatchObject({ text: "Q?", options: ["a", "b", "c", "d"], correctIndex: 1 });
    expect(formatItems("MCQ", items)).toBe("Q? | a | b | c | d | 2");
  });
  it("MCQ without a key has no correctIndex", () => {
    expect(parseItems("MCQ", "Q? | a | b")[0].correctIndex).toBeUndefined();
  });
  it("creative blocks and parts", () => {
    const items = parseItems("CREATIVE", "stim\nk | 1\ng | 2\n\nstim2\nk | 4");
    expect(items).toHaveLength(2);
    expect(items[0].parts).toEqual([{ text: "k", marks: 1 }, { text: "g", marks: 2 }]);
    expect(parseItems("CREATIVE", formatItems("CREATIVE", items))).toEqual(items);
  });
  it("oral marks optional", () => {
    expect(parseItems("ORAL", "say | 2\nrecite")).toMatchObject([{ text: "say", marks: 2 }, { text: "recite" }]);
  });
  it("blank lines dropped", () => {
    expect(parseItems("SHORT", "a\n\n b ")).toHaveLength(2);
  });
});

describe("writing boxes quick entry", () => {
  it("letters and empty boxes round trip", () => {
    const items = parseItems("BOX", "Fill the boxes | A,,C,,E");
    expect(items[0]).toMatchObject({ text: "Fill the boxes", cells: "A,,C,,E" });
    expect(formatItems("BOX", items)).toBe("Fill the boxes | A,,C,,E");
  });
  it("a number means that many empty boxes, kept between 1 and 20", () => {
    expect(parseItems("BOX", "Write | 8")[0]).toMatchObject({ boxes: 8 });
    expect(parseItems("BOX", "Write | 99")[0].boxes).toBe(20);
    expect(parseItems("BOX", "Write | 0")[0].boxes).toBe(1);
    expect(formatItems("BOX", parseItems("BOX", "Write | 8"))).toBe("Write | 8");
  });
  it("instruction alone has no boxes set", () => {
    expect(parseItems("BOX", "Write")[0]).toEqual({ text: "Write", options: [], parts: [] });
  });
});
