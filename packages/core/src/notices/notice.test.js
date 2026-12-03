import { describe, expect, it } from 'vitest';
import { buildInitialPolicy } from '../policy/institution-policy.js';
import { noticeInputSchema, parseAudienceValue } from './notice.js';

const base = { title: 'Eid holiday', body: 'School closed Sunday.', audience: { kind: 'ALL' }, nonce: 'abcd1234-ef' };
const hex = 'a'.repeat(24);

describe('notice input', () => {
  it('accepts a valid notice and defaults sendSms to false', () => {
    expect(noticeInputSchema.parse(base).sendSms).toBe(false);
  });
  it('rejects empty/oversized text, bad ids and bad nonce', () => {
    expect(noticeInputSchema.safeParse({ ...base, title: '  ' }).success).toBe(false);
    expect(noticeInputSchema.safeParse({ ...base, body: 'x'.repeat(501) }).success).toBe(false);
    expect(noticeInputSchema.safeParse({ ...base, audience: { kind: 'SECTION', sectionId: 'nope' } }).success).toBe(false);
    expect(noticeInputSchema.safeParse({ ...base, audience: { kind: 'GRADE', gradeLevelId: { $ne: 1 } } }).success).toBe(false);
    expect(noticeInputSchema.safeParse({ ...base, nonce: 'x' }).success).toBe(false);
  });
  it('parses audience select values', () => {
    expect(parseAudienceValue('ALL')).toEqual({ kind: 'ALL' });
    expect(parseAudienceValue(`GRADE:${hex}`)).toEqual({ kind: 'GRADE', gradeLevelId: hex });
    expect(parseAudienceValue(`SECTION:${hex}`)).toEqual({ kind: 'SECTION', sectionId: hex });
    for (const bad of ['', 'ALL:x', 'GRADE', 'GRADE:', 'X:1', null]) expect(parseAudienceValue(bad)).toBeNull();
  });
});

describe('notice recipient cap policy', () => {
  it('defaults to 500 per notice for new and old policies', () => {
    expect(buildInitialPolicy('bd-school').messaging).toEqual({ maxRecipientsPerNotice: 500, feeReminder: { enabled: false, daysBefore: 3 } });
    expect(buildInitialPolicy('bd-school', { messaging: { maxRecipientsPerNotice: 9 } }).messaging.feeReminder).toEqual({ enabled: false, daysBefore: 3 });
    expect(buildInitialPolicy('bd-madrasa', { messaging: { maxRecipientsPerNotice: 120 } }).messaging.maxRecipientsPerNotice).toBe(120);
  });
});
