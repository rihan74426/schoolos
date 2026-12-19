import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2027-01-15');

export const campusInputSchema = z.object({
  name: z.string().trim().min(2, 'Give the campus a name').max(80),
  address: z.string().trim().max(200).optional().default(''),
});

export const MILESTONE_KINDS = ['NEW_CAMPUS', 'NEW_DEPARTMENT', 'NEW_CLASSES', 'OTHER'];
export const MILESTONE_STATUSES = ['PLANNED', 'IN_PROGRESS', 'DONE'];

export const milestoneInputSchema = z.object({
  title: z.string().trim().min(3, 'Give the step a short title').max(140),
  kind: z.enum(MILESTONE_KINDS).optional().default('OTHER'),
  campusId: id.nullable().optional().default(null),
  dueOn: day.or(z.literal('')).optional().default(''),
  note: z.string().trim().max(300).optional().default(''),
});

export const milestoneStatusSchema = z.object({
  milestoneId: id,
  status: z.enum(MILESTONE_STATUSES),
  version: z.number().int().min(0),
});

export const sectionCampusSchema = z.object({ sectionId: id, campusId: id.nullable() });

/** Overdue = not done and the due day (YYYY-MM-DD) is before today. Strings compare correctly in this format. */
export const milestoneOverdue = (m, today) => m.status !== 'DONE' && !!m.dueOn && m.dueOn < today;

/** Expansion progress: done steps over all steps, whole percent, plus what is left and what is late. */
export function expansionProgress(milestones, today) {
  const total = milestones.length;
  const done = milestones.filter((m) => m.status === 'DONE').length;
  return {
    total, done, remaining: total - done,
    percent: total ? Math.round((done / total) * 100) : null,
    overdue: milestones.filter((m) => milestoneOverdue(m, today)).length,
  };
}

/** Students per campus from per-section counts. Sections with no campus go to `unassigned` so totals add up. */
export function groupByCampus(campuses, sections, counts) {
  const get = (k) => (counts instanceof Map ? counts.get(k) : counts[k]) ?? 0;
  const rows = new Map(campuses.map((c) => [c.id, { campusId: c.id, name: c.name, sections: 0, students: 0 }]));
  const unassigned = { sections: 0, students: 0 };
  for (const s of sections) {
    const row = s.campusId ? rows.get(s.campusId) : null;
    const target = row ?? unassigned; // a section pointing at an unknown campus also lands in unassigned
    target.sections += 1;
    target.students += get(s.id);
  }
  return { campuses: [...rows.values()], unassigned };
}
