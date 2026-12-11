import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

// A notice to a group of guardians: everyone, one class (grade level) or one section.
export const noticeAudienceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ALL') }),
  z.object({ kind: z.literal('GRADE'), gradeLevelId: id }),
  z.object({ kind: z.literal('SECTION'), sectionId: id }),
]);

// The SMS wording. Only these tokens exist; anything else would reach parents as literal braces, so it is rejected.
export const NOTICE_SMS_DEFAULT = '{school}: {title} - {body}';
export const NOTICE_SMS_TOKENS = ['school', 'title', 'body'];
export const NOTICE_SMS_MAX_SEGMENTS = 4;
const smsTemplateSchema = z
  .string()
  .trim()
  .max(500, 'SMS wording is too long')
  .refine((t) => [...t.matchAll(/\{(\w+)\}/g)].every((m) => NOTICE_SMS_TOKENS.includes(m[1])), 'Use only {school}, {title} and {body} in the SMS wording');

export const noticeInputSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120, 'Title is too long (120 characters)'),
  body: z.string().trim().min(1, 'Message is required').max(500, 'Message is too long (500 characters)'),
  audience: noticeAudienceSchema,
  sendSms: z.boolean().default(false),
  // Optional wording for the SMS only. Empty means the default `{school}: {title} - {body}`.
  smsText: z.preprocess((v) => (typeof v === 'string' && v.trim() === '' ? undefined : v), smsTemplateSchema.optional()),
  // One per composed form: a double tap or retry creates the notice once.
  nonce: z.string().regex(/^[A-Za-z0-9-]{8,64}$/, 'Reload the page and try again'),
});

/** "ALL" | "GRADE:<id>" | "SECTION:<id>" (the audience select value) -> audience object, or null. */
export function parseAudienceValue(value) {
  const [kind, rest] = String(value ?? '').split(':');
  if (kind === 'ALL' && rest === undefined) return { kind: 'ALL' };
  if (kind === 'GRADE' && rest) return { kind: 'GRADE', gradeLevelId: rest };
  if (kind === 'SECTION' && rest) return { kind: 'SECTION', sectionId: rest };
  return null;
}
