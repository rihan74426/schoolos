import "server-only";
import { cell, finish, newPdf, pageNumbers, topLogo, type PdfLogo } from "./kit";

export type MarksheetRow = {
  studentNumber: string;
  name: string;
  section: string;
  subjects: Array<{ name: string; status: string; marks: number | null; passed: boolean | null }>;
  totalMarks: number;
  totalMax: number;
  percent: number;
  gpa: number | null;
  grade: string;
  passed: boolean;
};

export type MarksheetInput = {
  school: string;
  examName: string;
  className: string;
  term?: string;
  version: number;
  publishedOn: string; // YYYY-MM-DD
  rows: MarksheetRow[];
  logo?: PdfLogo;
};

const num = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/0+$/, "").replace(/\.$/, ""));

/** Class marksheet: one row per student, one column per subject, landscape, header repeated on every page. */
export async function renderMarksheet(data: MarksheetInput): Promise<Buffer> {
  const doc = newPdf({ landscape: true, margin: 28, logo: data.logo });
  const left = doc.page.margins.left;
  const usable = doc.page.width - left - doc.page.margins.right;
  const bottom = doc.page.height - doc.page.margins.bottom - 14;
  const names = [...new Set(data.rows.flatMap((r) => r.subjects.map((s) => s.name)))];
  const fixed = [["Roll", 44], ["Name", 130], ["Sec", 28]] as const;
  const tail = [["Total", 44], ["%", 36], ["GPA", 32], ["Grade", 34], ["Result", 40]] as const;
  const fixedW = [...fixed, ...tail].reduce((a, [, w]) => a + w, 0);
  const subW = Math.max(30, (usable - fixedW) / Math.max(names.length, 1));
  const size = names.length > 12 ? 6.5 : 8;
  const rowH = 17;

  const header = (first: boolean): number => {
    let y = doc.page.margins.top;
    const off = topLogo(doc, left, y, 34);
    cell(doc, data.school, left + off, y, usable - off, { size: 15, weight: "bold" });
    y += 20;
    cell(doc, `Marksheet — ${data.examName}${data.term ? ` (${data.term})` : ""} · ${data.className}`, left + off, y, usable - off, { size: 10, weight: "bold" });
    y += 14;
    if (first) {
      const passed = data.rows.filter((r) => r.passed).length;
      cell(doc, `Result version ${data.version} · published ${data.publishedOn} · ${passed} of ${data.rows.length} passed`, left, y, usable, { size: 8 });
    }
    y += 16;
    doc.save().rect(left, y - 3, usable, rowH + 2).fill("#e8e8e8").restore();
    doc.fillColor("black");
    let x = left;
    const put = (label: string, w: number, align: "left" | "center" = "center") => { cell(doc, label, x + 2, y + 1, w - 4, { size, weight: "bold", align }); x += w; };
    put("Roll", 44, "left"); put("Name", 130, "left"); put("Sec", 28);
    for (const n of names) put(n, subW);
    for (const [label, w] of tail) put(label, w);
    return y + rowH + 2;
  };

  let y = header(true);
  const rows = [...data.rows].sort((a, b) => a.section.localeCompare(b.section) || a.studentNumber.localeCompare(b.studentNumber, undefined, { numeric: true }));
  rows.forEach((r, i) => {
    if (y + rowH > bottom) { doc.addPage(); y = header(false); }
    if (i % 2 === 1) { doc.save().rect(left, y - 2, usable, rowH).fill("#f6f6f6").restore(); doc.fillColor("black"); }
    let x = left;
    const put = (text: string, w: number, align: "left" | "center" | "right" = "center", weight: "regular" | "bold" = "regular") => { cell(doc, text, x + 2, y + 1, w - 4, { size, align, weight }); x += w; };
    put(r.studentNumber, 44, "left"); put(r.name, 130, "left"); put(r.section, 28);
    const bySubject = new Map(r.subjects.map((s) => [s.name, s]));
    for (const n of names) {
      const s = bySubject.get(n);
      put(!s ? "—" : s.status === "ABSENT" ? "Abs*" : s.status === "EXEMPT" ? "Ex" : `${num(s.marks ?? 0)}${s.passed === false ? "*" : ""}`, subW);
    }
    put(`${num(r.totalMarks)}/${num(r.totalMax)}`, 44); put(num(r.percent), 36); put(r.gpa === null ? "—" : r.gpa.toFixed(2), 32);
    put(r.grade ?? "—", 34, "center", "bold"); put(r.passed ? "Pass" : "Fail", 40, "center", r.passed ? "regular" : "bold");
    y += rowH;
  });
  if (y + 12 > bottom) { doc.addPage(); y = doc.page.margins.top; }
  cell(doc, "* failed or absent in the subject. Ex = exempt. Totals count exempt subjects out.", left, y + 4, usable, { size: 7 });
  pageNumbers(doc, `${data.school} · ${data.examName}`);
  return finish(doc);
}
