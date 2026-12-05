import { describe, expect, it } from 'vitest';
import { applicantKey, applicationConvertSchema, applicationInputSchema, applicationStatusSchema, canTransition, nextStatuses } from './admissions.js';

const hex = 'a'.repeat(24);
const base = { firstName: 'Amin', gradeLevelId: hex, guardian: { fullName: 'Karim Uddin', phone: '01712345678' } };

describe('admissions', () => {
  it('moves only along allowed transitions', () => {
    expect(canTransition('APPLIED', 'SHORTLISTED')).toBe(true);
    expect(canTransition('SHORTLISTED', 'ACCEPTED')).toBe(true);
    expect(canTransition('REJECTED', 'APPLIED')).toBe(true);
    expect(canTransition('APPLIED', 'ENROLLED')).toBe(false); // only by converting
    expect(canTransition('ACCEPTED', 'ENROLLED')).toBe(false);
    expect(nextStatuses('ENROLLED')).toEqual([]);
    expect(nextStatuses('NOPE')).toEqual([]);
  });
  it('validates an application', () => {
    expect(applicationInputSchema.safeParse(base).success).toBe(true);
    for (const bad of [{ firstName: '' }, { gradeLevelId: { $ne: 1 } }, { guardian: { fullName: 'K', phone: '123' } }, { dateOfBirth: '2020-02-30' }]) {
      expect(applicationInputSchema.safeParse({ ...base, ...bad }).success).toBe(false);
    }
  });
  it('rejecting or withdrawing needs a reason', () => {
    const ok = { applicationId: hex };
    expect(applicationStatusSchema.safeParse({ ...ok, status: 'ACCEPTED' }).success).toBe(true);
    expect(applicationStatusSchema.safeParse({ ...ok, status: 'REJECTED' }).success).toBe(false);
    expect(applicationStatusSchema.safeParse({ ...ok, status: 'REJECTED', reason: 'no' }).success).toBe(false);
    expect(applicationStatusSchema.safeParse({ ...ok, status: 'REJECTED', reason: 'Seats are full' }).success).toBe(true);
  });
  it('convert needs a student number', () => {
    expect(applicationConvertSchema.safeParse({ applicationId: hex, studentNumber: 'A-101' }).success).toBe(true);
    expect(applicationConvertSchema.safeParse({ applicationId: hex, studentNumber: ' ' }).success).toBe(false);
  });
  it('normalises names for duplicate checks', () => {
    expect(applicantKey('  Amin ', 'Khan')).toBe(applicantKey('amin', ' KHAN '));
    expect(applicantKey('Amin', undefined)).toBe('amin');
  });
});
