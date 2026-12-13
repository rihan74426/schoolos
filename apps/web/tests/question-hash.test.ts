import { describe, expect, it } from "vitest";
import { questionHash } from "@/server/question-bank";

describe("questionHash", () => {
  it("ignores case and spacing, not meaning", () => {
    expect(questionHash("MCQ", { text: " What  is X? ", options: ["A", "b"] })).toBe(questionHash("MCQ", { text: "what is x?", options: ["a", " B"] }));
    expect(questionHash("MCQ", { text: "q", options: ["a", "b"] })).not.toBe(questionHash("MCQ", { text: "q", options: ["b", "a"] }));
    expect(questionHash("SHORT", { text: "q" })).not.toBe(questionHash("LONG", { text: "q" }));
  });
  it("formatting markup does not change the hash", () => {
    expect(questionHash("SHORT", { text: "What is **X**?" })).toBe(questionHash("SHORT", { text: "What is X?" }));
    expect(questionHash("SHORT", { text: "What is ++X++?" })).toBe(questionHash("SHORT", { text: "What is X?" }));
  });
});
