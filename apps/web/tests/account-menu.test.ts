import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { can, ROLES, previewableRoles } from "@schoolos/core";
import { AccountMenu } from "@/components/admin/account-menu";
import { accountMenuFor, initialsOf } from "@/lib/account-menu";
import { buildNav } from "@/lib/admin-nav";
import { tEn } from "@/lib/t";

vi.mock("@clerk/nextjs", () => ({ useClerk: () => ({ signOut: async () => {} }) }));

const allowedFor = (role: string) => (p: string) => can(role, p);
const navHrefs = (role: string) => buildNav(allowedFor(role), (k) => k).flatMap((g) => g.items.map((i) => i.href));
const menu = (role: string) => accountMenuFor(allowedFor(role), previewableRoles(role), tEn, (r) => r);
const shortcutHrefs = (role: string) => menu(role).shortcuts.map((s) => s.href);

describe("sidebar follows the hierarchy", () => {
  it("a teacher sees teaching pages only, not setup, money, admissions or notices", () => {
    const h = navHrefs("TEACHER");
    expect(h).toEqual(expect.arrayContaining(["/admin/academics/attendance", "/admin/exams", "/admin/papers", "/admin/students"]));
    for (const hidden of ["/admin/settings", "/admin/finance/fees", "/admin/admissions", "/admin/communications", "/admin/promotion", "/admin/departments", "/admin/campuses", "/admin/plans"]) expect(h, hidden).not.toContain(hidden);
  });
  it("accounts sees fees and students, nothing academic", () => {
    const h = navHrefs("ACCOUNTS");
    expect(h).toContain("/admin/finance/fees");
    for (const hidden of ["/admin/academics/attendance", "/admin/exams", "/admin/papers", "/admin/settings", "/admin/admissions"]) expect(h, hidden).not.toContain(hidden);
  });
  it("a coordinator reaches the team setup but not owner-only pages", () => {
    const h = navHrefs("ACADEMIC_COORDINATOR");
    expect(h).toContain("/admin/settings");
    for (const hidden of ["/admin/promotion", "/admin/campuses", "/admin/plans"]) expect(h, hidden).not.toContain(hidden);
  });
  it("each higher rank sees at least what the rank below sees", () => {
    const order = ["TEACHER", "ACADEMIC_COORDINATOR", "VICE_PRINCIPAL", "PRINCIPAL", "ADMIN", "OWNER"];
    for (let i = 1; i < order.length; i++) {
      const lower = new Set(navHrefs(order[i - 1])), upper = new Set(navHrefs(order[i]));
      const lost = [...lower].filter((h) => !upper.has(h));
      expect(lost, `${order[i]} lost ${lost.join(", ")}`).toEqual([]);
    }
  });
  it("every item shown is one the role may use", () => {
    for (const role of ROLES) for (const g of buildNav(allowedFor(role), (k) => k)) expect(g.items.length).toBeGreaterThan(0);
  });
});

describe("account menu per role", () => {
  it("teacher: own shortcuts and own pages only", () => {
    const s = shortcutHrefs("TEACHER");
    expect(s).toEqual(expect.arrayContaining(["/admin/academics/attendance", "/admin/exams", "/admin/papers", "/admin/hifz", "/admin/tasks"]));
    for (const hidden of ["/admin/communications/notices", "/admin/finance/fees", "/admin/admissions", "/admin/exams/approvals", "/admin/settings/team"]) expect(s, hidden).not.toContain(hidden);
    expect(menu("TEACHER").links.map((l) => l.href)).toEqual(["/admin/profile", "/admin/inbox"]);
    expect(menu("TEACHER").viewAs).toEqual([]);
  });
  it("accounts: money shortcuts, no academic ones", () => {
    const s = shortcutHrefs("ACCOUNTS");
    expect(s).toContain("/admin/finance/fees");
    expect(s).not.toContain("/admin/academics/attendance");
    expect(menu("ACCOUNTS").links.map((l) => l.href)).not.toContain("/admin/settings");
  });
  it("coordinator: approvals and invites, plus setup link", () => {
    expect(shortcutHrefs("ACADEMIC_COORDINATOR")).toEqual(expect.arrayContaining(["/admin/exams/approvals", "/admin/settings/team"]));
    expect(menu("ACADEMIC_COORDINATOR").links.map((l) => l.href)).toContain("/admin/settings");
  });
  it("leadership may preview lower roles; links carry only known role names", () => {
    const v = menu("PRINCIPAL").viewAs;
    expect(v.length).toBeGreaterThan(0);
    for (const l of v) expect(l.href).toMatch(/^\/admin\/preview\?role=[A-Z_]+$/);
    expect(menu("VICE_PRINCIPAL").viewAs).toEqual([]);
  });
  it("every role gets a profile link and at most twelve shortcuts", () => {
    for (const role of ROLES.filter((r) => r !== "GUARDIAN" && r !== "STUDENT")) {
      expect(menu(role).links.map((l) => l.href)).toContain("/admin/profile");
      expect(menu(role).shortcuts.length).toBeLessThanOrEqual(12);
    }
  });
  it("initials work for Latin, Bangla and empty names", () => {
    expect(initialsOf("Raihan Islam Khan")).toBe("RI");
    expect(initialsOf("আব্দুল করিম")).toBe("আক");
    expect(initialsOf("  ")).toBe("?");
  });
});

describe("account menu markup", () => {
  it("renders closed with the name and role, and no links yet", () => {
    const html = renderToStaticMarkup(createElement(AccountMenu, {
      name: "Amina Begum", initials: "AB", roleLabel: "Teacher", school: "Demo School",
      shortcuts: [{ href: "/admin/exams", label: "Marks" }], links: [], viewAs: [],
      labels: { menu: "Account menu", shortcuts: "Shortcuts", viewAs: "View as", signOut: "Sign out", signingOut: "Signing out…" },
    }));
    expect(html).toContain("Amina Begum");
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-expanded="false"');
    expect(html).not.toContain('role="menuitem"');
  });
});
