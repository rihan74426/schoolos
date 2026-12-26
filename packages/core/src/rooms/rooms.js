import { z } from 'zod';

// A room is a physical resource. A section is an academic group. They are separate records; linking comes later.
export const ROOM_FACILITIES = ['BOARD', 'PROJECTOR', 'FANS', 'LIGHTS', 'POWER', 'WATER'];

// Operational guidance for a quick walk-through. Ticking every box is NOT a safety certification.
export const ROOM_CHECKLIST = ['capacity', 'furniture', 'board', 'lighting', 'power', 'clean', 'materials', 'water', 'exits', 'access'];

export const ROOM_STATUSES = ['NOT_CHECKED', 'READY', 'NEEDS_ATTENTION'];

const text = (max) => z.string().trim().max(max);
const optionalInt = (min, max) => z.preprocess((v) => (v === '' || v === null ? undefined : v), z.coerce.number().int().min(min).max(max).optional());

export const roomInputSchema = z.object({
  name: text(60).min(1, 'Give the room a name'),
  number: text(20).optional().default(''),
  building: text(60).optional().default(''),
  floor: text(20).optional().default(''),
  capacity: z.coerce.number({ invalid_type_error: 'Enter the maximum number of students' }).int().min(1, 'Capacity must be at least 1').max(1000),
  rows: optionalInt(1, 60),
  columns: optionalInt(1, 60),
  facilities: z.array(z.enum(ROOM_FACILITIES)).max(ROOM_FACILITIES.length).optional().default([]),
  caretakerMembershipId: text(24).optional().default(''),
}).refine((v) => (v.rows === undefined) === (v.columns === undefined), { message: 'Set both rows and columns, or neither', path: ['rows'] })
  .refine((v) => v.rows === undefined || v.rows * v.columns >= v.capacity, { message: 'Rows times columns must seat the full capacity', path: ['rows'] });

export const inspectionInputSchema = z.object({
  checked: z.array(z.enum(ROOM_CHECKLIST)).max(ROOM_CHECKLIST.length).default([]),
  note: text(300).optional().default(''),
});

/** READY only when every item is checked; anything less needs attention. Stored with the inspection, never recomputed from a changed list. */
export function inspectionResult(checked) {
  const set = new Set(checked);
  return ROOM_CHECKLIST.every((k) => set.has(k)) ? 'READY' : 'NEEDS_ATTENTION';
}
