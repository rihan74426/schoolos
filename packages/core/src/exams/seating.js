// Pure seating rules. A seat is (room, row, column), 1-based. One plan per exam: a candidate keeps the same seat for every paper.

const rollCompare = (a, b) => String(a.roll).localeCompare(String(b.roll), undefined, { numeric: true });

/** Seats a room can really offer: its grid, never more than its stated capacity. */
export const seatsOf = (room) => (room.rows && room.columns ? Math.min(room.rows * room.columns, room.capacity ?? Infinity) : 0);

/**
 * Fill rooms in the order given, row by row. With `separateSections`, candidates are dealt round-robin from each
 * section so neighbours come from different sections where there is more than one section.
 * Returns { ok: true, seats } or { ok: false, error }.
 */
export function autoSeat({ students, rooms, separateSections = false }) {
  const usable = rooms.filter((r) => seatsOf(r) > 0);
  const total = usable.reduce((n, r) => n + seatsOf(r), 0);
  if (!students.length) return { ok: false, error: 'There are no students to seat.' };
  if (!usable.length) return { ok: false, error: 'Choose rooms that have a rows and columns layout.' };
  if (total < students.length) return { ok: false, error: `The chosen rooms seat ${total} but ${students.length} students need a seat.` };

  const bySection = new Map();
  for (const s of [...students].sort((a, b) => String(a.sectionId).localeCompare(String(b.sectionId)) || rollCompare(a, b))) {
    bySection.set(s.sectionId, [...(bySection.get(s.sectionId) ?? []), s]);
  }
  let queue;
  if (separateSections && bySection.size > 1) {
    queue = [];
    const lists = [...bySection.values()];
    for (let i = 0; lists.some((l) => i < l.length); i += 1) for (const l of lists) if (i < l.length) queue.push(l[i]);
  } else {
    queue = [...bySection.values()].flat();
  }

  const seats = [];
  let next = 0;
  for (const room of usable) {
    const cap = seatsOf(room);
    for (let i = 0; i < cap && next < queue.length; i += 1, next += 1) {
      seats.push({ studentId: queue[next].id, roomId: room.id, row: Math.floor(i / room.columns) + 1, column: (i % room.columns) + 1 });
    }
  }
  return { ok: true, seats };
}

/** Problems in a set of seats: two in one seat, one candidate twice, a seat outside the grid, or a room over capacity. */
export function validateSeating(seats, rooms) {
  const roomById = new Map(rooms.map((r) => [r.id, r]));
  const issues = [];
  const taken = new Map();
  const people = new Set();
  const perRoom = new Map();
  for (const s of seats) {
    const room = roomById.get(s.roomId);
    if (!room || !room.rows || !room.columns) { issues.push({ type: 'NO_LAYOUT', roomId: s.roomId }); continue; }
    if (s.row < 1 || s.column < 1 || s.row > room.rows || s.column > room.columns) issues.push({ type: 'OUT_OF_ROOM', roomId: s.roomId, row: s.row, column: s.column });
    const key = `${s.roomId}|${s.row}|${s.column}`;
    if (taken.has(key)) issues.push({ type: 'SEAT_TAKEN', roomId: s.roomId, row: s.row, column: s.column });
    taken.set(key, s.studentId);
    if (people.has(s.studentId)) issues.push({ type: 'CANDIDATE_TWICE', studentId: s.studentId });
    people.add(s.studentId);
    perRoom.set(s.roomId, (perRoom.get(s.roomId) ?? 0) + 1);
  }
  for (const [roomId, n] of perRoom) if (n > seatsOf(roomById.get(roomId) ?? {})) issues.push({ type: 'OVER_CAPACITY', roomId, seated: n });
  return issues;
}
