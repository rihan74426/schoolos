import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const src = readFileSync(new URL("../app/admin/students/[studentId]/page.tsx", import.meta.url), "utf8");

describe("student profile sections", () => {
  it("every jump link points at a card that carries the matching id", () => {
    for (const id of ["details", "guardians", "edit", "history"]) expect(src.includes(`["${id}",`) || src.includes(`id="${id}"`), id).toBe(true);
    for (const id of ["details", "guardians", "edit", "history"]) expect(src.includes(`id="${id}"`), `card id ${id}`).toBe(true);
  });
  it("the rare and risky actions (edit, withdraw) sit inside a collapsed block, the language form is folded under its summary", () => {
    expect(src).toMatch(/<details>\s*<summary[^>]*>\{t\("stpEdit"\)\}/);
    expect(src).toMatch(/<details className="mt-1"><summary[^>]*>\{t\("stpLangLabel"\)\}/);
    expect(src).not.toMatch(/<details[^>]* open/);
  });
  it("permissions are unchanged: edit stays behind student:write, guardian login behind guardian:invite", () => {
    expect(src).toContain('can(actor.role, "student:write")');
    expect(src).toContain('can(actor.role, "guardian:invite")');
    expect(src).toMatch(/canWrite \? \(\s*<Card id="edit"/);
  });
});
