// Pure: finds room problems from plain lists. No database, so every rule is easy to test.
// A period uses its own room when it has one, else its section's home room. Joint classes (several sections taught together) may share a room.
export function roomChecks({ rooms, sections, slots }) {
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const sectionById = new Map(sections.map((s) => [s.id, s]));
  const homed = sections.filter((s) => s.homeRoomId && roomById.has(s.homeRoomId));

  const overCapacity = homed
    .filter((s) => s.students > roomById.get(s.homeRoomId).capacity)
    .map((s) => ({ sectionId: s.id, roomId: s.homeRoomId, students: s.students, capacity: roomById.get(s.homeRoomId).capacity }));

  const cells = new Map();
  for (const slot of slots) {
    const section = sectionById.get(slot.sectionId);
    const roomId = slot.roomId ?? section?.homeRoomId;
    if (!section || !roomId || !roomById.has(roomId)) continue;
    const key = `${roomId}|${slot.weekday}|${slot.period}`;
    const cell = cells.get(key) ?? { roomId, weekday: slot.weekday, period: slot.period, sectionIds: new Set(), allJoint: true };
    cell.sectionIds.add(section.id);
    if (!slot.joint) cell.allJoint = false;
    cells.set(key, cell);
  }
  const doubleBooked = [...cells.values()]
    .filter((c) => c.sectionIds.size > 1 && !c.allJoint)
    .map((c) => ({ roomId: c.roomId, weekday: c.weekday, period: c.period, sectionIds: [...c.sectionIds].sort() }))
    .sort((a, b) => a.roomId.localeCompare(b.roomId) || a.weekday - b.weekday || a.period - b.period);

  const inUse = new Set(homed.map((s) => s.homeRoomId));
  return {
    overCapacity,
    doubleBooked,
    withoutRoom: sections.filter((s) => !s.homeRoomId || !roomById.has(s.homeRoomId)).map((s) => s.id),
    notReady: rooms.filter((r) => inUse.has(r.id) && r.status !== 'READY').map((r) => r.id),
  };
}
