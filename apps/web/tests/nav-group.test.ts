import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

let path = "/admin/students";
vi.mock("next/navigation", () => ({ usePathname: () => path }));
vi.mock("next/link", () => ({ default: (p: { href: string; children?: unknown }) => createElement("a", p as object) }));

import { NavGroupSection } from "@/components/admin/nav-group";

const items = [{ href: "/admin/students", label: "Students" }, { href: "/admin/admissions", label: "Admissions" }];
const html = (p: string, its = items) => { path = p; return renderToStaticMarkup(createElement(NavGroupSection, { id: "people", label: "People", items: its })); };

describe("sidebar area", () => {
  it("the area holding the current page is open; its pages are indented behind a guide line", () => {
    const h = html("/admin/students/42");
    expect(h).toContain('aria-expanded="true"');
    expect(h).toContain("grid-rows-[1fr]");
    expect(h).not.toContain("inert");
    expect(h).toContain("border-s");
    expect(h).toContain('aria-current="page"');
  });
  it("any other area is folded: height 0 and out of the tab order", () => {
    const h = html("/admin/finance");
    expect(h).toContain('aria-expanded="false"');
    expect(h).toContain("grid-rows-[0fr]");
    expect(h).toMatch(/inert/);
  });
  it("an area with one page is a plain link, not a dropdown", () => {
    const h = html("/admin/students", [items[0]!]);
    expect(h).not.toContain("aria-expanded");
    expect(h).toContain('href="/admin/students"');
  });
});
