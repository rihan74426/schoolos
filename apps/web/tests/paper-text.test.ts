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
