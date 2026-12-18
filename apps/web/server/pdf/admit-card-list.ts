import "server-only";
import { cell, finish, fitSize, newPdf, textWidth, topLogo, type Pdf, type PdfLogo } from "./kit";
import { labelsFor } from "./labels";

export type ListCard = { name: string; className: string; roll: string; section: string; date: string };
export type ListHead = { school: string; address?: string; phone?: string; termLine?: string; locale?: string; logo?: PdfLogo };

// Colours follow the printed card the school already uses. They are not a school setting yet.
const BLUE = "#0070c0", GREEN = "#92d050", TAB = "#4472c4";

function dotted(doc: Pdf, x1: number, x2: number, y: number) {
  doc.save().lineWidth(0.9).dash(1.2, { space: 2.4 }).strokeColor("#333").moveTo(x1, y).lineTo(x2, y).stroke().undash().restore();
}

/** Field: a label, then the value sitting on a dotted line. An empty value leaves the line to fill in by hand. */
function field(doc: Pdf, label: string, value: string, x: number, y: number, w: number) {
  doc.fillColor("#111");
  cell(doc, `${label}:`, x, y, w, { size: 13 });
  const lx = x + textWidth(doc, `${label}:`, 13) + 6;
  dotted(doc, lx, x + w, y + 15);
  if (value) {
    const room = x + w - lx - 2;
    cell(doc, value, lx + 2, y, room, { size: fitSize(doc, value, room, 13, "bold", 8), weight: "bold" });
  }
}

/** Admit cards in the madrasa's printed style, two per A4 page. Data comes from a list the user supplied; nothing here is stored. */
export async function renderListAdmitCards(h: ListHead & { cards: ListCard[]; defaults: { className: string; date: string } }): Promise<Buffer> {
  const L = labelsFor(h.locale);
  const doc = newPdf({ margin: 28, logo: h.logo });
  const left = doc.page.margins.left;
  const w = doc.page.width - left - doc.page.margins.right;
  const gap = 14;
  const cardH = (doc.page.height - doc.page.margins.top - doc.page.margins.bottom - gap) / 2;
  const hasTop = Boolean(h.logo && (h.logo.placement === "TOP" || h.logo.placement === "BOTH"));

  h.cards.forEach((c, i) => {
    if (i > 0 && i % 2 === 0) doc.addPage();
    const top = doc.page.margins.top + (i % 2) * (cardH + gap);
    const bandH = cardH * 0.3;
    doc.save();
    doc.roundedRect(left, top, w, cardH, 6).clip();
    doc.rect(left, top, w, bandH).fill(BLUE);
    doc.moveTo(left, top + bandH).bezierCurveTo(left + w * 0.3, top + bandH + 16, left + w * 0.7, top + bandH - 6, left + w, top + bandH + 8).lineTo(left + w, top + bandH - 6).lineTo(left, top + bandH - 6).fill(GREEN);
    doc.moveTo(left + w * 0.3, top + cardH).bezierCurveTo(left + w * 0.55, top + cardH - 20, left + w * 0.8, top + cardH - 24, left + w, top + cardH - 14).lineTo(left + w, top + cardH).fill(BLUE);
    doc.restore();
    doc.save().lineWidth(0.8).roundedRect(left, top, w, cardH, 6).stroke("#999").restore();

    // Header: logo in a ring, then school name and contact lines, centred in the space that is left.
    let tx = left + 14;
    if (hasTop) {
      const r = bandH * 0.42, cx = left + 16 + r, cy = top + bandH * 0.5 + 4;
      doc.save().circle(cx, cy, r).lineWidth(3).fillAndStroke("#fff", GREEN).restore();
      tx = topLogo(doc, cx - r + 5, cy - r + 5, (r - 5) * 2) ? cx + r + 14 : tx;
    }
    const tw = left + w - 14 - tx;
    doc.fillColor("#fff");
    const nameSize = fitSize(doc, h.school, tw, 20, "bold", 11);
    let y = top + 12;
    cell(doc, h.school, tx, y, tw, { size: nameSize, weight: "bold", align: "center" }); y += nameSize + 7;
    if (h.address) { cell(doc, h.address, tx, y, tw, { size: 10.5, weight: "bold", align: "center" }); y += 16; }
    if (h.phone) { cell(doc, h.phone, tx, y, tw, { size: 10.5, weight: "bold", align: "center" }); y += 16; }
    if (h.termLine) cell(doc, h.termLine, tx, y, tw, { size: 9.5, align: "center" });

    // Side tab with the title running upwards.
    const tabW = 34, tabTop = top + bandH + 26, tabH = cardH - bandH - 40;
    doc.save().roundedRect(left, tabTop, tabW, tabH, 8).fill(TAB).restore();
    doc.save();
    doc.rotate(-90, { origin: [left + tabW / 2, tabTop + tabH / 2] });
    doc.fillColor("#fff");
    const title = L.admitCard.toUpperCase();
    const tsize = fitSize(doc, title, tabH - 16, 18, "bold", 9);
    cell(doc, title, left + tabW / 2 - tabH / 2, tabTop + tabH / 2 - tsize / 2, tabH, { size: tsize, weight: "bold", align: "center" });
    doc.restore();

    // Fields.
    const fx = left + tabW + 22, fw = left + w - 22 - fx;
    const row = (k: number) => top + bandH + 44 + k * 52;
    field(doc, L.studentName, c.name, fx, row(0), fw);
    const half = (fw - 18) / 2;
    field(doc, L.class, c.className || h.defaults.className, fx, row(1), half);
    field(doc, L.rollNo, c.roll, fx + half + 18, row(1), half);
    field(doc, L.section, c.section, fx, row(2), half);
    field(doc, L.examDate, c.date || h.defaults.date, fx + half + 18, row(2), half);

    // Signatures.
    const sy = top + cardH - 46;
    doc.save().lineWidth(0.7).strokeColor("#333").moveTo(fx, sy).lineTo(fx + 110, sy).moveTo(left + w - 22 - 110, sy).lineTo(left + w - 22, sy).stroke().restore();
    doc.fillColor("#111");
    cell(doc, L.classTeacher, fx, sy + 3, 110, { size: 11, weight: "bold" });
    cell(doc, L.principal, left + w - 22 - 110, sy + 3, 110, { size: 10, weight: "bold", align: "right" });
  });
  if (!h.cards.length) cell(doc, "—", left, doc.page.margins.top, w, { size: 9 });
  return finish(doc);
}
