import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// Model.bulkWrite skips the tenant plugin. Server code must use tenantBulkWrite, which checks every operation.
const walk = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n);
  return statSync(p).isDirectory() ? (n === "node_modules" || n === ".next" ? [] : walk(p)) : /\.(ts|tsx)$/.test(n) ? [p] : [];
});

describe("bulk writes", () => {
  it("never call Model.bulkWrite directly in app code", () => {
    const roots = ["server", "app", "lib", "components"].map((d) => join(__dirname, "..", d));
    const offenders = roots.flatMap(walk).filter((f) => /\.bulkWrite\(/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
