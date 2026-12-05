import "server-only";
import { cell, finish, newPdf, pageNumbers } from "./kit";
import { labelsFor } from "./labels";

export type GridSlot = { weekday: number; period: number; subject: string; line2?: string };
export type GridSheet = { title: string; weekdays: number[]; periods: number; slots: GridSlot[] };

/**
 * Weekly routine, one landscape page per sheet: rows = school days, columns = periods.
 * Used for a class (line2 = teacher) and for a teacher (line2 = class and section).
 */
export async function renderWeekGrid(h: { school: string; locale?: string; kind: "class" | "teacher"; sheets: GridSheet[] }): Promise<Buffer> {
  const L = labelsFor(h.locale);
  const doc = newPdf({ landscape: true, margin: 30 });
  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const rowH = 46;
  h.sheets.forEach((sheet, i) => {
    if (i > 0) doc.addPage();
    let y = doc.page.margins.top;
    cell(doc, h.school, left, y, usable, { size: 16, weight: "bold", align: "center" }); y += 22;
    cell(doc, h.kind === "class" ? L.classRoutine : L.teacherRoutine, left, y, usable, { size: 12, weight: "bold", align: "center" }); y += 17;
    cell(doc, sheet.title, left, y, usable, { size: 11, align: "center" }); y += 26;
    const dayW = 90;
    const colW = (usable - dayW) / Math.max(sheet.periods, 1);
    const byKey = new Map(sheet.slots.map((s) => [`${s.weekday}:${s.period}`, s]));
    doc.save().rect(left, y, usable, 20).fill("#e8e8e8").restore(); doc.fillColor("black");
    cell(doc, L.day, left + 4, y + 5, dayW - 8, { size: 9, weight: "bold" });
    for (let p = 1; p <= sheet.periods; p++) cell(doc, `${L.period} ${p}`, left + dayW + (p - 1) * colW + 4, y + 5, colW - 8, { size: 9, weight: "bold", align: "center" });
    y += 20;
    for (const d of sheet.weekdays) {
      doc.save().lineWidth(0.5).rect(left, y, usable, rowH).stroke("#999").restore();
      cell(doc, L.days[d], left + 4, y + rowH / 2 - 5, dayW - 8, { size: 9.5, weight: "bold" });
      for (let p = 1; p <= sheet.periods; p++) {
        const x = left + dayW + (p - 1) * colW;
        doc.save().lineWidth(0.5).moveTo(x, y).lineTo(x, y + rowH).stroke("#999").restore();
        const s = byKey.get(`${d}:${p}`);
        if (!s) { cell(doc, "—", x + 4, y + rowH / 2 - 5, colW - 8, { size: 9, align: "center" }); continue; }
        cell(doc, s.subject, x + 4, y + (s.line2 ? 11 : 17), colW - 8, { size: 9, weight: "bold", align: "center" });
        if (s.line2) cell(doc, s.line2, x + 4, y + 26, colW - 8, { size: 8, align: "center" });
      }
      y += rowH;
    }
  });
  if (!h.sheets.length) cell(doc, "—", left, doc.page.margins.top, usable, { size: 9 });
  pageNumbers(doc, h.school);
  return finish(doc);
}
