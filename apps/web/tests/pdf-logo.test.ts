import { inflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { inspectLogo } from "@schoolos/core";
import { renderClassRoutines } from "@/server/pdf/routines";
import { renderMarksheet } from "@/server/pdf/marksheet";
import { renderRoutine } from "@/server/pdf/exam-docs";
import { makePng } from "./helpers-png";

const png = makePng(64);
const sheet = { title: "৩য়", weekdays: [6, 0], periods: 2, slots: [{ weekday: 6, period: 1, subject: "কুরআন" }] };
const isPdf = (b: Buffer) => b.subarray(0, 5).toString() === "%PDF-";
const images = (b: Buffer) => b.toString("latin1").match(/\/Subtype \/Image/g)?.length ?? 0;
/** Image draw operations ("Do") across all page streams, found by inflating each stream. */
const draws = (b: Buffer) => {
  let n = 0;
  for (const m of b.toString("latin1").matchAll(/stream\r?\n([\s\S]*?)\nendstream/g)) {
    try { n += inflateSync(new Uint8Array(Buffer.from(m[1], "latin1"))).toString("latin1").match(/\/I\d+ Do\b/g)?.length ?? 0; } catch { /* not a deflate stream */ }
  }
  return n;
};
const render = (placement: "NONE" | "TOP" | "WATERMARK" | "BOTH" | null, sheets = [sheet]) =>
  renderClassRoutines({ school: "মাদ্রাসা", locale: "bn", sheets, logo: placement ? { bytes: png, placement } : undefined });

describe("test fixture", () => {
  it("makePng produces a PNG the logo check accepts", () => {
    expect(inspectLogo(png)).toEqual({ ok: true, contentType: "image/png", width: 64, height: 64 });
  });
});

describe("logo in PDFs", () => {
  it("draws nothing without a logo or with NONE", async () => {
    expect(draws(await render(null))).toBe(0);
    expect(draws(await render("NONE"))).toBe(0);
  });
  it("TOP draws one header mark per class block; WATERMARK one per page; BOTH adds them", async () => {
    const top = await render("TOP", [sheet, sheet]);
    expect(isPdf(top)).toBe(true);
    expect(draws(top)).toBe(2); // one header mark per class block
    expect(draws(await render("WATERMARK"))).toBe(1);
    expect(draws(await render("BOTH"))).toBe(2); // header + watermark
  });
  it("watermark repeats on every page", async () => {
    const many = await renderClassRoutines({ school: "S", sheets: Array.from({ length: 9 }, () => sheet), logo: { bytes: png, placement: "WATERMARK" } });
    const pages = many.toString("latin1").match(/\/Type \/Page\b/g)?.length ?? 0;
    expect(pages).toBeGreaterThan(1);
    expect(draws(many)).toBe(pages);
  });
  it("a broken image never breaks the document", async () => {
    const bad = await renderClassRoutines({ school: "S", sheets: [sheet], logo: { bytes: Buffer.from("not an image"), placement: "BOTH" } });
    expect(isPdf(bad)).toBe(true);
  });
  it("marksheet and exam routine take the logo too", async () => {
    const m = await renderMarksheet({ school: "S", examName: "Mid", className: "9", version: 1, publishedOn: "2026-01-01", rows: [], logo: { bytes: png, placement: "BOTH" } });
    expect(images(m)).toBeGreaterThan(0);
    const r = await renderRoutine({ school: "S", examName: "Mid", className: "9", papers: [], sectionCount: 1, logo: { bytes: png, placement: "TOP" } });
    expect(images(r)).toBeGreaterThan(0);
  });
});
