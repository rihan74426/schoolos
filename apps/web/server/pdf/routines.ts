import "server-only";
import { cell, finish, newPdf, pageNumbers, topLogo, wrapCell, type Pdf, type PdfLogo } from "./kit";
import { effectDate, labelsFor, num, ordinal, weekOrder, type Labels } from "./labels";

/** Student-facing and teacher-facing routine documents, in the layouts schools already print. */

const footer = (doc: Pdf, L: Labels, effect: string | undefined, left: number, y: number) => {
  const d = effectDate(effect);
  if (d) cell(doc, `${L.effectFrom}: ${d}`, left, y, 200, { size: 8.5 });
};

/** Corner cell with a diagonal: period across the top right, day down the bottom left. */
function corner(doc: Pdf, L: Labels, x: number, y: number, w: number, h: number) {
  doc.save().lineWidth(0.6).moveTo(x, y).lineTo(x + w, y + h).stroke("#444").restore();
  cell(doc, L.period, x + 3, y + 3, w - 6, { size: 8.5, align: "right" });
  cell(doc, L.dayWord, x + 4, y + h - 13, w - 8, { size: 8.5 });
}

export type ClassSheet = { title: string; weekdays: number[]; periods: number; slots: Array<{ weekday: number; period: number; subject: string }> };

/**
 * Weekly class routine for students: rows = days (Saturday first), columns = periods, subject only.
 * A subject equal to the day above prints as a ditto mark. Two or more classes share a page.
 */
export async function renderClassRoutines(h: { school: string; locale?: string; logo?: PdfLogo; effect?: string; sheets: ClassSheet[] }): Promise<Buffer> {
  const L = labelsFor(h.locale);
  const doc = newPdf({ margin: 36, logo: h.logo });
  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom - 14;
  const rowH = 34, headH = 30, dayW = 70;
  let y = doc.page.margins.top;
  h.sheets.forEach((sheet, i) => {
    const days = weekOrder(sheet.weekdays);
    const blockH = 66 + headH + days.length * rowH + 40;
    if (i > 0 && y + blockH > bottom) { doc.addPage(); y = doc.page.margins.top; }
    topLogo(doc, left, y, 48);
    cell(doc, h.school, left, y, usable, { size: 17, weight: "bold", align: "center" });
    cell(doc, L.weekly, left, y + 24, usable, { size: 10, align: "center" });
    cell(doc, `${L.classColon} ${sheet.title}`, left, y + 42, usable, { size: 10.5, align: "center" });
    y += 66;
    const colW = Math.min(78, (usable - dayW) / Math.max(sheet.periods, 1));
    const tableW = dayW + colW * sheet.periods;
    const x0 = left + (usable - tableW) / 2;
    doc.save().lineWidth(0.7).rect(x0, y, tableW, headH + days.length * rowH).stroke("#222").restore();
    corner(doc, L, x0, y, dayW, headH);
    for (let p = 1; p <= sheet.periods; p++) cell(doc, ordinal(p, L), x0 + dayW + (p - 1) * colW, y + 9, colW, { size: 10.5, align: "center" });
    const by = new Map(sheet.slots.map((s) => [`${s.weekday}:${s.period}`, s.subject]));
    let prev: Array<string | undefined> = [];
    days.forEach((d, r) => {
      const ry = y + headH + r * rowH;
      doc.save().lineWidth(0.5).moveTo(x0, ry).lineTo(x0 + tableW, ry).stroke("#222").restore();
      cell(doc, L.shortDays[d], x0, ry + rowH / 2 - 6, dayW, { size: 10.5, align: "center" });
      const row: Array<string | undefined> = [];
      for (let p = 1; p <= sheet.periods; p++) {
        const x = x0 + dayW + (p - 1) * colW;
        doc.save().lineWidth(0.5).moveTo(x, y).lineTo(x, y + headH + days.length * rowH).stroke("#222").restore();
        const subject = by.get(`${d}:${p}`);
        row.push(subject);
        if (subject) wrapCell(doc, subject === prev[p - 1] ? "”" : subject, x + 3, ry + 2, colW - 6, rowH - 4, { size: subject === prev[p - 1] ? 16 : 10 });
      }
      prev = row;
    });
    doc.save().lineWidth(0.5).moveTo(x0 + dayW, y).lineTo(x0 + dayW, y + headH + days.length * rowH).stroke("#222").restore();
    y += headH + days.length * rowH;
    footer(doc, L, h.effect, x0 + tableW - 140, y + 6);
    y += 40;
  });
  if (!h.sheets.length) cell(doc, "—", left, y, usable, { size: 9 });
  pageNumbers(doc, h.school);
  return finish(doc);
}

export type TeacherCell = { subject: string; classes: string } | null;
export type TeacherGroup = { title: string; periods: number; rows: Array<{ name: string; cells: TeacherCell[] }> };

/**
 * Teachers' routine, everything together: rows = teachers, each period split into subject | class.
 * Days that print identically are merged into one page whose title lists them.
 */
export async function renderTeacherSheet(h: { school: string; locale?: string; logo?: PdfLogo; effect?: string; times?: string[]; groups: TeacherGroup[] }): Promise<Buffer> {
  const L = labelsFor(h.locale);
  const doc = newPdf({ landscape: true, margin: 24, logo: h.logo });
  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom - 16;
  const nameW = 140, headH = 34, rowH = 36;
  let first = true;
  const page = (title: string) => {
    if (!first) doc.addPage();
    first = false;
    let y = doc.page.margins.top;
    topLogo(doc, left, y, 36);
    cell(doc, h.school, left, y, usable, { size: 16, weight: "bold", align: "center" });
    cell(doc, `${L.teachersRoutine}: ${title}`, left, y + 21, usable, { size: 10, align: "center" });
    return y + 40;
  };
  for (const g of h.groups) {
    const colW = (usable - nameW) / Math.max(g.periods, 1);
    const classW = Math.min(30, colW * 0.36);
    const drawHead = (y: number) => {
      doc.save().lineWidth(0.7).rect(left, y, usable, headH).stroke("#222").restore();
      cell(doc, L.teacherName, left, y + headH / 2 - 5, nameW, { size: 10, align: "center" });
      for (let p = 1; p <= g.periods; p++) {
        const x = left + nameW + (p - 1) * colW;
        doc.save().lineWidth(0.5).moveTo(x, y).lineTo(x, y + headH).stroke("#222").restore();
        const t = h.times?.[p - 1];
        cell(doc, `${ordinal(p, L)} ${L.period}`, x, y + (t ? 5 : 11), colW, { size: 9, weight: "bold", align: "center" });
        if (t) cell(doc, t, x, y + 19, colW, { size: 8, align: "center" });
      }
      return y + headH;
    };
    let y = drawHead(page(g.title));
    g.rows.forEach((r) => {
      if (y + rowH > bottom) { y = drawHead(page(g.title)); }
      doc.save().lineWidth(0.5).rect(left, y, usable, rowH).stroke("#222").restore();
      wrapCell(doc, r.name, left + 4, y + 2, nameW - 8, rowH - 4, { size: 9.5, align: "left" });
      for (let p = 1; p <= g.periods; p++) {
        const x = left + nameW + (p - 1) * colW;
        doc.save().lineWidth(0.5).moveTo(x, y).lineTo(x, y + rowH).stroke("#222").restore();
        const c = r.cells[p - 1];
        if (!c) continue;
        doc.save().lineWidth(0.3).moveTo(x + colW - classW, y).lineTo(x + colW - classW, y + rowH).stroke("#888").restore();
        wrapCell(doc, c.subject, x + 2, y + 2, colW - classW - 4, rowH - 4, { size: 8.5 });
        wrapCell(doc, c.classes, x + colW - classW + 1, y + 2, classW - 2, rowH - 4, { size: 8.5 });
      }
      y += rowH;
    });
    footer(doc, L, h.effect, left, y + 6);
  }
  if (!h.groups.length) { page("—"); }
  pageNumbers(doc, h.school);
  return finish(doc);
}

export type MasterCell = { subject: string; teacher?: string } | null;
export type MasterGroup = { department: string; title: string; periods: number; rows: Array<{ label: string; cells: MasterCell[] }> };

/** Department master for leadership: rows = classes of one department, columns = periods, subject over teacher. One group per day or merged days. */
export async function renderMaster(h: { school: string; locale?: string; logo?: PdfLogo; effect?: string; times?: string[]; groups: MasterGroup[] }): Promise<Buffer> {
  const L = labelsFor(h.locale);
  const doc = newPdf({ landscape: true, margin: 24, logo: h.logo });
  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom - 16;
  const nameW = 100, headH = 34, rowH = 36;
  let first = true;
  const page = (g: MasterGroup) => {
    if (!first) doc.addPage();
    first = false;
    const y = doc.page.margins.top;
    topLogo(doc, left, y, 36);
    cell(doc, h.school, left, y, usable, { size: 16, weight: "bold", align: "center" });
    cell(doc, `${L.departmentRoutine}: ${g.department} (${g.title})`, left, y + 21, usable, { size: 10, align: "center" });
    return y + 40;
  };
  for (const g of h.groups) {
    const colW = (usable - nameW) / Math.max(g.periods, 1);
    const head = (y: number) => {
      doc.save().lineWidth(0.7).rect(left, y, usable, headH).stroke("#222").restore();
      cell(doc, L.class, left, y + headH / 2 - 5, nameW, { size: 10, align: "center" });
      for (let p = 1; p <= g.periods; p++) {
        const x = left + nameW + (p - 1) * colW;
        doc.save().lineWidth(0.5).moveTo(x, y).lineTo(x, y + headH).stroke("#222").restore();
        const t = h.times?.[p - 1];
        cell(doc, `${ordinal(p, L)} ${L.period}`, x, y + (t ? 5 : 11), colW, { size: 9, weight: "bold", align: "center" });
        if (t) cell(doc, t, x, y + 19, colW, { size: 8, align: "center" });
      }
      return y + headH;
    };
    let y = head(page(g));
    g.rows.forEach((r) => {
      if (y + rowH > bottom) y = head(page(g));
      doc.save().lineWidth(0.5).rect(left, y, usable, rowH).stroke("#222").restore();
      wrapCell(doc, r.label, left + 4, y + 2, nameW - 8, rowH - 4, { size: 9.5, weight: "bold", align: "left" });
      for (let p = 1; p <= g.periods; p++) {
        const x = left + nameW + (p - 1) * colW;
        doc.save().lineWidth(0.5).moveTo(x, y).lineTo(x, y + rowH).stroke("#222").restore();
        const c = r.cells[p - 1];
        if (!c) continue;
        cell(doc, c.subject, x + 3, y + (c.teacher ? 8 : 14), colW - 6, { size: 9, weight: "bold", align: "center" });
        if (c.teacher) cell(doc, c.teacher, x + 3, y + 21, colW - 6, { size: 7.5, align: "center" });
      }
      y += rowH;
    });
    footer(doc, L, h.effect, left, y + 6);
  }
  if (!h.groups.length) cell(doc, "—", left, doc.page.margins.top, usable, { size: 9 });
  pageNumbers(doc, h.school);
  return finish(doc);
}

/** Single teacher's own week: rows = days, columns = periods; subject over class. */
export async function renderTeacherWeek(h: { school: string; locale?: string; logo?: PdfLogo; effect?: string; times?: string[]; sheets: Array<{ title: string; weekdays: number[]; periods: number; slots: Array<{ weekday: number; period: number; subject: string; classes: string }> }> }): Promise<Buffer> {
  const L = labelsFor(h.locale);
  const doc = newPdf({ landscape: true, margin: 30, logo: h.logo });
  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const dayW = 80, headH = 34, rowH = 46;
  h.sheets.forEach((s, i) => {
    if (i > 0) doc.addPage();
    let y = doc.page.margins.top;
    topLogo(doc, left, y, 36);
    cell(doc, h.school, left, y, usable, { size: 16, weight: "bold", align: "center" });
    cell(doc, `${L.teacherRoutine}: ${s.title}`, left, y + 21, usable, { size: 10.5, align: "center" });
    y += 44;
    const days = weekOrder(s.weekdays);
    const colW = (usable - dayW) / Math.max(s.periods, 1);
    doc.save().lineWidth(0.7).rect(left, y, usable, headH + days.length * rowH).stroke("#222").restore();
    corner(doc, L, left, y, dayW, headH);
    const by = new Map(s.slots.map((x) => [`${x.weekday}:${x.period}`, x]));
    for (let p = 1; p <= s.periods; p++) {
      const x = left + dayW + (p - 1) * colW;
      doc.save().lineWidth(0.5).moveTo(x, y).lineTo(x, y + headH + days.length * rowH).stroke("#222").restore();
      const t = h.times?.[p - 1];
      cell(doc, ordinal(p, L), x, y + (t ? 5 : 11), colW, { size: 10, weight: "bold", align: "center" });
      if (t) cell(doc, t, x, y + 19, colW, { size: 8, align: "center" });
    }
    days.forEach((d, r) => {
      const ry = y + headH + r * rowH;
      doc.save().lineWidth(0.5).moveTo(left, ry).lineTo(left + usable, ry).stroke("#222").restore();
      cell(doc, L.shortDays[d], left, ry + rowH / 2 - 6, dayW, { size: 10.5, align: "center" });
      for (let p = 1; p <= s.periods; p++) {
        const c = by.get(`${d}:${p}`);
        if (!c) continue;
        const x = left + dayW + (p - 1) * colW;
        wrapCell(doc, c.subject, x + 3, ry + 3, colW - 6, 24, { size: 9.5, weight: "bold" });
        wrapCell(doc, c.classes, x + 3, ry + 27, colW - 6, 16, { size: 8 });
      }
    });
    footer(doc, L, h.effect, left, y + headH + days.length * rowH + 6);
  });
  if (!h.sheets.length) cell(doc, "—", left, doc.page.margins.top, usable, { size: 9 });
  pageNumbers(doc, h.school);
  return finish(doc);
}

export { num };
