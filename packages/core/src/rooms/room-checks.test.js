import { describe, expect, it } from 'vitest';
import { roomChecks } from './room-checks.js';

const rooms = [{ id: 'r1', capacity: 30, status: 'READY' }, { id: 'r2', capacity: 20, status: 'NOT_CHECKED' }];

describe('roomChecks', () => {
  it('flags a section larger than its room', () => {
    const r = roomChecks({ rooms, sections: [{ id: 's1', homeRoomId: 'r2', students: 25 }, { id: 's2', homeRoomId: 'r1', students: 30 }], slots: [] });
    expect(r.overCapacity).toEqual([{ sectionId: 's1', roomId: 'r2', students: 25, capacity: 20 }]);
  });
  it('flags two sections in one room at the same period, not different periods', () => {
    const sections = [{ id: 's1', homeRoomId: 'r1', students: 10 }, { id: 's2', homeRoomId: 'r1', students: 10 }];
    const same = roomChecks({ rooms, sections, slots: [{ sectionId: 's1', weekday: 1, period: 2 }, { sectionId: 's2', weekday: 1, period: 2 }] });
    expect(same.doubleBooked).toEqual([{ roomId: 'r1', weekday: 1, period: 2, sectionIds: ['s1', 's2'] }]);
    const apart = roomChecks({ rooms, sections, slots: [{ sectionId: 's1', weekday: 1, period: 2 }, { sectionId: 's2', weekday: 1, period: 3 }] });
    expect(apart.doubleBooked).toEqual([]);
  });
  it('lets a joint class share a room', () => {
    const sections = [{ id: 's1', homeRoomId: 'r1', students: 10 }, { id: 's2', homeRoomId: 'r1', students: 10 }];
    expect(roomChecks({ rooms, sections, slots: [{ sectionId: 's1', weekday: 1, period: 2, joint: true }, { sectionId: 's2', weekday: 1, period: 2, joint: true }] }).doubleBooked).toEqual([]);
    expect(roomChecks({ rooms, sections, slots: [{ sectionId: 's1', weekday: 1, period: 2, joint: true }, { sectionId: 's2', weekday: 1, period: 2 }] }).doubleBooked.length).toBe(1);
  });
  it('lists sections without a room and used rooms that are not ready', () => {
    const r = roomChecks({ rooms, sections: [{ id: 's1', homeRoomId: 'r2', students: 1 }, { id: 's2', students: 1 }, { id: 's3', homeRoomId: 'gone', students: 1 }], slots: [] });
    expect(r.withoutRoom).toEqual(['s2', 's3']);
    expect(r.notReady).toEqual(['r2']);
  });
});

describe('period rooms', () => {
  const sections = [{ id: 's1', homeRoomId: 'r1', students: 10 }, { id: 's2', homeRoomId: 'r2', students: 10 }];
  it('a period in its own room is checked against that room, not the home room', () => {
    const slots = [{ sectionId: 's1', weekday: 1, period: 2, roomId: 'r2' }, { sectionId: 's2', weekday: 1, period: 2 }];
    expect(roomChecks({ rooms, sections, slots }).doubleBooked).toEqual([{ roomId: 'r2', weekday: 1, period: 2, sectionIds: ['s1', 's2'] }]);
  });
  it('moving a period to another room removes the home-room clash', () => {
    const two = [{ id: 's1', homeRoomId: 'r1', students: 10 }, { id: 's2', homeRoomId: 'r1', students: 10 }];
    const slots = [{ sectionId: 's1', weekday: 1, period: 2 }, { sectionId: 's2', weekday: 1, period: 2, roomId: 'r2' }];
    expect(roomChecks({ rooms, sections: two, slots }).doubleBooked).toEqual([]);
  });
});
