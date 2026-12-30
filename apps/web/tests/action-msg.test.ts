import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { locales } from "@schoolos/i18n";
import { makeMessageTranslator, messagePairs } from "@/lib/action-msg";

const en = locales.en as Record<string, string>;
const bn = locales.bn as Record<string, string>;
const tr = makeMessageTranslator(messagePairs(en, bn));

describe("action message translation", () => {
  it("translates exact messages, ignoring a trailing full stop", () => {
    expect(tr("Exam not found")).toBe(bn.msg_ExamNotFound);
    expect(tr("Section not found.")).toBe(bn.msg_SectionNotFound);
  });
  it("fills template values", () => {
    expect(tr("Choose at most 366 days")).toBe("সর্বোচ্চ 366 দিন বেছে নিন");
  });
  it("handles several values, reordered values and money text", () => {
    expect(tr("3 invoice(s) created, 2 already existed")).toBe("3টি চালান তৈরি হয়েছে, 2টি আগেই ছিল");
    expect(tr("Mark every active student (4 of 30 marked)")).toBe("প্রতিটি সক্রিয় শিক্ষার্থীর উপস্থিতি দিন (30 জনের মধ্যে 4 জন)");
    expect(tr("Amount is more than the balance (৳1,500.00)")).toBe("পরিমাণ বাকির চেয়ে বেশি (৳1,500.00)");
  });
  it("tells the two receipt messages apart", () => {
    expect(tr("Receipt R-7 issued")).toBe("রসিদ R-7 দেওয়া হয়েছে");
    expect(tr("Receipt R-7 issued. Invoice fully paid.")).toBe("রসিদ R-7 দেওয়া হয়েছে। চালান সম্পূর্ণ পরিশোধিত।");
  });
  it("leaves unknown text as it is and sends nothing for English", () => {
    expect(tr("Something brand new")).toBe("Something brand new");
    expect(messagePairs(en, en)).toEqual([]);
  });
  it("does not match a longer sentence by prefix", () => {
    expect(tr("Exam not found in this year")).toBe("Exam not found in this year");
  });
});

function sources(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === ".next" || n === "tests") continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) sources(p, out);
    else if (/\.(tsx?|js)$/.test(n) && !/\.test\./.test(n)) out.push(readFileSync(p, "utf8"));
  }
  return out;
}

describe("msg_ keys stay tied to real messages", () => {
  const code = [...["server", "app", "lib", "components"].map((d) => join(__dirname, "..", d)), join(__dirname, "..", "..", "..", "packages", "core", "src")].flatMap((d) => sources(d)).join("\n");
  const stripped = (s: string) => s.trim().replace(/\.$/, "");
  it("every msg_ English text still appears in the source", () => {
    const missing = Object.entries(en).filter(([k]) => k.startsWith("msg_")).flatMap(([k, v]) => stripped(v).split(/\{\w+\}|\. /).filter((p) => p.trim().length >= 4 && !code.includes(p)).map(() => k));
    expect(missing).toEqual([]);
  });
});
