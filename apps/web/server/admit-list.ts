import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import { can, mapAdmitRows, parseListCsv } from "@schoolos/core";
import { readSheet } from "read-excel-file/node";
import { Assessment, AuditEvent, Exam, GradeLevel, Institution } from "@schoolos/db";
import type { Actor } from "./auth";
import { resolveLogo } from "./logo";
import { renderListAdmitCards } from "./pdf/admit-card-list";

type Fail = { ok: false; error: string };
export const MAX_LIST_BYTES = 1_000_000;
const text = (v: unknown, max: number) => String(v ?? "").replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, max);
const day = (d: Date) => d.toISOString().slice(0, 10);

/** Cells to rows of plain text. Excel dates become YYYY-MM-DD. */
async function readMatrix(name: string, bytes: Buffer): Promise<Fail | { ok: true; matrix: unknown[][] }> {
  const lower = name.toLowerCase();
  try {
    if (lower.endsWith(".csv") || lower.endsWith(".txt")) return { ok: true, matrix: parseListCsv(bytes.toString("utf8")) };
    if (lower.endsWith(".xlsx")) {
      const rows = (await readSheet(bytes)) as unknown[][];
      return { ok: true, matrix: rows.map((r) => r.map((c) => (c instanceof Date ? day(c) : c))) };
    }
  } catch {
    return { ok: false, error: "That file could not be read. Save it again as .xlsx or .csv." };
  }
  return { ok: false, error: "Use an .xlsx or .csv file (old .xls files: save as .xlsx first)." };
}

export type ListInput = { name: string; bytes: Buffer; address?: string; phone?: string; termLine?: string; logo?: string | null };

/**
 * Admit cards from a list the user uploads. The list is read, printed and dropped: names are never saved and never audited, only the count.
 * Leadership and coordinators only (they may print for any section).
 */
export async function admitCardsFromList(actor: Actor, examId: string, input: ListInput, previewOnly: boolean): Promise<Fail | { ok: true; rows: Array<{ name: string; className: string; roll: string; section: string; date: string }>; warnings: string[]; pdf?: Buffer }> {
  if (!can(actor.role, "exams:any-section")) return { ok: false, error: "Your role cannot print admit cards from a list." };
  if (!isObjectIdOrHexString(examId)) return { ok: false, error: "Exam not found" };
  if (!input.bytes.length) return { ok: false, error: "The file is empty." };
  if (input.bytes.length > MAX_LIST_BYTES) return { ok: false, error: "The file is too large (limit 1 MB)." };
  const { institutionId } = actor;
  const exam = (await Exam.findOne({ _id: examId, institutionId }).lean()) as unknown as { name: string; term?: string; gradeLevelId: unknown } | null;
  if (!exam) return { ok: false, error: "Exam not found" };
  const read = await readMatrix(input.name, input.bytes);
  if (!read.ok) return read;
  const mapped = mapAdmitRows(read.matrix);
  if (!mapped.ok) return { ok: false, error: mapped.error as string };
  const rows = mapped.rows as Array<{ name: string; className: string; roll: string; section: string; date: string }>;
  if (previewOnly) return { ok: true, rows, warnings: mapped.warnings as string[] };

  const [level, school, papers] = await Promise.all([
    GradeLevel.findOne({ _id: exam.gradeLevelId, institutionId }).lean() as unknown as Promise<{ name: string } | null>,
    Institution.findOne({ _id: institutionId }).select("name defaultLocale").lean() as unknown as Promise<{ name?: string; defaultLocale?: string } | null>,
    Assessment.find({ institutionId, examId }, "date").lean() as unknown as Promise<Array<{ date?: string }>>,
  ]);
  const dates = papers.map((p) => p.date).filter((d): d is string => Boolean(d)).sort();
  const span = dates.length ? (dates[0] === dates[dates.length - 1] ? dates[0] : `${dates[0]} – ${dates[dates.length - 1]}`) : "";
  const pdf = await renderListAdmitCards({
    school: school?.name ?? "School", locale: school?.defaultLocale ?? "en",
    address: text(input.address, 120) || undefined, phone: text(input.phone, 60) || undefined,
    termLine: text(input.termLine, 100) || `${exam.name}${exam.term ? ` (${exam.term})` : ""}`,
    logo: await resolveLogo(institutionId, input.logo),
    cards: rows.map((r) => ({ ...r, name: text(r.name, 100), className: text(r.className, 30), roll: text(r.roll, 20), section: text(r.section, 20), date: text(r.date, 30) })),
    defaults: { className: level?.name ?? "", date: span },
  });
  await AuditEvent.create({ institutionId, actorMembershipId: actor.membershipId, action: "ADMIT_CARDS_FROM_LIST", entityType: "Exam", entityId: examId, metadata: { students: rows.length } });
  return { ok: true, rows, warnings: mapped.warnings as string[], pdf };
}
