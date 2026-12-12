import { z } from 'zod';
import { chapterSchema } from '../syllabus/syllabus.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

/** What the model may return: chapters only. Dates, marks and the weekly plan stay deterministic code. */
export const aiSyllabusOutputSchema = z.object({
  chapters: z.array(chapterSchema.pick({ title: true, periods: true })).min(1).max(40),
});

/** What we send to a provider: class, subject and book names only. Never a student, guardian or staff name. */
export const aiSyllabusRequestSchema = z.object({
  gradeLevelId: objectId,
  subjectId: objectId,
  bookId: objectId.optional(),
  chapterCount: z.number().int().min(1).max(40).default(10),
  language: z.enum(['en', 'bn', 'ar']).default('en'),
  note: z.string().trim().max(300).optional(),
});

/**
 * Checks that need no trust in the AI's words: unique titles, periods fit the calendar.
 * @param {Array<{title: string, periods: number}>} chapters
 * @param {{weeks?: number, periodsPerWeek?: number, nonTeachingWeeks?: number}} [plan]
 */
export function checkSyllabusDraft(chapters, { weeks, periodsPerWeek, nonTeachingWeeks = 0 } = {}) {
  const issues = [];
  const seen = new Set();
  for (const c of chapters) {
    const k = c.title.trim().toLowerCase();
    if (seen.has(k)) issues.push(`Duplicate chapter: ${c.title}`);
    seen.add(k);
  }
  const needed = chapters.reduce((a, c) => a + c.periods, 0);
  if (weeks && periodsPerWeek) {
    const capacity = Math.max(0, weeks - nonTeachingWeeks) * periodsPerWeek;
    if (needed > capacity) issues.push(`Needs ${needed} periods, calendar has ${capacity}`);
  }
  return { ok: issues.length === 0, issues, needed };
}
