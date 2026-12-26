import "server-only";
import { pagePrefs, sectionTotal, splitDuration } from "@schoolos/core";
import { cell, finish, fitSize, newPdf, richText, textWidth, topLogo, wrapLines, type Pdf, type PdfLogo } from "./kit";

type Item = { text: string; options: string[]; correctIndex?: number; parts: Array<{ text: string; marks: number }>; marks?: number; cells?: string; boxes?: number };
type Section = { heading?: string; title: string; instruction?: string; passage?: string; kind: "MCQ" | "FILL" | "TRUE_FALSE" | "SHORT" | "LONG" | "CREATIVE" | "ORAL" | "BOX"; numbering?: "NUMBER" | "LETTER" | "PAREN" | "BULLET" | "NONE"; answerCount?: number; marksEach?: number; items: Item[] };
export type PaperDoc = {
  lang: "bn" | "en" | "ar"; layout: "WRITTEN" | "ORAL"; header: { schoolName: string; examName: string; className: string; subjectName: string };
  durationMinutes: number; fullMarks: number; showPartMarks: boolean; page?: Partial<PagePrefs>; sections: Section[]; draft?: boolean; logo?: PdfLogo;
};

const BN = "০১২৩৪৫৬৭৮৯", AR = "٠١٢٣٤٥٦٧٨٩";
const digits = (n: number | string, lang: PaperDoc["lang"]) => String(n).replace(/\d/g, (d) => (lang === "bn" ? BN[+d] : lang === "ar" ? AR[+d] : d));
const pad2 = (n: number) => String(n).padStart(2, "0");

const LETTERS = {
  bn: ["ক", "খ", "গ", "ঘ", "ঙ", "চ", "ছ", "জ", "ঝ", "ঞ", "ট", "ঠ"],
  en: ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"],
  ar: ["أ", "ب", "ت", "ث", "ج", "ح", "خ", "د", "ذ", "ر", "ز", "س"],
};
const T = {
  bn: { time: "সময়ঃ", full: "পূর্ণমানঃ", cls: "শ্রেণিঃ", sub: "বিষয়ঃ", name: "নামঃ", roll: "রোলঃ", got: "প্রাপ্ত নম্বরঃ", any: (n: string) => `(যেকোন ${n}টি)`, secSep: "।", itemSep: ")", draft: "খসড়া — পরীক্ষায় ব্যবহারের জন্য নয়",
    dur: (h: string, m: string, hn: number, mn: number) => [hn ? `${h} ঘন্টা` : "", mn ? `${m} মিনিট` : ""].filter(Boolean).join(" ") },
  en: { time: "Time:", full: "Full marks:", cls: "Class:", sub: "Sub:", name: "Name:", roll: "Roll:", got: "Marks obtained:", any: (n: string) => `(any ${n})`, secSep: ".", itemSep: ".", draft: "DRAFT — not for exam use",
    dur: (h: string, m: string, hn: number, mn: number) => [hn ? `${h} ${hn === 1 ? "hour" : "hours"}` : "", mn ? `${m} minutes` : ""].filter(Boolean).join(" ") },
  ar: { time: "الوقت:", full: "الدرجات الكاملة:", cls: "الصف", sub: "الموضوع:", name: "الاسم:", roll: "الرقم:", got: "الدرجة:", any: (n: string) => `(أجب عن ${n} فقط)`, secSep: "-", itemSep: "-", draft: "مسودة — ليست للاستخدام في الامتحان",
    dur: (h: string, m: string, hn: number, mn: number) => [hn ? `${h} ساعة` : "", mn ? `${m} دقيقة` : ""].filter(Boolean).join(" و ") },
};

/** Mostly-Arabic lines inside an LTR paper (hadith, verses) are centred and run right to left. */
function mostlyArabic(s: string): boolean {
  let ar = 0, other = 0;
  for (const ch of s) {
    const c = ch.codePointAt(0) ?? 0;
    if ((c >= 0x0600 && c <= 0x06ff) || (c >= 0xfb50 && c <= 0xfdff) || (c >= 0xfe70 && c <= 0xfeff)) ar++;
    else if (/\p{L}/u.test(ch)) other++;
  }
  return ar > 0 && ar >= other * 2;
}

type Col = { x: number; w: number };
type PagePrefs = ReturnType<typeof pagePrefs>;

/** Lays text into columns, moving to the next column, then the next page. `dry` measures without drawing or adding pages. */
class Flow {
  col = 0;
  y: number;
  overflow = false;
  mcqPerRow = 0; // 0 = as many as fit
  constructor(private doc: Pdf, private cols: Col[], private colTop: number, private bottom: number, startY: number, private rtl: boolean, private dry = false, private paged = true) {
    this.y = startY;
  }
  get x() { return this.cols[this.col].x; }
  get w() { return this.cols[this.col].w; }
  ensure(h: number) {
    if (this.y + h <= this.bottom) return;
    if (this.col + 1 < this.cols.length) { this.col++; this.y = this.colTop; return; }
    if (this.dry || !this.paged) { this.overflow = true; return; }
    this.doc.addPage();
    this.col = 0;
    this.y = this.colTop;
  }
  gap(h: number) { if (this.y > this.colTop) this.y += h; }

  /** A wrapped paragraph. `prefix` hangs at the start edge, `endText` sits at the end edge of the first line. */
  para(raw: string, o: { size?: number; weight?: "regular" | "bold"; indent?: number; prefix?: string; endText?: string; center?: boolean; after?: number } = {}) {
    const text = richText(raw); // **bold** and ++underline++ from the editor
    const size = o.size ?? 10.5;
    const weight = o.weight ?? "regular";
    const lh = size * 1.45;
    const indent = o.indent ?? 0;
    const endW = o.endText ? textWidth(this.doc, o.endText, size, "bold") + 8 : 0;
    const rtlLine = this.rtl || mostlyArabic(text);
    const lines = wrapLines(this.doc, text, this.w - indent - endW, size, weight);
    lines.forEach((line, i) => {
      this.ensure(lh);
      if (this.dry) { this.y += lh; return; }
      const x = this.x, w = this.w;
      const isRtl = this.rtl || mostlyArabic(line);
      const boxX = this.rtl ? x : x + indent;
      const boxW = w - indent - (i === 0 ? endW : 0);
      const boxXFixed = this.rtl ? x + (i === 0 ? endW : 0) : boxX;
      cell(this.doc, line, boxXFixed, this.y, boxW, { size, weight, align: o.center || (!this.rtl && isRtl) ? "center" : isRtl ? "right" : "left", rtl: isRtl });
      if (i === 0 && o.prefix) {
        const pw = textWidth(this.doc, o.prefix, size, weight);
        cell(this.doc, o.prefix, this.rtl ? x + w - pw : x, this.y, pw + 2, { size, weight, rtl: this.rtl, align: "left" });
      }
      if (i === 0 && o.endText) {
        cell(this.doc, o.endText, this.rtl ? x : x + w - endW + 8, this.y, endW - 8, { size, weight: "bold", align: this.rtl ? "left" : "right" });
      }
      this.y += lh;
    });
    this.y += o.after ?? 2;
  }

  /** A row of writing boxes (nursery handwriting). Each entry is the letter printed in the box; an empty entry is an empty box. Wraps to more rows. */
  boxes(entries: string[], indent: number, size: number) {
    const side = size * 2.2;
    const avail = this.w - indent;
    const perRow = Math.max(1, Math.floor(avail / side));
    for (let i = 0; i < entries.length; i += perRow) {
      const row = entries.slice(i, i + perRow);
      this.ensure(side + 4);
      if (!this.dry) {
        row.forEach((label, c) => {
          const bx = this.rtl ? this.x + this.w - indent - (c + 1) * side : this.x + indent + c * side;
          this.doc.save().lineWidth(0.7).strokeColor("#000").rect(bx, this.y, side, side).stroke().restore();
          if (label) cell(this.doc, label, bx, this.y + (side - size * 1.2) / 2, side, { size, align: "center", rtl: this.rtl });
        });
      }
      this.y += side + 4;
    }
  }

  /** Options laid out as one row, two columns or a stack, whichever fits. */
  options(rawLabels: string[], indent: number, size: number) {
    const labels = rawLabels.map(richText);
    const lh = size * 1.45;
    const n = labels.length;
    const avail = this.w - indent;
    const widest = Math.max(...labels.map((l) => textWidth(this.doc, l, size)));
    const auto = widest + 10 <= avail / n && n <= 4 ? n : widest + 10 <= avail / 2 ? 2 : 1;
    // A fixed choice is only honoured when the longest option still fits that many to a row.
    const fixed = this.mcqPerRow > 0 ? Math.min(this.mcqPerRow, n) : 0;
    const perRow = fixed && (fixed === 1 || widest + 10 <= avail / fixed) ? fixed : auto;
    const cw = avail / perRow;
    for (let i = 0; i < n; i += perRow) {
      const row = labels.slice(i, i + perRow);
      const stacked = perRow === 1 ? wrapLines(this.doc, row[0], avail, size) : [""];
      const rows = perRow === 1 ? stacked.length : 1;
      this.ensure(lh * rows);
      if (this.dry) { this.y += lh * rows; continue; }
      row.forEach((label, c) => {
        if (perRow === 1) { stacked.forEach((ln, k) => cell(this.doc, ln, this.rtl ? this.x : this.x + indent, this.y + k * lh, avail, { size, align: this.rtl ? "right" : "left", rtl: this.rtl })); return; }
        const cx = this.rtl ? this.x + this.w - indent - (c + 1) * cw : this.x + indent + c * cw;
        cell(this.doc, label, cx, this.y, cw - 6, { size, align: this.rtl ? "right" : "left", rtl: this.rtl });
      });
      this.y += lh * rows;
    }
    this.y += 2;
  }
}
// Kept as a no-op so the paragraph helper stays readable when a line's direction is decided per line.

/** Header block: logo at the start edge, school and exam lines centred, then time and full marks. Returns the y below it. */
function header(doc: Pdf, doc2: PaperDoc, col: Col, top: number, rtl: boolean, dry: boolean, infoBox = false): number {
  const t = T[doc2.lang];
  const h = doc2.header;
  let y = top;
  if (!dry) topLogo(doc, rtl ? col.x + col.w - 54 : col.x, y, 54);
  const nameSize = [16, 14, 12, 10.5].find((s) => textWidth(doc, h.schoolName, s, "bold") <= col.w - 8) ?? 10;
  if (!dry) cell(doc, h.schoolName, col.x, y + 2, col.w, { size: nameSize, weight: "bold", align: "center", rtl });
  y += 22;
  const line = (text: string, size = 10.5, weight: "regular" | "bold" = "regular") => {
    const sz = fitSize(doc, text, col.w, size, weight); // shrink a long name instead of cutting it off
    if (!dry) cell(doc, text, col.x, y, col.w, { size: sz, align: "center", weight, rtl });
    y += size + 5;
  };
  line(h.examName, 11);
  line(`${t.cls} ${h.className}`);
  line(`${t.sub} ${h.subjectName}`);
  y += 2;
  const d = splitDuration(doc2.durationMinutes);
  const time = `${t.time} ${t.dur(digits(d.hours, doc2.lang), digits(d.minutes, doc2.lang), d.hours, d.minutes)}`.trim();
  const full = `${t.full} ${digits(doc2.fullMarks, doc2.lang)}`;
  if (!dry) {
    cell(doc, rtl ? full : time, col.x, y, col.w / 2, { size: 10.5, align: "left", rtl });
    cell(doc, rtl ? time : full, col.x + col.w / 2, y, col.w / 2, { size: 10.5, align: "right", rtl });
    doc.save().lineWidth(0.5).moveTo(col.x, y + 15).lineTo(col.x + col.w, y + 15).stroke("#333").restore();
  }
  y += 22;
  if (infoBox) {
    const labels = [t.name, t.roll, t.got];
    const gap = 10, w = (col.w - gap * 2) / 3;
    labels.forEach((label, i) => {
      const x = rtl ? col.x + col.w - (i + 1) * w - i * gap : col.x + i * (w + gap);
      if (!dry) {
        cell(doc, label, x, y, w, { size: 9.5, align: rtl ? "right" : "left", rtl });
        doc.save().lineWidth(0.5).moveTo(x, y + 13).lineTo(x + w, y + 13).stroke("#333").restore();
      }
    });
    y += 22;
  }
  return y;
}

/** The questions of every section, in the order and numbering the school prints. */
function body(flow: Flow, p: PaperDoc, rtl: boolean, size = 10.5) {
  const t = T[p.lang];
  const L = LETTERS[p.lang];
  flow.mcqPerRow = pagePrefs(p.page).mcqPerRow;
  const item = (n: number) => `${digits(n + 1, p.lang)}${t.itemSep}`;
  const letter = (n: number) => `${L[n] ?? ""}${p.lang === "ar" ? "-" : ")"}`;
  const indent = 20;
  let sectionNo = 0;
  for (const s of p.sections) {
    const hasTitle = s.title.trim().length > 0;
    flow.gap(5);
    if (s.heading?.trim()) { flow.ensure(size * 2.9); flow.para(s.heading, { size: 11.5, weight: "bold", center: true, after: 3 }); }
    const total = sectionTotal(s);
    if (hasTitle) {
      sectionNo++;
      const title = s.answerCount != null && s.answerCount < s.items.length ? `${s.title} ${t.any(digits(s.answerCount, p.lang))}` : s.title;
      flow.ensure(size * 1.45 * 3); // keep a title with its first question
      flow.para(title, { size, weight: "bold", prefix: `${digits(sectionNo, p.lang)}${t.secSep}`, indent, endText: digits(pad2(total), p.lang) });
    }
    if (s.instruction?.trim()) flow.para(s.instruction, { size: 10, indent: hasTitle ? indent : 0 });
    if (s.passage?.trim()) flow.para(s.passage, { size: 10.5, indent: hasTitle ? indent : 0, after: 4 });
    const style = s.numbering ?? (["MCQ", "FILL", "TRUE_FALSE", "ORAL", "BOX"].includes(s.kind) ? "NUMBER" : "LETTER");
    const base = hasTitle ? indent : 0;
    s.items.forEach((it, i) => {
      const marks = s.marksEach == null && it.marks != null ? digits(pad2(it.marks), p.lang) : undefined;
      const prefix = style === "NUMBER" ? item(i) : style === "LETTER" ? (s.kind === "CREATIVE" ? `${L[i] ?? ""}${t.secSep}` : letter(i)) : style === "PAREN" ? `(${L[i] ?? ""})` : style === "BULLET" ? "•" : undefined;
      const ind = base + (prefix ? 20 : 0);
      flow.ensure(size * 1.45 * (s.kind === "MCQ" ? 3 : 2));
      flow.para(it.text, { size, prefix, indent: ind, endText: marks, after: s.kind === "MCQ" ? 1 : 3 });
      if (s.kind === "BOX") flow.boxes(it.cells?.trim() ? it.cells.split(",").slice(0, 30).map((c) => c.trim()) : Array.from({ length: it.boxes ?? 6 }, () => ""), ind, size);
      if (s.kind === "MCQ") flow.options(it.options.map((o, k) => `${L[k]}${p.lang === "ar" ? "-" : ")"} ${o}`), ind, size - 0.5);
      if (s.kind === "CREATIVE") {
        it.parts.forEach((part, k) => flow.para(part.text, { size, prefix: letter(k), indent: ind + 20, endText: p.showPartMarks ? digits(part.marks, p.lang) : undefined, after: 2 }));
        flow.gap(2);
      }
    });
  }
}

function draftMark(doc: Pdf, p: PaperDoc) {
  if (!p.draft) return;
  const t = T[p.lang];
  doc.save().fillColor("#b00020");
  cell(doc, t.draft, 20, 8, doc.page.width - 40, { size: 9, weight: "bold", align: "center", rtl: p.lang === "ar" });
  doc.restore();
}

/**
 * Exam paper. WRITTEN: A4 landscape, two columns per sheet, header over the first column, sections flowing
 * down and across (cut or fold into A5 pages). ORAL: the same short paper repeated 4 (or 2) to a page for the examiners.
 */
export async function renderPaper(p: PaperDoc): Promise<Buffer> {
  const rtl = p.lang === "ar";
  const pp = pagePrefs(p.page);
  const doc = newPdf({ landscape: pp.orientation === "LANDSCAPE", margin: pp.margin, size: pp.size as "A4" | "A5" | "B5" | "LEGAL", logo: p.logo });
  const W = doc.page.width, H = doc.page.height, m = pp.margin, gutter = pp.columns === 2 ? 26 : 0;
  const colW = (W - 2 * m - gutter) / pp.columns;
  const left: Col = { x: m, w: colW }, right: Col = { x: m + colW + gutter, w: colW };
  const cols: Col[] = pp.columns === 1 ? [left] : rtl ? [right, left] : [left, right];
  const top = Math.min(26, m + 4), bottom = H - m;
  const rule = () => {
    if (pp.columns === 2 && pp.columnRule && p.layout !== "ORAL") doc.save().lineWidth(0.4).strokeColor("#888").moveTo(m + colW + gutter / 2, top).lineTo(m + colW + gutter / 2, bottom).stroke().restore();
  };
  draftMark(doc, p);
  rule();
  doc.on("pageAdded", () => { draftMark(doc, p); rule(); });

  if (p.layout === "ORAL") {
    const gap = 14;
    const bw = (W - 2 * m - gap) / 2;
    const quarter = (H - 2 * m - gap) / 2;
    const fit = (box: Col, h: number) => {
      const f = new Flow(doc, [box], 0, h, header(doc, p, box, 0, rtl, true, pp.infoBox), rtl, true, false);
      body(f, p, rtl, pp.fontSize);
      return !f.overflow;
    };
    const copies = fit({ x: 0, w: bw }, quarter) ? 4 : fit({ x: 0, w: bw }, H - 2 * m) ? 2 : 1;
    if (copies > 1) {
      const slots = Array.from({ length: copies }, (_, i) => ({ x: m + (i % 2) * (bw + gap), y: copies === 4 ? m + Math.floor(i / 2) * (quarter + gap) : m, h: copies === 4 ? quarter : H - 2 * m }));
      doc.save().lineWidth(0.4).dash(3, { space: 3 }).strokeColor("#999");
      doc.moveTo(W / 2, m / 2).lineTo(W / 2, H - m / 2).stroke();
      if (copies === 4) doc.moveTo(m / 2, H / 2).lineTo(W - m / 2, H / 2).stroke();
      doc.restore();
      slots.forEach((s) => {
        const box = { x: s.x, w: bw };
        const f = new Flow(doc, [box], s.y, s.y + s.h, header(doc, p, box, s.y, rtl, false, pp.infoBox), rtl, false, false);
        body(f, p, rtl, pp.fontSize);
      });
      return finish(doc);
    }
  }
  const f = new Flow(doc, cols, top, bottom, header(doc, p, cols[0], top, rtl, false, pp.infoBox), rtl);
  body(f, p, rtl, pp.fontSize);
  return finish(doc);
}
