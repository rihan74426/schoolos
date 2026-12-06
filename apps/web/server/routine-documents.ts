import "server-only";
import { isObjectIdOrHexString } from "mongoose";
import { can } from "@schoolos/core";
import { AcademicYear, GradeLevel, Institution, Section, Staff, Subject, TimetableSlot } from "@schoolos/db";
import type { Actor } from "./auth";
import { resolveLogo } from "./logo";
import { timetableShape } from "./timetable";
import { labelsFor, weekOrder, type Labels } from "./pdf/labels";
import { renderClassRoutines, renderMaster, renderTeacherSheet, renderTeacherWeek, type ClassSheet, type MasterGroup, type TeacherGroup } from "./pdf/routines";

type Fail = { ok: false; error: string };
type Done = { ok: true; pdf: Buffer };
const MAX_SHEETS = 80;
const GENERAL = "general";

type Sec = { id: string; label: string; short: string; department: string; order: number };
type Ctx = {
  school: string; locale: string; L: Labels; shape: { weekdays: number[]; periods: number; times: string[] };
  sections: Sec[]; secById: Map<string, Sec>;
  slots: Array<{ sectionId: string; weekday: number; period: number; subject: string; teacherId: string; teacher: string; joint: boolean }>;
};

/** Everything the routine documents need, for the current academic year, all scoped by institution. */
async function load(institutionId: unknown): Promise<Ctx | null> {
  const years = (await AcademicYear.find({ institutionId, isCurrent: true }).lean()) as unknown as Array<{ _id: unknown }>;
  if (!years.length) return null;
  const [secs, levels, inst, shape] = await Promise.all([
    Section.find({ institutionId, academicYearId: years[0]._id, status: "ACTIVE" }).lean() as unknown as Promise<Array<{ _id: unknown; name: string; gradeLevelId: unknown }>>,
    GradeLevel.find({ institutionId }).lean() as unknown as Promise<Array<{ _id: unknown; name: string; sortOrder: number; department?: string }>>,
    Institution.findOne({ _id: institutionId }).select("name defaultLocale").lean() as unknown as Promise<{ name?: string; defaultLocale?: string } | null>,
    timetableShape(institutionId),
  ]);
  const lvl = new Map(levels.map((l) => [String(l._id), l]));
  const perLevel = new Map<string, number>();
  for (const s of secs) perLevel.set(String(s.gradeLevelId), (perLevel.get(String(s.gradeLevelId)) ?? 0) + 1);
  const sections = secs
    .map((s) => {
      const l = lvl.get(String(s.gradeLevelId));
      const name = l?.name ?? "Class";
      return { id: String(s._id), label: `${name} – ${s.name}`, short: (perLevel.get(String(s.gradeLevelId)) ?? 0) > 1 ? `${name} – ${s.name}` : name, department: l?.department?.trim() || "", order: (l?.sortOrder ?? 0) * 1e6, sortKey: `${name}|${s.name}` };
    })
    .sort((a, b) => a.order - b.order || a.sortKey.localeCompare(b.sortKey, undefined, { numeric: true }))
    .map(({ sortKey: _k, ...rest }, i) => ({ ...rest, order: i }));
  const ids = sections.map((s) => s.id);
  const rows = ids.length ? ((await TimetableSlot.find({ institutionId, sectionId: { $in: ids } }).lean()) as unknown as Array<{ sectionId: unknown; weekday: number; period: number; subjectId: unknown; teacherMembershipId?: unknown; joint?: boolean }>) : [];
  const teacherIds = [...new Set(rows.map((r) => r.teacherMembershipId).filter(Boolean).map(String))];
  const subjectIds = [...new Set(rows.map((r) => String(r.subjectId)))];
  const [subjects, staff] = await Promise.all([
    subjectIds.length ? (Subject.find({ institutionId, _id: { $in: subjectIds } }, "name").lean() as unknown as Promise<Array<{ _id: unknown; name: string }>>) : [],
    teacherIds.length ? (Staff.find({ institutionId, membershipId: { $in: teacherIds } }, "membershipId fullName").lean() as unknown as Promise<Array<{ membershipId: unknown; fullName: string }>>) : [],
  ]);
  const subj = new Map(subjects.map((s) => [String(s._id), s.name]));
  const teach = new Map(staff.map((s) => [String(s.membershipId), s.fullName]));
  const locale = inst?.defaultLocale ?? "en";
  return {
    school: inst?.name ?? "School", locale, L: labelsFor(locale), shape, sections, secById: new Map(sections.map((s) => [s.id, s])),
    slots: rows.map((r) => ({ sectionId: String(r.sectionId), weekday: r.weekday, period: r.period, subject: subj.get(String(r.subjectId)) ?? "—", teacherId: r.teacherMembershipId ? String(r.teacherMembershipId) : "", teacher: r.teacherMembershipId ? teach.get(String(r.teacherMembershipId)) ?? "" : "", joint: r.joint === true })),
  };
}

const NO_YEAR: Fail = { ok: false, error: "No current academic year" };

/** Days whose printed content is identical share one page. Title: a run of 3+ days prints as "first – last", otherwise the days are listed. */
function groupDays<T>(days: number[], L: Labels, build: (d: number) => T | null): Array<{ title: string; value: T }> {
  const groups = new Map<string, { days: number[]; value: T }>();
  for (const d of weekOrder(days)) {
    const v = build(d);
    if (!v) continue;
    const key = JSON.stringify(v);
    const g = groups.get(key) ?? { days: [], value: v };
    g.days.push(d);
    groups.set(key, g);
  }
  const order = weekOrder(days);
  return [...groups.values()].map((g) => {
    const idx = g.days.map((d) => order.indexOf(d));
    const run = idx.length >= 3 && idx[idx.length - 1] - idx[0] === idx.length - 1;
    const name = (d: number) => L.shortDays[d];
    return { title: run ? `${name(g.days[0])} – ${name(g.days[g.days.length - 1])}` : g.days.map(name).join(", "), value: g.value };
  });
}

/** Student routine, one block per class: subject only, ditto for a repeated subject, columns trimmed to the periods the class uses. */
export async function exportClassRoutinePdf(actor: Actor, section: string, effect?: string, logo?: string): Promise<Fail | Done> {
  if (!can(actor.role, "structure:read") || actor.role === "TEACHER") return { ok: false, error: "Your role cannot download class routines" };
  const ctx = await load(actor.institutionId);
  if (!ctx) return NO_YEAR;
  const wanted = section === "all" ? ctx.sections : ctx.sections.filter((s) => isObjectIdOrHexString(section) && s.id === section);
  if (!wanted.length) return { ok: false, error: "Section not found" };
  if (wanted.length > MAX_SHEETS) return { ok: false, error: `Too many sections at once (limit ${MAX_SHEETS})` };
  const sheets: ClassSheet[] = wanted.map((s) => {
    const slots = ctx.slots.filter((x) => x.sectionId === s.id).map((x) => ({ weekday: x.weekday, period: x.period, subject: x.subject }));
    return { title: s.label, weekdays: ctx.shape.weekdays, periods: slots.length ? Math.max(...slots.map((x) => x.period)) : ctx.shape.periods, slots };
  });
  return { ok: true, pdf: await renderClassRoutines({ school: ctx.school, locale: ctx.locale, effect, logo: await resolveLogo(actor.institutionId, logo), sheets }) };
}

/**
 * Teacher routines. A teacher gets their own week. Others pass a teacher membership id (that teacher's week) or "all"/nothing
 * (every teacher on one sheet, days that print the same merged). `department` limits the sheet to that department's classes.
 */
export async function exportTeacherRoutinePdf(actor: Actor, teacher?: string, o: { department?: string; effect?: string; logo?: string } = {}): Promise<Fail | Done> {
  if (!can(actor.role, "structure:read")) return { ok: false, error: "Your role cannot download routines" };
  const own = actor.role === "TEACHER";
  if (own && teacher && teacher !== String(actor.membershipId)) return { ok: false, error: "Teachers can download only their own routine" };
  const ctx = await load(actor.institutionId);
  if (!ctx) return NO_YEAR;
  const { L } = ctx;
  const deptOk = (s: Sec) => !o.department || o.department === "all" || (s.department || GENERAL).toLowerCase() === o.department.toLowerCase();
  const slots = ctx.slots.filter((x) => x.teacherId && deptOk(ctx.secById.get(x.sectionId) as Sec));
  const classesAt = (list: typeof slots) => [...new Set(list.map((x) => x.sectionId))].sort((a, b) => (ctx.secById.get(a)?.order ?? 0) - (ctx.secById.get(b)?.order ?? 0)).map((id) => ctx.secById.get(id)?.short ?? "").join(" ");

  const single = own ? String(actor.membershipId) : teacher && teacher !== "all" ? teacher : null;
  if (single) {
    if (!isObjectIdOrHexString(single)) return { ok: false, error: "Teacher not found" };
    const mine = slots.filter((x) => x.teacherId === single);
    if (!mine.length) return { ok: false, error: "No periods scheduled" };
    const cells = new Map<string, typeof mine>();
    for (const x of mine) cells.set(`${x.weekday}:${x.period}`, [...(cells.get(`${x.weekday}:${x.period}`) ?? []), x]);
    const sheet = { title: mine[0].teacher || "Teacher", weekdays: ctx.shape.weekdays, periods: ctx.shape.periods, slots: [...cells.values()].map((l) => ({ weekday: l[0].weekday, period: l[0].period, subject: l[0].subject, classes: classesAt(l) })) };
    return { ok: true, pdf: await renderTeacherWeek({ school: ctx.school, locale: ctx.locale, effect: o.effect, logo: await resolveLogo(actor.institutionId, o.logo), times: ctx.shape.times, sheets: [sheet] }) };
  }

  const names = [...new Set(slots.map((x) => x.teacherId))].map((id) => ({ id, name: slots.find((x) => x.teacherId === id)?.teacher || "—" })).sort((a, b) => a.name.localeCompare(b.name));
  if (names.length > 400) return { ok: false, error: "Too many teachers at once. Pick a department." };
  const groups = groupDays<TeacherGroup["rows"]>(ctx.shape.weekdays, L, (d) => {
    const rows = names.map((t) => {
      const cells: TeacherGroup["rows"][number]["cells"] = Array.from({ length: ctx.shape.periods }, (_, i) => {
        const here = slots.filter((x) => x.teacherId === t.id && x.weekday === d && x.period === i + 1);
        return here.length ? { subject: here[0].subject, classes: classesAt(here) } : null;
      });
      return { name: t.name, cells };
    }).filter((r) => r.cells.some(Boolean));
    return rows.length ? rows : null;
  });
  if (!groups.length) return { ok: false, error: "No periods scheduled" };
  const out: TeacherGroup[] = groups.map((g) => ({ title: g.title, periods: ctx.shape.periods, rows: g.value }));
  return { ok: true, pdf: await renderTeacherSheet({ school: ctx.school, locale: ctx.locale, effect: o.effect, logo: await resolveLogo(actor.institutionId, o.logo), times: ctx.shape.times, groups: out }) };
}

/** Department masters for leadership: per department and day (identical days merged), one row per class, subject over teacher. */
export async function exportDepartmentRoutinePdf(actor: Actor, department: string, effect?: string, logo?: string): Promise<Fail | Done> {
  if (!can(actor.role, "timetable:write")) return { ok: false, error: "Your role cannot download department routines" };
  const ctx = await load(actor.institutionId);
  if (!ctx) return NO_YEAR;
  const keyOf = (s: Sec) => (s.department || GENERAL).toLowerCase();
  const depts = [...new Map(ctx.sections.map((s) => [keyOf(s), s.department || ctx.L.general])).entries()];
  const wanted = department === "all" ? depts : depts.filter(([k]) => k === department.toLowerCase());
  if (!wanted.length) return { ok: false, error: "Department not found" };
  const groups: MasterGroup[] = [];
  for (const [key, label] of wanted) {
    const secs = ctx.sections.filter((s) => keyOf(s) === key);
    const merged = groupDays<MasterGroup["rows"]>(ctx.shape.weekdays, ctx.L, (d) => {
      const rows = secs.map((s) => ({
        label: s.label,
        cells: Array.from({ length: ctx.shape.periods }, (_, i) => {
          const x = ctx.slots.find((y) => y.sectionId === s.id && y.weekday === d && y.period === i + 1);
          return x ? { subject: x.subject, teacher: x.teacher || undefined } : null;
        }),
      })).filter((r) => r.cells.some(Boolean));
      return rows.length ? rows : null;
    });
    for (const g of merged) groups.push({ department: label, title: g.title, periods: ctx.shape.periods, rows: g.value });
  }
  if (!groups.length) return { ok: false, error: "No periods scheduled" };
  return { ok: true, pdf: await renderMaster({ school: ctx.school, locale: ctx.locale, effect, logo: await resolveLogo(actor.institutionId, logo), times: ctx.shape.times, groups }) };
}

/** Departments for the download form: [value, label]. */
export async function routineDepartments(institutionId: unknown): Promise<Array<[string, string]>> {
  const levels = (await GradeLevel.find({ institutionId, status: "ACTIVE" }, "department").lean()) as unknown as Array<{ department?: string }>;
  const names = [...new Set(levels.map((l) => l.department?.trim() || ""))];
  return names.map((n) => [(n || GENERAL).toLowerCase(), n || "General"] as [string, string]).sort((a, b) => a[1].localeCompare(b[1]));
}
