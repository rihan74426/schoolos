import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import { can } from "@schoolos/core";
import { AcademicYear, Institution, Section, Staff, TimetableSlot } from "@schoolos/db";
import type { Actor } from "./auth";
import { getSectionTimetable, getTeacherTimetable } from "./timetable";
import { listCurrentSections } from "./students";
import { renderWeekGrid, type GridSheet } from "./pdf/week-grid";

type Fail = { ok: false; error: string };
const MAX_SHEETS = 80;

async function school(institutionId: unknown) {
  const i = (await Institution.findOne({ _id: institutionId }).select("name defaultLocale").lean()) as unknown as { name?: string; defaultLocale?: string } | null;
  return { school: i?.name ?? "School", locale: i?.defaultLocale ?? "en" };
}

/** Class routines for one section, or every current section (one page each). Teachers get their own routine instead. Holds no student data: not audited. */
export async function exportClassRoutinePdf(actor: Actor, section: string): Promise<Fail | { ok: true; pdf: Buffer }> {
  if (!can(actor.role, "structure:read") || actor.role === "TEACHER") return { ok: false, error: "Your role cannot download class routines" };
  const sections = await listCurrentSections(actor); // current year, ACTIVE, scoped by institution
  const wanted = section === "all" ? sections : sections.filter((s) => s.id === section && isObjectIdOrHexString(section));
  if (!wanted.length) return { ok: false, error: "Section not found" };
  if (wanted.length > MAX_SHEETS) return { ok: false, error: `Too many sections at once (limit ${MAX_SHEETS})` };
  const sheets: GridSheet[] = [];
  for (const s of wanted) {
    const tt = await getSectionTimetable(actor.institutionId, s.id);
    if (!tt) continue;
    sheets.push({ title: s.label, weekdays: tt.shape.weekdays, periods: tt.shape.periods, slots: tt.slots.map((x) => ({ weekday: x.weekday, period: x.period, subject: x.subject, line2: x.teacher })) });
  }
  if (!sheets.length) return { ok: false, error: "Section not found" };
  const head = await school(actor.institutionId);
  return { ok: true, pdf: await renderWeekGrid({ ...head, kind: "class", sheets }) };
}

/**
 * Teacher routines. A teacher always gets their own. Other roles with structure:read pass a teacher membership id or "all".
 * Only current-year sections are included; teachers without periods are skipped from "all".
 */
export async function exportTeacherRoutinePdf(actor: Actor, teacher?: string): Promise<Fail | { ok: true; pdf: Buffer }> {
  if (!can(actor.role, "structure:read")) return { ok: false, error: "Your role cannot download routines" };
  const own = actor.role === "TEACHER";
  if (own && teacher && teacher !== String(actor.membershipId)) return { ok: false, error: "Teachers can download only their own routine" };
  const { institutionId } = actor;
  const years = (await AcademicYear.find({ institutionId, isCurrent: true }).lean()) as unknown as Array<{ _id: unknown }>;
  if (!years.length) return { ok: false, error: "No current academic year" };
  const current = ((await Section.find({ institutionId, academicYearId: years[0]._id, status: "ACTIVE" }, "_id").lean()) as unknown as Array<{ _id: unknown }>).map((s) => String(s._id));

  let ids: string[];
  if (own) ids = [String(actor.membershipId)];
  else if (!teacher || teacher === "all") {
    const rows = (await TimetableSlot.find({ institutionId, sectionId: { $in: current }, teacherMembershipId: { $exists: true } }, "teacherMembershipId").lean()) as unknown as Array<{ teacherMembershipId?: unknown }>;
    ids = [...new Set(rows.map((r) => String(r.teacherMembershipId)))];
  } else if (isObjectIdOrHexString(teacher)) ids = [teacher];
  else return { ok: false, error: "Teacher not found" };
  if (ids.length > MAX_SHEETS) return { ok: false, error: `Too many teachers at once (limit ${MAX_SHEETS})` };

  const staff = ids.length ? ((await Staff.find({ institutionId, membershipId: { $in: ids } }, "membershipId fullName").lean()) as unknown as Array<{ membershipId: unknown; fullName: string }>) : [];
  const nameOf = new Map(staff.map((s) => [String(s.membershipId), s.fullName]));
  if (!own && teacher && teacher !== "all" && !nameOf.has(teacher)) return { ok: false, error: "Teacher not found" };

  const sheets: GridSheet[] = [];
  for (const id of ids) {
    const tt = await getTeacherTimetable(institutionId, id, current);
    if (!tt.slots.length) continue;
    sheets.push({ title: nameOf.get(id) ?? "Teacher", weekdays: tt.shape.weekdays, periods: tt.shape.periods, slots: tt.slots.map((x) => ({ weekday: x.weekday, period: x.period, subject: x.subject, line2: (x as { section?: string }).section })) });
  }
  if (!sheets.length) return { ok: false, error: "No periods scheduled" };
  sheets.sort((a, b) => a.title.localeCompare(b.title));
  const head = await school(institutionId);
  return { ok: true, pdf: await renderWeekGrid({ ...head, kind: "teacher", sheets }) };
}
