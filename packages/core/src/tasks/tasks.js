import { z } from 'zod';

// Task lifecycle. An offer (invitation) never sets the accepted assignee: only an explicit accept does.
export const TASK_STATUSES = ['UNASSIGNED', 'AWAITING', 'ACCEPTED', 'IN_PROGRESS', 'COMPLETED', 'CANCELLED'];
export const TASK_PRIORITIES = ['LOW', 'NORMAL', 'HIGH'];
export const TASK_EVENT_TYPES = ['CREATED', 'INVITED', 'ACCEPTED', 'DECLINED', 'WITHDRAWN', 'EXPIRED', 'RELEASED', 'STARTED', 'COMPLETED', 'CANCELLED', 'EDITED'];
export const TASK_OFFER_DAYS = 7;
export const TASK_FILTERS = ['today', 'upcoming', 'overdue', 'unassigned', 'awaiting', 'inprogress', 'completed', 'all'];

const text = (max) => z.string().trim().max(max);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date like 2026-12-31').refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'Not a real date');

export const taskInputSchema = z.object({
  title: text(120).min(3, 'Give the task a short title'),
  description: text(2000).optional().default(''),
  category: text(40).optional().default(''),
  priority: z.enum(TASK_PRIORITIES).default('NORMAL'),
  dueDay: day.optional(),
  dueTime: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use a time like 14:30').optional(),
}).refine((v) => !v.dueTime || v.dueDay, { message: 'Add a due date to set a time', path: ['dueDay'] });

export const taskReasonSchema = text(200).optional().default('');

/** Overdue is derived, never stored: a past due day on work that is not finished. */
export function isOverdue(task, today) {
  return Boolean(task.dueDay) && task.dueDay < today && !['COMPLETED', 'CANCELLED'].includes(task.status);
}

export const AVAILABILITY_STATES = ['AVAILABLE', 'LIMITED', 'AWAY'];

export const availabilityInputSchema = z.object({
  state: z.enum(AVAILABILITY_STATES),
  until: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a date').or(z.literal('')).optional().default(''),
  note: z.string().trim().max(120).optional().default(''),
}).refine((v) => v.state !== 'AWAY' || v.until !== '', { message: 'Say until when you are away', path: ['until'] });

/**
 * What to show for a person. A saved row whose `until` day has passed counts as available again, so a forgotten
 * "away" cannot block someone for ever. No row means the person has not said: NOT_SET, never "available".
 */
export function effectiveAvailability(row, today) {
  if (!row) return { state: 'NOT_SET', until: null, note: '' };
  if (row.until && row.until < today) return { state: 'AVAILABLE', until: null, note: '' };
  return { state: row.state, until: row.until || null, note: row.note || '' };
}
