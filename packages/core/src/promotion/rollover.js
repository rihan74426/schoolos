import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

export const rolloverInputSchema = z.object({
  fromYearId: id,
  toYearId: id,
  copyTeachers: z.boolean().optional().default(true),
  copyTimetable: z.boolean().optional().default(false),
}).refine((v) => v.fromYearId !== v.toYearId, { message: 'Choose two different years', path: ['toYearId'] });

/**
 * Decide what a rollover would do. Sections match by class and name (case-insensitive).
 * source/target: [{id, gradeLevelId, name}]. Returns the sections to create and the ones already in the new year.
 */
export function planRollover(source, target) {
  const key = (s) => `${s.gradeLevelId}|${String(s.name).trim().toLowerCase()}`;
  const have = new Map(target.map((s) => [key(s), s.id]));
  const toCreate = [];
  const existing = [];
  for (const s of source) {
    const t = have.get(key(s));
    if (t) existing.push({ sourceId: s.id, targetId: t }); else toCreate.push(s);
  }
  return { toCreate, existing };
}
