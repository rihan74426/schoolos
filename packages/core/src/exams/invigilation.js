import { z } from 'zod';
import { minutesOf, overlaps } from './exam-schedule.js';

const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

export const dutyInputSchema = z.object({
  examId: id,
  roomId: id,
  membershipId: id,
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-31'),
  startTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 10:00'),
  endTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 10:00'),
}).refine((v) => minutesOf(v.endTime) > minutesOf(v.startTime), { message: 'The end time must be after the start time', path: ['endTime'] });

/** The distinct timed slots of an exam's papers, sorted. Untimed papers have no duty slot. */
export function dutySlots(papers) {
  const seen = new Map();
  for (const p of papers) {
    if (p.date && p.startTime && p.endTime) seen.set(`${p.date}|${p.startTime}|${p.endTime}`, { date: p.date, startTime: p.startTime, endTime: p.endTime });
  }
  return [...seen.values()].sort((a, b) => `${a.date}${a.startTime}`.localeCompare(`${b.date}${b.startTime}`));
}

/** The first existing duty of the SAME person that overlaps the new one on the same date, or null. */
export function dutyClash(existing, next) {
  return existing.find((d) => d.membershipId === next.membershipId && d.date === next.date && overlaps(d, next)) ?? null;
}
