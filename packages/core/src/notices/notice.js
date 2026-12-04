import { z } from 'zod';

const id = z.string().regex(/^[a-f0-9]{24}$/i, 'Invalid id');

// A notice to a group of guardians: everyone, one class (grade level) or one section.
export const noticeAudienceSchema = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('ALL') }),
  z.object({ kind: z.literal('GRADE'), gradeLevelId: id }),
  z.object({ kind: z.literal('SECTION'), sectionId: id }),
]);

export const noticeInputSchema = z.object({
  title: z.string().trim().min(1, 'Title is required').max(120, 'Title is too long (120 characters)'),
  body: z.string().trim().min(1, 'Message is required').max(500, 'Message is too long (500 characters)'),
  audience: noticeAudienceSchema,
  sendSms: z.boolean().default(false),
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
