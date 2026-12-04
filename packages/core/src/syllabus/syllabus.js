import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => {
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
}, 'Not a real calendar date');

export const chapterSchema = z.object({
  title: z.string().trim().min(1).max(120),
  periods: z.number().int().min(1).max(60), // class periods this chapter needs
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
  totalMarks: z.number().int().min(1).max(1000).optional(), // spread across chapters by periods
  chapters: z.array(chapterSchema).min(1).max(80),
}).refine((s) => s.endsOn > s.startsOn, { path: ['endsOn'], message: 'endsOn must be after startsOn' });

/** "Title | periods" per line -> chapters. Returns { error } with the 1-based line number on bad input. */
export function parseChapterLines(text) {
  const chapters = [];
  for (const [i, raw] of String(text ?? '').split('\n').entries()) {
    const line = raw.trim();
    if (!line) continue;
    const cut = line.lastIndexOf('|');
    const periods = cut < 0 ? NaN : Number(line.slice(cut + 1).trim());
    const title = cut < 0 ? '' : line.slice(0, cut).trim();
    if (!title || !Number.isInteger(periods)) return { error: `Line ${i + 1}: use "Chapter title | periods"` };
    chapters.push({ title, periods });
  }
  return { chapters };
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
export function planSyllabus({ chapters, weeks, periodsPerWeek, totalMarks }) {
  const capacity = weeks * periodsPerWeek;
  const needed = chapters.reduce((a, c) => a + c.periods, 0);
  const marks = totalMarks ? distributeMarks(chapters.map((c) => c.periods), totalMarks) : null;
  let used = 0;
  const rows = chapters.map((c, i) => {
    const startWeek = Math.floor(used / periodsPerWeek) + 1;
    used += c.periods;
    const endWeek = Math.ceil(used / periodsPerWeek);
    return { title: c.title, periods: c.periods, startWeek, endWeek, fits: endWeek <= weeks, ...(marks ? { marks: marks[i] } : {}) };
  });
  return {
    weeks, capacity, needed,
    sparePeriods: Math.max(capacity - needed, 0),
    shortfallPeriods: Math.max(needed - capacity, 0),
    fits: needed <= capacity && weeks > 0,
    chapters: rows,
  };
}
