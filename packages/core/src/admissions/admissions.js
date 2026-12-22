import { z } from 'zod';
import { guardianInputSchema } from '../students/student-schemas.js';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((v) => new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v, 'Not a real calendar date');

export const APPLICATION_STATUSES = ['APPLIED', 'SHORTLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN', 'ENROLLED'];

// Where each status may go next. ENROLLED is only reached by converting (never by a plain status change).
const NEXT = {
  APPLIED: ['SHORTLISTED', 'ACCEPTED', 'REJECTED', 'WITHDRAWN'],
  SHORTLISTED: ['ACCEPTED', 'REJECTED', 'WITHDRAWN'],
  ACCEPTED: ['REJECTED', 'WITHDRAWN'],
  REJECTED: ['APPLIED'], // reopen
  WITHDRAWN: ['APPLIED'],
  ENROLLED: [],
};
export const nextStatuses = (status) => NEXT[status] ?? [];
export const canTransition = (from, to) => nextStatuses(from).includes(to);
/** Turning an applicant down or taking them off the list needs a written reason. */
export const reasonRequired = (to) => to === 'REJECTED' || to === 'WITHDRAWN';

export const applicationInputSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().max(60).default(''),
  dateOfBirth: isoDate.optional().or(z.literal('').transform(() => undefined)),
  gender: z.enum(['MALE', 'FEMALE']).optional().or(z.literal('').transform(() => undefined)),
  gradeLevelId: objectId, // the class applied for
  guardian: guardianInputSchema,
  note: z.string().trim().max(500).optional(),
});

/** Public form: same fields as staff entry, plus the guardian's consent to store the child's data. */
export const publicApplicationSchema = applicationInputSchema.extend({ consent: z.literal(true, { errorMap: () => ({ message: 'Please tick the consent box' }) }) });

export const applicationStatusSchema = z.object({
  applicationId: objectId,
  status: z.enum(APPLICATION_STATUSES),
  reason: z.string().trim().max(300).optional(),
}).refine((v) => !reasonRequired(v.status) || (v.reason?.length ?? 0) >= 5, { path: ['reason'], message: 'Give a reason (at least 5 characters)' });

export const applicationConvertSchema = z.object({
  applicationId: objectId,
  studentNumber: z.string().trim().min(1).max(30),
  sectionId: objectId.optional(),
});

/** Same child applied twice = same normalised name + guardian phone + class. */
export const applicantKey = (firstName, lastName) => `${firstName} ${lastName ?? ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
