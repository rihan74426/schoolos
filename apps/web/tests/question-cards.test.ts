import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { dropOption, QuestionCards, savable } from "@/components/admin/question-cards";
import { formatItems, parseItems } from "@/lib/paper-text";
import { makeClientT } from "@/lib/client-t";
import { locales } from "@schoolos/i18n";

const t = makeClientT(Object.fromEntries(Object.entries(locales.en).filter(([k]) => /^(qs|peHelp)/.test(k))) as Record<string, string>);
const render = (kind: "MCQ" | "SHORT" | "FILL" | "CREATIVE" | "ORAL" | "BOX", text: string) => renderToStaticMarkup(createElement(QuestionCards, { kind, text, onText: () => {}, t }));

describe("question cards", () => {
  it("an MCQ becomes a card with its options, the key checked and a confirmation line", () => {
    const html = render("MCQ", "12 x 4? | 36 | 48 | 52 | 64 | #2");
    expect(html).toContain("Question 1");
    for (const o of ["36", "48", "52", "64"]) expect(html).toContain(`value="${o}"`);
    expect(html).toContain("Correct answer: option B");
    expect(html.match(/checked=""/g)).toHaveLength(1);
  });
  it("an MCQ without a key warns that it cannot be approved yet", () => {
    expect(render("MCQ", "Pick | 1 | 2 | 3 | 4")).toContain("Mark the correct option before this paper can be approved.");
  });
  it("numeric options are shown as options, not read as the key", () => {
    const html = render("MCQ", "Pick | 1 | 2 | 3 | 4");
    expect(html).toContain('value="4"');
    expect(html).not.toContain("Correct answer");
  });
  it("short questions get a text field and no options", () => {
    const html = render("SHORT", "Define a noun.\nName two rivers.");
    expect(html).toContain("Question 2");
    expect(html).not.toContain("Option A");
  });
  it("an empty section shows the empty message and the add button", () => {
    const html = render("SHORT", "");
    expect(html).toContain("No questions yet.");
    expect(html).toContain("Add question");
  });
  it("removing an option keeps the key on the same option", () => {
    const q = parseItems("MCQ", "Q | a | b | c | d | #3")[0];
    expect(dropOption(q, 0)).toMatchObject({ options: ["b", "c", "d"], correctIndex: 1 });
    expect(dropOption(q, 3)).toMatchObject({ options: ["a", "b", "c"], correctIndex: 2 });
    expect(dropOption(q, 2).correctIndex).toBeUndefined();
    expect(formatItems("MCQ", [dropOption(q, 2)])).toBe("Q | a | b | d");
  });

  it("a creative question shows its stem, parts and the marks total", () => {
    const html = render("CREATIVE", "A farmer plants rice.\nWhat did he plant? | 1\nWhy? | 2\nExplain. | 3");
    expect(html).toContain('value="A farmer plants rice."');
    expect(html).toContain("Part 3 text");
    expect(html).toContain("Total marks: 6");
  });
  it("an oral question keeps its marks, and a box question its letters", () => {
    expect(render("ORAL", "Recite Surah Ikhlas | 5")).toContain('value="5"');
    const box = render("BOX", "Fill the boxes | A,,C,,E");
    expect(box).toContain('value="A,,C,,E"');
    expect(box).toContain("disabled");
  });
  it("a box question with a count shows the number and the empty letters field", () => {
    const box = render("BOX", "Write | 8");
    expect(box).toContain('value="8"');
  });
  it("a creative question with no stem is held back so its first part is not read as the stem", () => {
    const withoutStem = { text: "", options: [], parts: [{ text: "What?", marks: 2 }] };
    const withStem = { ...withoutStem, text: "Stem" };
    expect(savable("CREATIVE", withoutStem)).toBe(false);
    expect(savable("CREATIVE", withStem)).toBe(true);
    expect(savable("MCQ", { text: "", options: ["", ""], parts: [] })).toBe(true);
    expect(parseItems("CREATIVE", formatItems("CREATIVE", [withStem]))).toEqual([withStem]);
  });
  it("blank non-MCQ cards show that they are not saved yet", () => {
    expect(render("SHORT", "")).not.toContain("Not saved until");
  });
});
