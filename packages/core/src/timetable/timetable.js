import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id');

export const WEEKDAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** School days of the week (0=Sun..6=Sat) from the school's weekend setting. */
export function schoolWeekdays(weekendDays = []) {
  return [0, 1, 2, 3, 4, 5, 6].filter((d) => !weekendDays.includes(d));
}

export const timetableSlotInputSchema = z.object({
  sectionId: objectId,
  weekday: z.number().int().min(0).max(6),
  period: z.number().int().min(1).max(12),
  subjectId: objectId,
  teacherMembershipId: objectId.optional(), // must hold an active assignment for this section and subject
  roomId: objectId.optional(), // this period's room; without it the section's home room is used
  joint: z.boolean().optional(), // same teacher and subject taught to several sections at once (needs a teacher)
});

export const timetableSlotKeySchema = timetableSlotInputSchema.pick({ sectionId: true, weekday: true, period: true });

/** Rows [{weekday, period, ...}] -> Map "weekday:period" -> row, for rendering a grid. */
export function slotGrid(rows) {
  return new Map(rows.map((r) => [`${r.weekday}:${r.period}`, r]));
}

/** The room a period really uses: its own room, else the section's home room, else none. */
export function effectiveRoomId(slot, homeRoomBySection) {
  return slot.roomId ? String(slot.roomId) : (homeRoomBySection.get(String(slot.sectionId)) ?? null);
}

/**
 * Rooms booked twice at the same weekday and period. slots: [{sectionId, weekday, period, roomId?, subjectId, teacherMembershipId?, joint?}].
 * A group is fine when every period in it is a joint class (one lesson taught to several sections).
 */
export function roomClashes(slots, homeRoomBySection) {
  const groups = new Map();
  for (const s of slots) {
    const room = effectiveRoomId(s, homeRoomBySection);
    if (!room) continue;
    const k = `${room}|${s.weekday}|${s.period}`;
    (groups.get(k) ?? groups.set(k, []).get(k)).push(s);
  }
  const out = [];
  for (const [k, list] of groups) {
    if (list.length < 2) continue;
    if (list.every((x) => x.joint === true)) continue; // joint classes may share a room (same rule as the room checks page)
    const [roomId, weekday, period] = k.split('|');
    out.push({ roomId, weekday: Number(weekday), period: Number(period), sectionIds: list.map((x) => String(x.sectionId)) });
  }
  return out;
}
