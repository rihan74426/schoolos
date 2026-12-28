import { describe, expect, it } from "vitest";
import { choosePaperScope, subjectsForLevel, type PaperChoices } from "@/lib/paper-choices";

const choices: PaperChoices = {
  levels: [{ id: "a", name: "Five" }, { id: "b", name: "Six" }],
  subjects: [{ id: "x", name: "Fiqh", levelIds: ["a"] }, { id: "y", name: "Arabic", levelIds: ["b"] }],
};

describe("paper class and subject controls", () => {
  it("only offers subjects for a valid selected class", () => {
    expect(subjectsForLevel(choices, "")).toEqual([]);
    expect(subjectsForLevel(choices, "unknown")).toEqual([]);
    expect(subjectsForLevel(choices, "a").map((s) => s.id)).toEqual(["x"]);
    expect(subjectsForLevel(choices, "b").map((s) => s.id)).toEqual(["y"]);
  });
  it("preselects a single option and clears an invalid subject", () => {
    expect(choosePaperScope(choices)).toEqual({ level: "", subject: "" });
    expect(choosePaperScope(choices, "b", "x")).toEqual({ level: "b", subject: "y" });
    expect(choosePaperScope({ ...choices, levels: [choices.levels[0]] })).toEqual({ level: "a", subject: "x" });
  });
  it("unrestricted roles can select every school subject", () => {
    const unrestricted = { ...choices, subjects: choices.subjects.map((s) => ({ ...s, levelIds: null })) };
    expect(subjectsForLevel(unrestricted, "a")).toHaveLength(2);
    expect(choosePaperScope(unrestricted, "b", "x")).toEqual({ level: "b", subject: "x" });
    expect(choosePaperScope(unrestricted, "b", "unknown")).toEqual({ level: "b", subject: "" });
  });
});
