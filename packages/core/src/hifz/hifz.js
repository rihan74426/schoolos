import { z } from 'zod';
import { holidayDaysUntil } from '../calendar/holidays.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'Not a real calendar date');

export const HIFZ_PARAS = 30; // the Quran has 30 paras (juz); pages per para is the school's setting
export const HIFZ_KINDS = ['SABAQ', 'SABQI', 'MANZIL'];
export const HIFZ_RATINGS = ['EXCELLENT', 'GOOD', 'FAIR', 'WEAK'];

// School settings. All three are data, set by the institution's qualified staff.
export const hifzPolicySchema = z.object({
  pagesPerPara: z.number().int().min(1).max(40).default(20), // pages are counted within a para
  sabqiDays: z.number().int().min(1).max(30).default(7), // Sabqi = pages learned in the last N days
  manzilCycleDays: z.number().int().min(1).max(60).default(7), // Manzil = all older pages, once per cycle
});
export const HIFZ_POLICY_DEFAULTS = { pagesPerPara: 20, sabqiDays: 7, manzilCycleDays: 7 };

export const hifzEntryInputSchema = z.object({
  studentId: objectId,
  date: isoDate,
  kind: z.enum(HIFZ_KINDS),
  para: z.number().int().min(1).max(HIFZ_PARAS),
  fromPage: z.number().int().min(1).max(40),
  toPage: z.number().int().min(1).max(40),
  mistakes: z.number().int().min(0).max(200).optional(),
  rating: z.enum(HIFZ_RATINGS).optional(),
  note: z.string().trim().max(300).optional(),
}).refine((e) => e.toPage >= e.fromPage, { path: ['toPage'], message: 'To page must not be before From page' });

export const pageKey = (para, page) => para * 1000 + page;
const unkey = (k) => ({ para: Math.floor(k / 1000), page: k % 1000 });

export function addDays(date, n) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** Sorted unique page keys -> contiguous ranges inside one para: [{ para, from, to }]. */
export function compressPages(keys) {
  const sorted = [...new Set(keys)].sort((a, b) => a - b);
  const out = [];
  for (const k of sorted) {
    const { para, page } = unkey(k);
    const last = out[out.length - 1];
    if (last && last.para === para && last.to === page - 1) last.to = page;
    else out.push({ para, from: page, to: page });
  }
  return out;
}

/** Earliest date each page was learned, from SABAQ entries [{ para, fromPage, toPage, date }]. */
function firstLearned(sabaq) {
  const first = new Map();
  for (const e of sabaq) {
    for (let p = e.fromPage; p <= e.toPage; p++) {
      const k = pageKey(e.para, p);
      const seen = first.get(k);
      if (seen === undefined || e.date < seen) first.set(k, e.date);
    }
  }
  return first;
}

/** What has been memorized so far. A para is complete when every one of its pages was learned. */
export function hifzProgress(sabaq, pagesPerPara) {
  const first = firstLearned(sabaq);
  const perPara = new Map();
  for (const k of first.keys()) { const { para } = unkey(k); perPara.set(para, (perPara.get(para) ?? 0) + 1); }
  const completedParas = [...perPara].filter(([, n]) => n >= pagesPerPara).map(([p]) => p).sort((a, b) => a - b);
  const keys = [...first.keys()];
  return {
    pagesMemorized: first.size,
    completedParas,
    parasStarted: perPara.size,
    last: keys.length ? unkey(Math.max(...keys)) : null,
    perPara: Object.fromEntries([...perPara].sort((a, b) => a[0] - b[0])),
  };
}

/** Sabqi due today: pages first learned within the last `sabqiDays` days, not counting today's new lesson. */
export function sabqiPlan(sabaq, today, sabqiDays) {
  const from = addDays(today, -sabqiDays);
  const keys = [...firstLearned(sabaq)].filter(([, d]) => d >= from && d < today).map(([k]) => k);
  return { ranges: compressPages(keys), pages: keys.length };
}

/** 0-based position of a day in a cycle that only counts school days. `day` = whole days since 1970-01-01 (a Thursday). */
export function schoolDayIndex(day, cycle, weekendDays = [], holidayDays = 0) {
  const open = [0, 1, 2, 3, 4, 5, 6].filter((d) => !weekendDays.includes(d));
  if (open.length === 0) return ((day % cycle) + cycle) % cycle; // a misconfigured policy must not stop the rotation
  const weeks = Math.floor((day + 1) / 7);
  let count = weeks * open.length;
  for (let k = weeks * 7; k <= day; k++) if (open.includes((k + 4) % 7)) count++;
  return (((count - 1 - holidayDays) % cycle) + cycle) % cycle;
}

/**
 * Manzil due today: every page learned before the Sabqi window, spread evenly over `manzilCycleDays`.
 * Stateless rotation: today's slice comes from the school-day count, so a missed day does not shift the others.
 * Days the school is closed (`weekendDays`, 0 = Sunday ... 6 = Saturday) are not counted, otherwise the slices that
 * land on a closed weekday would never be revised. Dated `holidays` ({from,to}) are not counted either. On a closed day
 * the last school day's slice is shown again.
 */
export function manzilPlan(sabaq, today, { sabqiDays, manzilCycleDays }, weekendDays = [], holidays = []) {
  const cutoff = addDays(today, -sabqiDays);
  const older = [...firstLearned(sabaq)].filter(([, d]) => d < cutoff).map(([k]) => k).sort((a, b) => a - b);
  const perDay = older.length ? Math.ceil(older.length / manzilCycleDays) : 0;
  const day = Math.floor(Date.parse(`${today}T00:00:00Z`) / 86400000);
  const dayIndex = schoolDayIndex(day, manzilCycleDays, weekendDays, holidayDaysUntil(day, weekendDays, holidays));
  const slice = older.slice(dayIndex * perDay, (dayIndex + 1) * perDay);
  return { olderPages: older.length, perDay, cycleDays: manzilCycleDays, dayIndex: dayIndex + 1, ranges: compressPages(slice), pages: slice.length };
}
