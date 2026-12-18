import { writeFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { renderListAdmitCards } from "@/server/pdf/admit-card-list";
import { makePng } from "./helpers-png";

const png = makePng(64);
const isPdf = (b: Buffer) => b.subarray(0, 5).toString() === "%PDF-";
const pages = (b: Buffer) => b.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
const cards = Array.from({ length: 5 }, (_, i) => ({ name: i === 0 ? "আব্দুল্লাহ আল মামুন" : `Student ${i}`, className: "", roll: String(i + 1), section: i === 4 ? "" : "A", date: "" }));
const base = { school: "At-talimun Nabawi Alim Madrasah", address: "Al-ameen road, Bahaddarhat, Chattogram", phone: "Phone: 01821-408314", termLine: "Annual examination", cards, defaults: { className: "Six", date: "2026-12-01 – 2026-12-10" } };

describe("admit cards from a list", () => {
  it("two cards per A4 page, Bangla names, every placement, empty list", async () => {
    for (const placement of [null, "NONE", "TOP", "WATERMARK", "BOTH"] as const) {
      const pdf = await renderListAdmitCards({ ...base, locale: "bn", logo: placement ? { bytes: png, placement } : undefined });
      expect(isPdf(pdf)).toBe(true);
      expect(pages(pdf)).toBe(3); // 5 cards -> 3 pages
    }
    expect(isPdf(await renderListAdmitCards({ ...base, cards: [] }))).toBe(true);
  });
  it("copes with a very long name and school", async () => {
    const long = "ম".repeat(300);
    expect(isPdf(await renderListAdmitCards({ ...base, school: long, cards: [{ ...cards[0], name: long }], logo: { bytes: png, placement: "BOTH" } }))).toBe(true);
  });
  it("writes a sample for eyeballing when asked", async () => {
    if (process.env.SAMPLE_PDF) writeFileSync(process.env.SAMPLE_PDF, new Uint8Array(await renderListAdmitCards({ ...base, logo: { bytes: png, placement: "BOTH" } })));
  });
});
