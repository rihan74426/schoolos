import { describe, expect, it } from 'vitest';
import { ACCOMMODATION_KINDS, autoSeat, frontRowMisses, seatsOf, validateSeating } from './seating.js';

const room = (id, rows, columns, capacity = rows * columns) => ({ id, rows, columns, capacity });
const kids = (section, n) => Array.from({ length: n }, (_, i) => ({ id: `${section}${i + 1}`, sectionId: section, roll: String(i + 1) }));

describe('seatsOf', () => {
  it('is the grid, capped by capacity, and zero without a layout', () => {
    expect(seatsOf(room('r', 5, 6))).toBe(30);
    expect(seatsOf(room('r', 5, 6, 20))).toBe(20);
    expect(seatsOf({ id: 'r', capacity: 30 })).toBe(0);
  });
});

describe('autoSeat', () => {
  it('fills rooms in order, row by row, one seat each', () => {
    const r = autoSeat({ students: kids('A', 5), rooms: [room('r1', 2, 2), room('r2', 2, 2)] });
    expect(r.ok).toBe(true);
    expect(r.seats.map((s) => `${s.roomId}:${s.row}${s.column}`)).toEqual(['r1:11', 'r1:12', 'r1:21', 'r1:22', 'r2:11']);
    expect(validateSeating(r.seats, [room('r1', 2, 2), room('r2', 2, 2)])).toEqual([]);
  });
  it('refuses when seats are short or rooms have no layout, and never seats nobody', () => {
    expect(autoSeat({ students: kids('A', 5), rooms: [room('r1', 2, 2)] })).toMatchObject({ ok: false });
    expect(autoSeat({ students: kids('A', 1), rooms: [{ id: 'x', capacity: 30 }] })).toMatchObject({ ok: false });
    expect(autoSeat({ students: [], rooms: [room('r1', 2, 2)] })).toMatchObject({ ok: false });
  });
  it('can alternate sections so neighbours differ', () => {
    const r = autoSeat({ students: [...kids('A', 3), ...kids('B', 3)], rooms: [room('r1', 1, 6)], separateSections: true });
    expect(r.seats.map((s) => s.studentId[0]).join('')).toBe('ABABAB');
  });
  it('seats every student exactly once', () => {
    const r = autoSeat({ students: [...kids('A', 4), ...kids('B', 2)], rooms: [room('r1', 2, 2), room('r2', 2, 2)], separateSections: true });
    expect(new Set(r.seats.map((s) => s.studentId)).size).toBe(6);
  });
});

describe('validateSeating', () => {
  const rooms = [room('r1', 2, 2, 3)];
  it('finds shared seats, repeated candidates, seats outside the room and rooms over capacity', () => {
    const issues = validateSeating([
      { studentId: 'a', roomId: 'r1', row: 1, column: 1 },
      { studentId: 'b', roomId: 'r1', row: 1, column: 1 },
      { studentId: 'a', roomId: 'r1', row: 1, column: 2 },
      { studentId: 'c', roomId: 'r1', row: 3, column: 1 },
      { studentId: 'd', roomId: 'r1', row: 2, column: 2 },
    ], rooms).map((i) => i.type);
    expect(issues).toEqual(expect.arrayContaining(['SEAT_TAKEN', 'CANDIDATE_TWICE', 'OUT_OF_ROOM', 'OVER_CAPACITY']));
  });
  it('flags a room with no layout', () => {
    expect(validateSeating([{ studentId: 'a', roomId: 'zz', row: 1, column: 1 }], rooms)[0].type).toBe('NO_LAYOUT');
  });
});

describe('front-row accommodations', () => {
  it('seats front-row candidates first, keeping the other order', () => {
    const students = kids('A', 4).map((k) => (k.id === 'A4' ? { ...k, frontRow: true } : k));
    const r = autoSeat({ students, rooms: [room('r1', 2, 2)] });
    expect(r.seats.map((s) => s.studentId)).toEqual(['A4', 'A1', 'A2', 'A3']);
    expect(r.seats[0]).toMatchObject({ row: 1, column: 1 });
  });
  it('finds candidates who are not in row 1', () => {
    const seats = [{ studentId: 'a', row: 1 }, { studentId: 'b', row: 2 }];
    expect(frontRowMisses(seats, [{ studentId: 'a', kind: 'FRONT_ROW' }, { studentId: 'b', kind: 'FRONT_ROW' }, { studentId: 'c', kind: 'SCRIBE' }])).toEqual(['b']);
    expect(ACCOMMODATION_KINDS).toContain('FRONT_ROW');
  });
});

describe('boys and girls rooms', () => {
  const kid = (id, gender) => ({ id, sectionId: 'A', roll: id, gender });
  const students = [kid('1', 'MALE'), kid('2', 'FEMALE'), kid('3', 'MALE'), kid('4', 'FEMALE'), kid('5')];
  it('puts each group in its own room and the rest in an open room', () => {
    const r = autoSeat({ students, rooms: [{ ...room('b', 1, 2), audience: 'MALE' }, { ...room('g', 1, 2), audience: 'FEMALE' }, room('o', 1, 2)] });
    expect(r.ok).toBe(true);
    const by = (id) => r.seats.filter((s) => s.roomId === id).map((s) => s.studentId).sort();
    expect(by('b')).toEqual(['1', '3']);
    expect(by('g')).toEqual(['2', '4']);
    expect(by('o')).toEqual(['5']);
  });
  it('lets a restricted room come after an open one without being starved', () => {
    const r = autoSeat({ students: students.slice(0, 4), rooms: [room('o', 1, 2), { ...room('b', 1, 2), audience: 'MALE' }] });
    expect(r.seats.filter((s) => s.roomId === 'b').map((s) => s.studentId).sort()).toEqual(['1', '3']);
  });
  it('refuses when a group has no room left, naming the counts', () => {
    const r = autoSeat({ students, rooms: [{ ...room('b', 1, 2), audience: 'MALE' }, { ...room('g', 1, 3), audience: 'FEMALE' }] });
    expect(r.ok).toBe(false);
    expect(r.error).toContain('লিঙ্গ দেওয়া নেই 1');
  });
  it('keeps front-row candidates first inside their group', () => {
    const r = autoSeat({ students: [kid('1', 'MALE'), { ...kid('3', 'MALE'), frontRow: true }], rooms: [{ ...room('b', 1, 2), audience: 'MALE' }] });
    expect(r.seats[0].studentId).toBe('3');
  });
});
