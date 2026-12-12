import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import manifest from "@/app/manifest";

describe("PWA", () => {
  it("manifest is installable", () => {
    const m = manifest();
    expect(m.display).toBe("standalone");
    expect(m.start_url).toBe("/admin/dashboard");
    expect(m.icons?.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);
  });

  it("service worker only caches public static files and the offline page", () => {
    const sw = readFileSync(path.join(__dirname, "../public/sw.js"), "utf8");
    expect(sw).toContain('req.method !== "GET"'); // actions and forms are never intercepted
    expect(sw).toContain("/_next/static/");
    // The only cache writes are the offline page and hashed assets, never pages, /api or server data.
    const puts = sw.match(/cache\.put\(/g) ?? [];
    expect(puts).toHaveLength(1);
    expect(sw).not.toMatch(/\/api|\/admin|\/guardian/);
  });
});

describe("brand assets", () => {
  const root = new URL("../", import.meta.url);
  it("ships the mark, app icons and social card", async () => {
    const { existsSync, readFileSync } = await import("node:fs");
    for (const f of ["public/brand/schoolos-mark.png", "app/icon.png", "app/apple-icon.png", "app/opengraph-image.jpg"]) expect(existsSync(new URL(f, root)), f).toBe(true);
    expect(readFileSync(new URL("public/brand/schoolos-mark.png", root)).subarray(1, 4).toString()).toBe("PNG");
  });
  it("the service worker caches the mark so the offline page can show it", async () => {
    const { readFileSync } = await import("node:fs");
    expect(readFileSync(new URL("public/sw.js", root), "utf8")).toContain('"/brand/"');
  });
});
