import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const amount = z.number().finite().min(0).max(10_000_000);

// A department is the name set on a class (Hifz, Kitab, General ...). Its academic goal is a number to reach in a year.
export const departmentGoalSchema = z.object({
  academicYearId: id,
  department: z.string().trim().min(1, 'Choose a department').max(60),
  title: z.string().trim().min(3, 'Give the goal a short title').max(140),
  target: amount.refine((v) => v > 0, 'The target must be more than zero'),
  unit: z.string().trim().max(20).optional().default(''),
});

export const progressUpdateSchema = z.object({
  goalId: id,
  value: amount,
  note: z.string().trim().max(200).optional().default(''),
  version: z.number().int().min(0),
});

/** Percent of the target reached, 0 to 100, whole number. More than the target still shows 100. */
export const goalPercent = ({ current, target }) => (target > 0 ? Math.min(100, Math.max(0, Math.round((current / target) * 100))) : 0);
export const goalRemaining = ({ current, target }) => Math.max(target - current, 0);

/** A department's overall progress: the plain average of its goals' percents, or null when it has no goal yet. */
export function departmentProgress(goals) {
  if (!goals.length) return null;
  return Math.round(goals.reduce((sum, g) => sum + goalPercent(g), 0) / goals.length);
}

/**
 * Group classes into departments with student totals.
 * levels: [{id, name, department?, sortOrder}], counts: Map or object of gradeLevelId -> students.
 * Classes without a department are returned separately so nothing disappears from the totals.
 */
export function groupByDepartment(levels, counts) {
  const get = (k) => (counts instanceof Map ? counts.get(k) : counts[k]) ?? 0;
  const by = new Map();
  const unassigned = [];
  for (const l of [...levels].sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name))) {
    const row = { gradeLevelId: l.id, name: l.name, students: get(l.id) };
    if (!l.department) { unassigned.push(row); continue; }
    if (!by.has(l.department)) by.set(l.department, []);
    by.get(l.department).push(row);
  }
  const departments = [...by.entries()].map(([name, classes]) => ({ name, classes, total: classes.reduce((s, c) => s + c.students, 0) })).sort((a, b) => a.name.localeCompare(b.name));
  return { departments, unassigned };
}
