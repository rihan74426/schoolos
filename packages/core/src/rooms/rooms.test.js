import { describe, expect, it } from 'vitest';
import { can } from '../permissions/permissions.js';
import { ROOM_CHECKLIST, inspectionInputSchema, inspectionResult, roomInputSchema } from './rooms.js';

describe('room input', () => {
  it('needs a name and a positive capacity', () => {
    expect(roomInputSchema.safeParse({ name: '', capacity: 30 }).success).toBe(false);
    expect(roomInputSchema.safeParse({ name: 'Room 1', capacity: 0 }).success).toBe(false);
    expect(roomInputSchema.safeParse({ name: 'Room 1', capacity: 'many' }).success).toBe(false);
    expect(roomInputSchema.parse({ name: ' Room 1 ', capacity: '30' })).toMatchObject({ name: 'Room 1', capacity: 30, facilities: [] });
  });
  it('layout needs both rows and columns and must seat the capacity', () => {
    expect(roomInputSchema.safeParse({ name: 'R', capacity: 30, rows: 5 }).success).toBe(false);
    expect(roomInputSchema.safeParse({ name: 'R', capacity: 30, rows: 5, columns: 5 }).success).toBe(false);
    expect(roomInputSchema.safeParse({ name: 'R', capacity: 30, rows: 5, columns: 6 }).success).toBe(true);
    expect(roomInputSchema.safeParse({ name: 'R', capacity: 30, rows: '', columns: '' }).success).toBe(true);
  });
  it('rejects unknown facilities', () => {
    expect(roomInputSchema.safeParse({ name: 'R', capacity: 30, facilities: ['POOL'] }).success).toBe(false);
  });
});

describe('inspection', () => {
  it('is READY only when every checklist item is ticked', () => {
    expect(inspectionResult(ROOM_CHECKLIST)).toBe('READY');
    expect(inspectionResult(ROOM_CHECKLIST.slice(1))).toBe('NEEDS_ATTENTION');
    expect(inspectionResult([])).toBe('NEEDS_ATTENTION');
  });
  it('ignores nothing silently: unknown items are rejected', () => {
    expect(inspectionInputSchema.safeParse({ checked: ['exits', 'magic'] }).success).toBe(false);
  });
});

describe('room permissions', () => {
  it('leadership and coordinators manage; teachers read; accounts, guardians and students have none', () => {
    for (const r of ['OWNER', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR']) { expect(can(r, 'rooms:read')).toBe(true); expect(can(r, 'rooms:write')).toBe(true); }
    expect(can('TEACHER', 'rooms:read')).toBe(true);
    expect(can('TEACHER', 'rooms:write')).toBe(false);
    for (const r of ['ACCOUNTS', 'GUARDIAN', 'STUDENT']) expect(can(r, 'rooms:read')).toBe(false);
  });
});
