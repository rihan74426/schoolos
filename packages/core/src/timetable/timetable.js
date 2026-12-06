import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** School days of the week (0=Sun..6=Sat) from the school's weekend setting. */
export function schoolWeekdays(weekendDays = []) {
  return [0, 1, 2, 3, 4, 5, 6].filter((d) => !weekendDays.includes(d));
}

export const timetableSlotInputSchema = z.object({
  sectionId: objectId,
  weekday: z.number().int().min(0).max(6),
  period: z.number().int().min(1).max(12),
  subjectId: objectId,
  teacherMembershipId: objectId.optional(), // must hold an active assignment for this section and subject
  joint: z.boolean().optional(), // same teacher and subject taught to several sections at once (needs a teacher)
});

export const timetableSlotKeySchema = timetableSlotInputSchema.pick({ sectionId: true, weekday: true, period: true });

/** Rows [{weekday, period, ...}] -> Map "weekday:period" -> row, for rendering a grid. */
export function slotGrid(rows) {
  return new Map(rows.map((r) => [`${r.weekday}:${r.period}`, r]));
}
