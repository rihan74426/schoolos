import "server-only";
import { cell, finish, newPdf, pageNumbers, topLogo, type PdfLogo } from "./kit";
import { labelsFor, weekdayOf } from "./labels";

export type Paper = { section: string; subject: string; maxMarks: number; date: string | null; startTime?: string | null; endTime?: string | null };
const slot = (p: { startTime?: string | null; endTime?: string | null }) => (p.startTime && p.endTime ? `${p.startTime}-${p.endTime}` : "");
type Head = { school: string; examName: string; term?: string; className: string; locale?: string; logo?: PdfLogo };

const examLine = (h: Head) => `${h.examName}${h.term ? ` (${h.term})` : ""} · ${h.className}`;

/** Exam routine: one row per subject and date; sections that share a paper are merged ("All" when every section). */
export async function renderRoutine(h: Head & { papers: Paper[]; sectionCount: number }): Promise<Buffer> {
  const L = labelsFor(h.locale);
  const doc = newPdf({ margin: 36, logo: h.logo });
  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom - 14;
  const merged = new Map<string, { date: string | null; time: string; subject: string; maxMarks: number; sections: string[] }>();
  for (const p of h.papers) {
    const key = `${p.date ?? "~"}|${slot(p)}|${p.subject}|${p.maxMarks}`;
    const row = merged.get(key) ?? { date: p.date, time: slot(p), subject: p.subject, maxMarks: p.maxMarks, sections: [] };
    row.sections.push(p.section);
    merged.set(key, row);
  }
  const rows = [...merged.values()].sort((a, b) => (a.date ?? "9999").localeCompare(b.date ?? "9999") || a.time.localeCompare(b.time) || a.subject.localeCompare(b.subject));
  const cols = [[L.date, 70], [L.day, 70], [L.time, 70], [L.subject, usable - 70 - 70 - 70 - 100 - 60], [L.section, 100], [L.fullMarks, 60]] as const;

  const header = (): number => {
    let y = doc.page.margins.top;
    topLogo(doc, left, y, 40);
    cell(doc, h.school, left, y, usable, { size: 16, weight: "bold", align: "center" }); y += 22;
    cell(doc, L.routine, left, y, usable, { size: 12, weight: "bold", align: "center" }); y += 17;
    cell(doc, examLine(h), left, y, usable, { size: 10, align: "center" }); y += 24;
    doc.save().rect(left, y - 3, usable, 18).fill("#e8e8e8").restore(); doc.fillColor("black");
    let x = left;
    for (const [label, w] of cols) { cell(doc, label, x + 3, y + 1, w - 6, { size: 9, weight: "bold" }); x += w; }
    return y + 20;
  };
  let y = header();
  rows.forEach((r, i) => {
    if (y + 18 > bottom) { doc.addPage(); y = header(); }
    if (i % 2 === 1) { doc.save().rect(left, y - 2, usable, 18).fill("#f6f6f6").restore(); doc.fillColor("black"); }
    const sections = r.sections.length >= h.sectionCount ? L.allSections : r.sections.sort().join(", ");
    const cells = [r.date ?? L.tba, r.date ? weekdayOf(r.date, L) : "—", r.time || "—", r.subject, sections, String(r.maxMarks)];
    let x = left;
    cols.forEach(([, w], k) => { cell(doc, cells[k], x + 3, y + 1, w - 6, { size: 9 }); x += w; });
    y += 18;
  });
  if (!rows.length) cell(doc, "—", left, y, usable, { size: 9 });
  pageNumbers(doc, `${h.school} · ${h.examName}`);
  return finish(doc);
}

export type AdmitStudent = { name: string; roll: string; section: string; serial?: string; reissue?: number; room?: string; seat?: string; arrangements?: string[]; papers: Array<{ subject: string; date: string | null; time?: string }> };

/** Admit cards, two per A4 page with a cut line. Each card lists the papers of the student's own section. */
export async function renderAdmitCards(h: Head & { students: AdmitStudent[] }): Promise<Buffer> {
  const L = labelsFor(h.locale);
  const doc = newPdf({ margin: 30, logo: h.logo });
  const left = doc.page.margins.left;
  const w = doc.page.width - left - doc.page.margins.right;
  const cardH = (doc.page.height - doc.page.margins.top - doc.page.margins.bottom - 16) / 2;
  h.students.forEach((s, i) => {
    if (i > 0 && i % 2 === 0) doc.addPage();
    const top = doc.page.margins.top + (i % 2) * (cardH + 16);
    doc.save().lineWidth(0.8).rect(left, top, w, cardH).stroke("#444").restore();
    const x = left + 12, iw = w - 24;
    let y = top + 10;
    topLogo(doc, x, y, 30);
    cell(doc, h.school, x, y, iw, { size: 14, weight: "bold", align: "center" }); y += 19;
    cell(doc, `${L.admitCard} — ${examLine(h)}`, x, y, iw, { size: 9.5, weight: "bold", align: "center" }); y += 22;
    cell(doc, `${L.name}: ${s.name}`, x, y, iw * 0.62, { size: 10, weight: "bold" });
    cell(doc, `${L.roll}: ${s.roll}`, x + iw * 0.62, y, iw * 0.38, { size: 10, weight: "bold" }); y += 15;
    cell(doc, `${L.class}: ${h.className}`, x, y, iw * 0.62, { size: 9 });
    cell(doc, `${L.section}: ${s.section}`, x + iw * 0.62, y, iw * 0.38, { size: 9 }); y += 14;
    if (s.room || s.serial) {
      cell(doc, s.room ? `${L.room}: ${s.room}${s.seat ? ` · ${L.seat}: ${s.seat}` : ""}` : "", x, y, iw * 0.62, { size: 9, weight: "bold" });
      if (s.serial) cell(doc, `${L.serial}: ${s.serial}${s.reissue && s.reissue > 1 ? ` · ${L.reissue} ${s.reissue - 1}` : ""}`, x + iw * 0.45, y, iw * 0.55, { size: 8, align: "right" });
    }
    if (s.arrangements?.length) { y += 13; cell(doc, `${L.arrangements}: ${s.arrangements.map((k) => L.kinds[k] ?? k).join(", ")}`, x, y, iw, { size: 8.5, weight: "bold" }); }
    y += 16;
    const cols = [[L.subject, iw - 260], [L.date, 90], [L.day, 80], [L.time, 90]] as const;
    doc.save().rect(x, y - 2, iw, 15).fill("#e8e8e8").restore(); doc.fillColor("black");
    let cx = x;
    for (const [label, cw] of cols) { cell(doc, label, cx + 3, y, cw - 6, { size: 8.5, weight: "bold" }); cx += cw; }
    y += 16;
    const maxRows = Math.floor((top + cardH - 62 - y) / 13);
    const papers = s.papers.slice(0, maxRows);
    for (const p of papers) {
      const cells = [p.subject, p.date ?? L.tba, p.date ? weekdayOf(p.date, L) : "—", p.time || "—"];
      cx = x;
      cols.forEach(([, cw], k) => { cell(doc, cells[k], cx + 3, y, cw - 6, { size: 8.5 }); cx += cw; });
      y += 13;
    }
    if (s.papers.length > papers.length) cell(doc, `+ ${s.papers.length - papers.length}`, x + 3, y, 60, { size: 8 });
    const sy = top + cardH - 30;
    cell(doc, L.notes, x, sy - 16, iw, { size: 7.5 });
    doc.save().lineWidth(0.5).moveTo(x, sy + 10).lineTo(x + 130, sy + 10).moveTo(x + iw - 130, sy + 10).lineTo(x + iw, sy + 10).stroke("#444").restore();
    cell(doc, L.classTeacher, x, sy + 12, 130, { size: 8 });
    cell(doc, L.principal, x + iw - 130, sy + 12, 130, { size: 8, align: "right" });
  });
  if (!h.students.length) cell(doc, "—", left, doc.page.margins.top, w, { size: 9 });
  pageNumbers(doc, `${h.school} · ${h.examName}`);
  return finish(doc);
}
