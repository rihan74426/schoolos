import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ROLES, can } from "@schoolos/core";
import { locales } from "@schoolos/i18n";
import { AREAS } from "@/lib/admin-nav";

const app = join(__dirname, "..", "app");
const items = AREAS.flatMap((a) => a.items.map((i) => ({ ...i, area: a.id, areaKey: a.labelKey })));
const pageSource = (href: string) => readFileSync(join(app, href, "page.tsx"), "utf8");

describe("sidebar audit", () => {
  it("every menu item opens a real page", () => {
    expect(items.filter((i) => !existsSync(join(app, i.href, "page.tsx"))).map((i) => i.href)).toEqual([]);
  });
  it("no role sees a menu item whose page would refuse it", () => {
    const broken: string[] = [];
    for (const i of items.filter((x) => existsSync(join(app, x.href, "page.tsx")))) {
      const guards = [...pageSource(i.href).matchAll(/requirePermission\("([^"]+)"\)/g)].map((m) => m[1]);
      for (const role of ROLES) {
        const sees = !i.permission || can(role, i.permission);
        if (sees && guards.some((g) => !can(role, g))) broken.push(`${role} sees ${i.href} but the page needs ${guards.join(",")}`);
      }
    }
    expect(broken).toEqual([]);
  });
  it("every page has a guard, or checks the signed-in school itself", () => {
    const open = items.filter((i) => existsSync(join(app, i.href, "page.tsx"))).filter((i) => !/requirePermission\(|resolveActiveMembership\(|requireStaff\(|getActor\(/.test(pageSource(i.href))).map((i) => i.href);
    expect(open).toEqual([]);
  });
  it("every label exists in English, Bangla and Arabic", () => {
    const missing: string[] = [];
    for (const [lang, dict] of Object.entries(locales)) {
      for (const key of [...items.map((i) => i.labelKey), ...AREAS.map((a) => a.labelKey)]) if (!(dict as Record<string, string>)[key]) missing.push(`${lang}:${key}`);
    }
    expect(missing).toEqual([]);
  });
  it("no menu item is listed twice", () => {
    const hrefs = items.map((i) => i.href);
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });
});

import { readdirSync, statSync } from "node:fs";

const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => { const p = join(dir, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
const routes = walk(app).filter((f) => /\/(page\.tsx|route\.ts)$/.test(f)).map((f) => "/" + f.slice(app.length + 1).replace(/\/(page\.tsx|route\.ts)$/, "").split("/").filter((s) => !/^\(.*\)$/.test(s)).join("/")).map((r) => r.replace(/\/$/, "") || "/");
const routeRegexes = routes.map((r) => new RegExp("^" + r.replace(/\[\[?\.\.\.[^\]]+\]\]?/g, ".*").replace(/\[[^\]]+\]/g, "[^/]+") + "/?$"));

describe("internal links", () => {
  it("every literal /admin link in the code points at a route that exists", () => {
    const files = [...walk(app), ...walk(join(__dirname, "..", "components")), ...walk(join(__dirname, "..", "lib")), ...walk(join(__dirname, "..", "server"))].filter((f) => /\.(ts|tsx)$/.test(f));
    const bad: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/["'`](\/admin(?:\/[A-Za-z0-9_\-[\]]+)*)(?:[?#][^"'`]*)?["'`]/g)) {
        const path = m[1];
        if (path.includes("[")) continue;
        if (!routeRegexes.some((re) => re.test(path))) bad.push(`${f.slice(f.indexOf("apps/web/") + 9)}: ${path}`);
      }
    }
    expect([...new Set(bad)]).toEqual([]);
  });
});
