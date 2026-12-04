import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}, 'Not a real calendar date');

export const chapterSchema = z.object({
  title: z.string().trim().min(1).max(120),
  periods: z.number().int().min(1).max(60), // class periods this chapter needs
  marks: z.number().int().min(0).max(1000).optional(), // custom share of the subject's marks
});

export const bookInputSchema = z.object({
  gradeLevelId: objectId,
  subjectId: objectId,
  title: z.string().trim().min(1).max(160),
  author: z.string().trim().max(120).optional(),
});

export const syllabusInputSchema = z.object({
  gradeLevelId: objectId,
  subjectId: objectId,
  bookId: objectId.optional(),
  startsOn: isoDate,
  endsOn: isoDate,
  periodsPerWeek: z.number().int().min(1).max(60),
  nonTeachingWeeks: z.number().int().min(0).max(52).default(0), // holidays, exams: subtracted from the weeks
  totalMarks: z.number().int().min(1).max(1000).optional(), // spread by periods unless chapters carry marks
  chapters: z.array(chapterSchema).min(1).max(80),
}).refine((s) => s.endsOn > s.startsOn, { path: ['endsOn'], message: 'endsOn must be after startsOn' })
  .refine((s) => !s.chapters.some((c) => c.marks !== undefined) || s.chapters.every((c) => c.marks !== undefined), { path: ['chapters'], message: 'Give marks for every chapter, or for none' })
  .refine((s) => !s.chapters.some((c) => c.marks !== undefined) || (s.totalMarks !== undefined && s.chapters.reduce((a, c) => a + (c.marks ?? 0), 0) === s.totalMarks), { path: ['totalMarks'], message: 'Chapter marks must add up to the total marks' });

/** "Title | periods" or "Title | periods | marks" per line. Returns { error } with the 1-based line number on bad input. */
export function parseChapterLines(text) {
  const chapters = [];
  const int = (v) => (/^\d+$/.test(v) ? Number(v) : NaN);
  for (const [i, raw] of String(text ?? '').split('\n').entries()) {
    const line = raw.trim();
    if (!line) continue;
    const parts = line.split('|').map((p) => p.trim());
    const n = parts.length;
    let chapter = null;
    // Prefer the 3-column form when the last two cells are both whole numbers; otherwise 2 columns.
    if (n >= 3 && Number.isInteger(int(parts[n - 1])) && Number.isInteger(int(parts[n - 2]))) {
      chapter = { title: parts.slice(0, n - 2).join(' | '), periods: int(parts[n - 2]), marks: int(parts[n - 1]) };
    } else if (n >= 2 && Number.isInteger(int(parts[n - 1]))) {
      chapter = { title: parts.slice(0, n - 1).join(' | '), periods: int(parts[n - 1]) };
    }
    if (!chapter || !chapter.title) return { error: `Line ${i + 1}: use "Chapter title | periods" or "Chapter title | periods | marks"` };
    chapters.push(chapter);
  }
  return { chapters };
}

/** Last day of a session of `months` months starting `startsOn` (3, 6 or 12 typically). */
export function sessionEndDate(startsOn, months) {
  const [y, m, d] = startsOn.split('-').map(Number);
  const first = new Date(Date.UTC(y, m - 1 + months, 1)); // first day of the month after the session's last month
  const lastDay = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(first.getUTCFullYear(), first.getUTCMonth(), Math.min(d, lastDay)));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}

/** Whole 7-day weeks between two YYYY-MM-DD dates, inclusive of both ends. Holidays are not subtracted. */
export function weeksBetween(startsOn, endsOn) {
  const days = Math.round((Date.parse(`${endsOn}T00:00:00Z`) - Date.parse(`${startsOn}T00:00:00Z`)) / 86400000) + 1;
  return days > 0 ? Math.floor(days / 7) : 0;
}

/** Integer split of `total` by weights (largest remainder, ties to the earlier item). Always sums to total. */
export function distributeMarks(weights, total) {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length || sum <= 0) return weights.map(() => 0);
  const exact = weights.map((w) => (w * total) / sum);
  const out = exact.map(Math.floor);
  let left = total - out.reduce((a, b) => a + b, 0);
  const order = exact.map((x, i) => [x - Math.floor(x), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]);
  for (let k = 0; left > 0; k = (k + 1) % order.length, left -= 1) out[order[k][1]] += 1;
  return out;
}

/**
 * Lay chapters end to end across the available weeks. Pure: no model, no DB.
 * Returns each chapter's first and last week, spare (revision) periods, and a shortfall when the plan does not fit.
 */
export function planSyllabus({ chapters, weeks: calendarWeeks, periodsPerWeek, totalMarks, nonTeachingWeeks = 0 }) {
  const weeks = Math.max(calendarWeeks - nonTeachingWeeks, 0);
  const capacity = weeks * periodsPerWeek;
  const needed = chapters.reduce((a, c) => a + c.periods, 0);
  // Custom marks win when every chapter has them; otherwise split by periods.
  const custom = chapters.length > 0 && chapters.every((c) => c.marks !== undefined && c.marks !== null);
  const marks = custom ? chapters.map((c) => c.marks) : totalMarks ? distributeMarks(chapters.map((c) => c.periods), totalMarks) : null;
  let used = 0;
  const rows = chapters.map((c, i) => {
    const startWeek = Math.floor(used / periodsPerWeek) + 1;
    used += c.periods;
    const endWeek = Math.ceil(used / periodsPerWeek);
    return { title: c.title, periods: c.periods, startWeek, endWeek, fits: endWeek <= weeks, ...(marks ? { marks: marks[i] } : {}) };
  });
  return {
    weeks, calendarWeeks, nonTeachingWeeks, capacity, needed,
    sparePeriods: Math.max(capacity - needed, 0),
    shortfallPeriods: Math.max(needed - capacity, 0),
    fits: needed <= capacity && weeks > 0,
    chapters: rows,
  };
}
