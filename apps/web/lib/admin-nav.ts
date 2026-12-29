/** One list of destinations, grouped into work areas. Desktop and phone render the same groups. */
export type AreaId = "home" | "people" | "academic" | "finance" | "communication" | "institution";
/** One permission, or a list where any one is enough. null = everyone who can open the workspace. */
export type Need = string | string[] | null;
export type NavEntry = { href: string; label: string; permission: Need };

/** Who sees "Institution setup": only roles that can change something there (structure, team, assignments, rules), not read-only staff. */
export const SETUP_NEED: Need = ["structure:write", "staff:invite", "teaching:assign", "policy:write", "settings:write"];

export const mayUse = (need: Need, allowed: (permission: string) => boolean) => need === null || (Array.isArray(need) ? need.some(allowed) : allowed(need));

export const AREAS: Array<{ id: AreaId; labelKey: string; items: Array<{ href: string; labelKey: string; permission: Need }> }> = [
  { id: "home", labelKey: "areaHome", items: [
    { href: "/admin/dashboard", labelKey: "overview", permission: null },
    { href: "/admin/tasks", labelKey: "tasks", permission: "tasks:work" },
    { href: "/admin/goals", labelKey: "goals", permission: "goals:own" },
    { href: "/admin/plans", labelKey: "plans", permission: "plans:work" },
  ] },
  { id: "people", labelKey: "areaPeople", items: [
    { href: "/admin/students", labelKey: "students", permission: "student:read" },
    { href: "/admin/admissions", labelKey: "admissions", permission: "admissions:write" },
  ] },
  { id: "academic", labelKey: "areaAcademic", items: [
    { href: "/admin/academics/attendance", labelKey: "attendance", permission: "attendance:submit" },
    { href: "/admin/departments", labelKey: "departments", permission: "departments:read" },
    { href: "/admin/campuses", labelKey: "campuses", permission: "campuses:read" },
    { href: "/admin/calendar", labelKey: "calendar", permission: "calendar:read" },
    { href: "/admin/academics/schedule", labelKey: "timetable", permission: "structure:read" },
    { href: "/admin/academics/syllabus", labelKey: "syllabus", permission: "structure:read" },
    { href: "/admin/exams", labelKey: "exams", permission: "exams:read" },
    { href: "/admin/papers", labelKey: "papers", permission: "papers:read" },
    { href: "/admin/hifz", labelKey: "hifz", permission: "hifz:read" },
  ] },
  { id: "finance", labelKey: "areaFinance", items: [{ href: "/admin/finance/fees", labelKey: "fees", permission: "fees:read" }] },
  { id: "communication", labelKey: "areaCommunication", items: [{ href: "/admin/communications", labelKey: "notices", permission: "notices:send" }] },
  { id: "institution", labelKey: "areaInstitution", items: [{ href: "/admin/settings", labelKey: "institutionSetup", permission: SETUP_NEED },
    { href: "/admin/rooms", labelKey: "rooms", permission: "rooms:read" },
    { href: "/admin/promotion", labelKey: "promotion", permission: "promotion:manage" }] },
];

export type NavGroup = { id: AreaId; label: string; items: Array<{ href: string; label: string }> };

/** Only the areas and items the role may use. An area with nothing allowed disappears, so a small role never sees a broken menu. */
export function buildNav(allowed: (permission: string) => boolean, text: (key: string) => string): NavGroup[] {
  return AREAS
    .map((a) => ({ id: a.id, label: text(a.labelKey), items: a.items.filter((i) => mayUse(i.permission, allowed)).map((i) => ({ href: i.href, label: text(i.labelKey) })) }))
    .filter((g) => g.items.length > 0);
}
