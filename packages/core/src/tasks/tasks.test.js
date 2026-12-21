import { describe, expect, it } from 'vitest';
import { can } from '../permissions/permissions.js';
import { isOverdue, taskInputSchema, availabilityInputSchema, effectiveAvailability } from './tasks.js';

describe('task input', () => {
  it('needs a title and a real date; a time needs a date', () => {
    expect(taskInputSchema.safeParse({ title: 'ab' }).success).toBe(false);
    expect(taskInputSchema.safeParse({ title: 'Collect forms', dueDay: '2026-02-30' }).success).toBe(false);
    expect(taskInputSchema.safeParse({ title: 'Collect forms', dueTime: '10:00' }).success).toBe(false);
    const ok = taskInputSchema.parse({ title: '  Collect forms ', dueDay: '2026-12-31', dueTime: '10:00' });
    expect(ok).toMatchObject({ title: 'Collect forms', priority: 'NORMAL', description: '', category: '' });
  });
  it('rejects a bad priority and long text', () => {
    expect(taskInputSchema.safeParse({ title: 'Collect forms', priority: 'URGENT' }).success).toBe(false);
    expect(taskInputSchema.safeParse({ title: 'x'.repeat(121) }).success).toBe(false);
  });
});

describe('task permissions', () => {
  it('only leadership manages; staff roles work; guardians and students get nothing', () => {
    for (const r of ['OWNER', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL']) expect(can(r, 'tasks:manage')).toBe(true);
    for (const r of ['ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS']) { expect(can(r, 'tasks:manage')).toBe(false); expect(can(r, 'tasks:work')).toBe(true); }
    for (const r of ['GUARDIAN', 'STUDENT']) { expect(can(r, 'tasks:manage')).toBe(false); expect(can(r, 'tasks:work')).toBe(false); }
  });
});

describe('overdue', () => {
  it('is derived from the due day and unfinished status', () => {
    expect(isOverdue({ dueDay: '2026-12-01', status: 'ACCEPTED' }, '2026-12-16')).toBe(true);
    expect(isOverdue({ dueDay: '2026-12-01', status: 'COMPLETED' }, '2026-12-16')).toBe(false);
    expect(isOverdue({ dueDay: '2026-12-16', status: 'UNASSIGNED' }, '2026-12-16')).toBe(false);
    expect(isOverdue({ status: 'UNASSIGNED' }, '2026-12-16')).toBe(false);
  });
});

describe('availability', () => {
  it('away needs a date; the note is trimmed and capped', () => {
    expect(availabilityInputSchema.safeParse({ state: 'AWAY' }).success).toBe(false);
    expect(availabilityInputSchema.safeParse({ state: 'AWAY', until: '2026-12-25' }).success).toBe(true);
    expect(availabilityInputSchema.safeParse({ state: 'AVAILABLE', note: 'x'.repeat(121) }).success).toBe(false);
    expect(availabilityInputSchema.parse({ state: 'LIMITED', note: ' busy ' }).note).toBe('busy');
  });
  it('no row is not set, an expired row is available, a live row is kept', () => {
    expect(effectiveAvailability(null, '2026-12-20').state).toBe('NOT_SET');
    expect(effectiveAvailability({ state: 'AWAY', until: '2026-12-19' }, '2026-12-20').state).toBe('AVAILABLE');
    expect(effectiveAvailability({ state: 'AWAY', until: '2026-12-20' }, '2026-12-20')).toEqual({ state: 'AWAY', until: '2026-12-20', note: '' });
    expect(effectiveAvailability({ state: 'LIMITED' }, '2026-12-20').until).toBeNull();
  });
});
