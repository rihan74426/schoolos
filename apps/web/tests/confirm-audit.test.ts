import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// Hard-to-undo actions (void, reverse, delete, remove, revoke) must ask first: <ActionForm confirm="…">.
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : p.endsWith(".tsx") ? [p] : [];
  });
}

describe("destructive forms ask for confirmation", () => {
  it("every <ActionForm> for a void/reverse/delete/remove/revoke action has confirm", () => {
    const missing: string[] = [];
    for (const f of files(join(__dirname, "..", "app"))) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/<ActionForm\b[^>]*>/g)) {
        if (/action=\{(void|reverse|delete|remove|revoke)[A-Za-z]*\}/.test(m[0]) && !/\bconfirm=/.test(m[0])) missing.push(`${f}: ${m[0].slice(0, 90)}`);
      }
    }
    expect(missing).toEqual([]);
  });
});
