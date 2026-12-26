import "server-only";
import fs from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import { parseMarkup } from "@schoolos/core";

/**
 * Small PDF toolkit. pdfkit shapes Bangla conjuncts and joins Arabic, but each font file covers one script,
 * so text is split into runs and each run uses the right font. Single-line cells only (no wrapping).
 */
type Weight = "regular" | "bold";
type Script = "bn" | "ar" | "latin" | "bnp" | "ard"; // bnp: ASCII punctuation next to Bangla, taken from Hind Siliguri so it sits on the Bangla baseline

const FONT_FILES: Record<Exclude<Script, "ard">, Record<Weight, string>> = {
  latin: { regular: "@fontsource/josefin-sans/files/josefin-sans-latin-400-normal.woff", bold: "@fontsource/josefin-sans/files/josefin-sans-latin-700-normal.woff" },
  bn: { regular: "@fontsource/hind-siliguri/files/hind-siliguri-bengali-400-normal.woff", bold: "@fontsource/hind-siliguri/files/hind-siliguri-bengali-700-normal.woff" },
  bnp: { regular: "@fontsource/hind-siliguri/files/hind-siliguri-latin-400-normal.woff", bold: "@fontsource/hind-siliguri/files/hind-siliguri-latin-700-normal.woff" },
  ar: { regular: "@fontsource/noto-kufi-arabic/files/noto-kufi-arabic-arabic-400-normal.woff", bold: "@fontsource/noto-kufi-arabic/files/noto-kufi-arabic-arabic-700-normal.woff" },
};

const fontCache = new Map<string, Buffer>();
function fontBytes(rel: string): Buffer {
  const hit = fontCache.get(rel);
  if (hit) return hit;
  // Next runs from apps/web locally; a monorepo deploy may start one or two levels higher.
  // The fonts are listed in next.config.mjs (outputFileTracingIncludes), so the bundler must not also trace the whole project for these lookups.
  for (const base of [process.cwd(), path.join(/*turbopackIgnore: true*/ process.cwd(), "apps/web"), path.join(/*turbopackIgnore: true*/ process.cwd(), "..")]) {
    const file = path.join(/*turbopackIgnore: true*/ base, "node_modules", rel);
    if (fs.existsSync(file)) {
      const bytes = fs.readFileSync(/*turbopackIgnore: true*/ file);
      fontCache.set(rel, bytes);
      return bytes;
    }
  }
  throw new Error(`PDF font missing: ${rel}`);
}

const scriptOf = (ch: string): Script => {
  const c = ch.codePointAt(0) ?? 0;
  if ((c >= 0x0980 && c <= 0x09ff) || c === 0x0964 || c === 0x0965) return "bn"; // danda and double danda sit in the Devanagari block
  if ((c >= 0x0660 && c <= 0x0669) || (c >= 0x06f0 && c <= 0x06f9)) return "ard"; // Arabic-Indic digits: own run so they keep left-to-right order
  if ((c >= 0x0600 && c <= 0x06ff) || (c >= 0x0750 && c <= 0x077f) || (c >= 0xfb50 && c <= 0xfdff) || (c >= 0xfe70 && c <= 0xfeff)) return "ar";
  return "latin";
};

/** Split into same-script runs. Joiners and spaces stay with the run they follow so words keep their shape. */
const PUNCT = /^[.,:;+\-–—/()!?'"“”‘’%]$/;
export function scriptRuns(text: string): Array<{ script: Script; text: string }> {
  const chars = [...text];
  const base = chars.map(scriptOf);
  const isBn = (i: number) => i >= 0 && i < chars.length && base[i] === "bn";
  const scripts: Script[] = chars.map((ch, i) => {
    if (!PUNCT.test(ch)) return base[i];
    // Punctuation follows the Bangla text around it; elsewhere it stays with the Latin font.
    let j = i - 1;
    while (j >= 0 && (chars[j] === " " || PUNCT.test(chars[j]))) j--;
    let k = i + 1;
    while (k < chars.length && (chars[k] === " " || PUNCT.test(chars[k]))) k++;
    return isBn(j) || isBn(k) ? "bnp" : "latin";
  });
  const runs: Array<{ script: Script; text: string }> = [];
  chars.forEach((ch, i) => {
    const joiner = ch === "‌" || ch === "‍";
    const neutral = ch === " " && runs.length > 0;
    const script = joiner || neutral ? runs[runs.length - 1].script : scripts[i];
    const last = runs[runs.length - 1];
    if (last && last.script === script) last.text += ch;
    else runs.push({ script, text: ch });
  });
  return runs;
}

// Inline formatting travels inside the string as four invisible private-use characters, so wrapping and measuring
// keep working on plain strings. Callers turn **bold** / ++underline++ markup into them with richText().
const B1 = "\uE000", B0 = "\uE001", U1 = "\uE002", U0 = "\uE003";
const CTL = /[\uE000-\uE003]/;
type Styled = { text: string; bold: boolean; underline: boolean };

/** Markup to control characters. Any control character already in the text is removed first, so input cannot forge styling. */
export function richText(text: string): string {
  const clean = text.replace(/[\uE000-\uE003]/g, "");
  const segs = parseMarkup(clean) as Styled[];
  if (segs.every((s) => !s.bold && !s.underline)) return clean;
  return segs.map((s) => `${s.bold ? B1 : ""}${s.underline ? U1 : ""}${s.text}${s.underline ? U0 : ""}${s.bold ? B0 : ""}`).join("");
}

function styled(text: string): Styled[] {
  const out: Styled[] = [];
  let bold = false, underline = false, cur = "";
  const flush = () => { if (cur) out.push({ text: cur, bold, underline }); cur = ""; };
  for (const ch of text) {
    if (ch === B1) { flush(); bold = true; } else if (ch === B0) { flush(); bold = false; } else if (ch === U1) { flush(); underline = true; } else if (ch === U0) { flush(); underline = false; } else cur += ch;
  }
  flush();
  return out;
}

/** After wrapping, each line must stand alone: close what is open at its end and reopen it at the start of the next. */
function carryStyles(lines: string[]): string[] {
  let bold = false, underline = false;
  return lines.map((line) => {
    const open = `${bold ? B1 : ""}${underline ? U1 : ""}`;
    for (const ch of line) {
      if (ch === B1) bold = true; else if (ch === B0) bold = false; else if (ch === U1) underline = true; else if (ch === U0) underline = false;
    }
    return `${open}${line}${underline ? U0 : ""}${bold ? B0 : ""}`;
  });
}

export type Pdf = PDFKit.PDFDocument;
/** Institution logo for one document. TOP = small mark in the header, WATERMARK = faint centred mark, BOTH = each. */
export type PdfLogo = { bytes: Buffer; placement: "NONE" | "TOP" | "WATERMARK" | "BOTH" };
const logos = new WeakMap<Pdf, PdfLogo>();

function watermark(doc: Pdf, logo: PdfLogo) {
  try {
    const side = Math.min(doc.page.width, doc.page.height) * 0.55;
    doc.save().opacity(0.07).image(logo.bytes, (doc.page.width - side) / 2, (doc.page.height - side) / 2, { fit: [side, side], align: "center", valign: "center" }).restore();
  } catch { /* an unreadable image must never break a document */ }
}

/** Header logo at the given spot (no-op unless the placement includes TOP). Call once per header. Returns the width used (0 when nothing drawn) so left-aligned text can shift. */
export function topLogo(doc: Pdf, x: number, y: number, size = 40): number {
  const logo = logos.get(doc);
  if (!logo || (logo.placement !== "TOP" && logo.placement !== "BOTH")) return 0;
  try { doc.image(logo.bytes, x, y, { fit: [size, size] }); return size + 8; } catch { return 0; /* see watermark */ }
}

export function newPdf(opts: { landscape?: boolean; margin?: number; logo?: PdfLogo; size?: "A4" | "A5" | "B5" | "LEGAL" } = {}): Pdf {
  const doc = new PDFDocument({ size: opts.size ?? "A4", layout: opts.landscape ? "landscape" : "portrait", margin: opts.margin ?? 28, bufferPages: true, info: { Producer: "SchoolOS" } });
  for (const script of Object.keys(FONT_FILES) as Array<keyof typeof FONT_FILES>) {
    for (const weight of ["regular", "bold"] as Weight[]) doc.registerFont(`${script}-${weight}`, fontBytes(FONT_FILES[script][weight]));
  }
  const logo = opts.logo && opts.logo.placement !== "NONE" ? opts.logo : undefined;
  if (logo) {
    logos.set(doc, logo);
    if (logo.placement === "WATERMARK" || logo.placement === "BOTH") {
      watermark(doc, logo); // first page; later pages as they are added
      doc.on("pageAdded", () => watermark(doc, logo));
    }
  }
  return doc;
}

const REV_DIGITS = /[٠-٩۰-۹]+/g; // fontkit lays a lone digit run out right-to-left, so pre-reverse it
function setFont(doc: Pdf, script: Script, weight: Weight, size: number) {
  doc.font(`${script === "ard" ? "ar" : script}-${weight}`).fontSize(size);
}

export function textWidth(doc: Pdf, text: string, size: number, weight: Weight = "regular"): number {
  if (CTL.test(text)) return styled(text).reduce((a, s) => a + textWidth(doc, s.text, size, s.bold ? "bold" : weight), 0);
  let w = 0;
  for (const r of scriptRuns(text)) { setFont(doc, r.script, weight, size); w += doc.widthOfString(r.text); }
  return w;
}

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
/** User-perceived characters: a Bangla conjunct (ক্ষ) or a letter plus vowel sign is one unit, never cut in half. */
export function graphemes(text: string): string[] {
  return Array.from(segmenter.segment(text), (g) => g.segment);
}

function fit(doc: Pdf, text: string, size: number, weight: Weight, maxWidth: number): string {
  if (textWidth(doc, text, size, weight) <= maxWidth) return text;
  const chars = graphemes(text);
  while (chars.length > 1 && textWidth(doc, `${chars.join("")}…`, size, weight) > maxWidth) chars.pop();
  return `${chars.join("")}…`;
}

/** One line of text in a box. Truncates with an ellipsis instead of wrapping. Returns nothing; y is the box top. */
export function cell(doc: Pdf, text: string, x: number, y: number, width: number, o: { size?: number; weight?: Weight; align?: "left" | "center" | "right"; rtl?: boolean } = {}) {
  const size = o.size ?? 9;
  const weight = o.weight ?? "regular";
  const shown = fit(doc, text, size, weight, width);
  const total = textWidth(doc, shown, size, weight);
  let cx = o.align === "right" ? x + width - total : o.align === "center" ? x + (width - total) / 2 : x;
  const runs = (CTL.test(shown) ? styled(shown) : [{ text: shown, bold: false, underline: false }]).flatMap((seg) => scriptRuns(seg.text).map((r) => ({ ...r, bold: seg.bold, underline: seg.underline })));
  if (o.rtl) runs.reverse(); // right-to-left paragraph: runs sit in reverse order, each run shapes itself
  for (const r of runs) {
    setFont(doc, r.script, r.bold ? "bold" : weight, size);
    const drawn = r.script === "ard" ? r.text.replace(REV_DIGITS, (d) => [...d].reverse().join("")) : r.text;
    doc.text(drawn, cx, y, { lineBreak: false });
    const rw = doc.widthOfString(r.text);
    if (r.underline && rw > 0) doc.save().lineWidth(Math.max(0.4, size * 0.05)).moveTo(cx, y + size * 1.08).lineTo(cx + rw, y + size * 1.08).stroke().restore();
    cx += rw;
  }
}

/** Break text into lines that fit `width`, on spaces, honouring explicit newlines. A single over-long word stays on its own line. */
export function wrapLines(doc: Pdf, text: string, width: number, size: number, weight: Weight = "regular"): string[] {
  const lines: string[] = [];
  for (const para of text.split(/\r?\n/)) {
    let cur = "";
    for (const word of para.split(/\s+/).filter(Boolean)) {
      const next = cur ? `${cur} ${word}` : word;
      if (!cur || textWidth(doc, next, size, weight) <= width) { cur = next; continue; }
      lines.push(cur);
      cur = word;
    }
    lines.push(cur);
  }
  // A word wider than the line is split between graphemes instead of being cut off with an ellipsis.
  const wrapped = lines.flatMap((ln) => (textWidth(doc, ln, size, weight) <= width ? [ln] : breakLong(doc, ln, width, size, weight)));
  return CTL.test(text) ? carryStyles(wrapped) : wrapped;
}

function breakLong(doc: Pdf, text: string, width: number, size: number, weight: Weight): string[] {
  const out: string[] = [];
  let cur = "";
  for (const g of graphemes(text)) {
    if (cur && textWidth(doc, cur + g, size, weight) > width) { out.push(cur); cur = g; } else cur += g;
  }
  if (cur) out.push(cur);
  return out;
}

/** Shrink to the largest size (down to `min`) at which the text fits one line, else the smallest. */
export function fitSize(doc: Pdf, text: string, width: number, start: number, weight: Weight = "regular", min = 8): number {
  for (let sz = start; sz > min; sz -= 0.5) if (textWidth(doc, text, sz, weight) <= width) return sz;
  return min;
}

/** Text wrapped on spaces into a box, vertically centred. Overflow ends the last line with an ellipsis. */
export function wrapCell(doc: Pdf, text: string, x: number, y: number, width: number, height: number, o: { size?: number; weight?: Weight; align?: "left" | "center" | "right" } = {}) {
  const size = o.size ?? 9;
  const weight = o.weight ?? "regular";
  const lh = size * 1.3;
  const maxLines = Math.max(1, Math.floor(height / lh));
  const lines: string[] = [];
  let cur = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    const next = cur ? `${cur} ${word}` : word;
    if (!cur || textWidth(doc, next, size, weight) <= width) cur = next;
    else { lines.push(cur); cur = word; }
  }
  if (cur) lines.push(cur);
  const shown = lines.slice(0, maxLines);
  if (lines.length > maxLines) shown[maxLines - 1] = `${shown[maxLines - 1]}…`;
  const top = y + (height - shown.length * lh) / 2;
  shown.forEach((line, i) => cell(doc, line, x, top + i * lh, width, { size, weight, align: o.align ?? "center" }));
}

/** Stamp "Page n of N" on every page. Call once, after all content. */
export function pageNumbers(doc: Pdf, label: string) {
  const range = doc.bufferedPageRange();
  for (let i = 0; i < range.count; i++) {
    doc.switchToPage(range.start + i);
    const m = doc.page.margins;
    const y = doc.page.height - m.bottom + 8;
    doc.page.margins.bottom = 0; // allow drawing in the footer without adding a page
    cell(doc, `${label} · Page ${i + 1} of ${range.count}`, m.left, y, doc.page.width - m.left - m.right, { size: 7, align: "right" });
    doc.page.margins.bottom = m.bottom;
  }
}

export function finish(doc: Pdf): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Uint8Array[] = [];
    doc.on("data", (c: Uint8Array) => chunks.push(c));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
    doc.end();
  });
}
