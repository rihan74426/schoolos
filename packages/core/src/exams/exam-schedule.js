import { z } from 'zod';

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 10:00');
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-31').refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'Not a real date');

export const minutesOf = (t) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/** A paper's slot: a date with a start and an end on the same day, end after start. */
export const paperScheduleSchema = z.object({
  assessmentId: z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid paper'),
  date: day,
  startTime: time,
  endTime: time,
}).refine((v) => minutesOf(v.endTime) > minutesOf(v.startTime), { message: 'The end time must be after the start time', path: ['endTime'] });

/** Two time ranges on one day overlap when each starts before the other ends. Touching ends (10:00-11:00 then 11:00-12:00) do not overlap. */
export const overlaps = (a, b) => minutesOf(a.startTime) < minutesOf(b.endTime) && minutesOf(b.startTime) < minutesOf(a.endTime);

/** Papers of ONE section (a student sits all of them) that overlap on the same date. Papers without a full slot are ignored. */
export function scheduleConflicts(papers) {
  const out = [];
  const timed = papers.filter((p) => p.date && p.startTime && p.endTime);
  for (let i = 0; i < timed.length; i += 1) {
    for (let j = i + 1; j < timed.length; j += 1) {
      if (timed[i].date === timed[j].date && overlaps(timed[i], timed[j])) out.push([timed[i].id, timed[j].id]);
    }
  }
  return out;
}
