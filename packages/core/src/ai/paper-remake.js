import { z } from 'zod';
import { PAPER_LANGS, QUESTION_KINDS, paperItemSchema } from '../papers/papers.js';

export const REMAKE_MODES = ['NEW_NUMBERS', 'NEW_CONTEXT', 'EASIER', 'HARDER', 'SIMILAR'];

/** The question the teacher is looking at (may be unsaved) and how to remake it. Marks and the answer key stay in code. */
export const aiRemakeRequestSchema = z.object({
  paperId: z.string().regex(/^[a-f\d]{24}$/i, 'Invalid id'),
  kind: z.enum(QUESTION_KINDS),
  item: paperItemSchema,
  mode: z.enum(REMAKE_MODES),
  lang: z.enum(PAPER_LANGS),
  note: z.string().trim().max(300).optional(),
});

/** What the model may return: wording only. */
export const aiRemakeOutputSchema = z.object({
  text: z.string().trim().min(1).max(4000),
  options: z.array(z.string().trim().min(1).max(500)).max(6).default([]),
  correctIndex: z.number().int().min(0).max(5).optional(),
  parts: z.array(z.object({ text: z.string().trim().min(1).max(2000) })).max(8).default([]),
});

/**
 * Merge the model's wording into the original question. Marks, the number of parts and the option count rules come from code,
 * so an AI answer can never change how many marks a question is worth. Returns { ok, item } or { ok:false, issues }.
 */
export function mergeRemade(kind, original, remade) {
  const issues = [];
  const item = { text: remade.text, options: [], parts: [] };
  if (original.marks != null) item.marks = original.marks;
  if (kind === 'MCQ') {
    const n = remade.options.length;
    if (n < 2 || n > 6) issues.push('The new question needs 2 to 6 options');
    else if (remade.correctIndex == null || remade.correctIndex >= n) issues.push('The new question has no valid correct option');
    else { item.options = remade.options; item.correctIndex = remade.correctIndex; }
    if (new Set(remade.options.map((o) => o.trim().toLowerCase())).size !== remade.options.length) issues.push('Two options are the same');
  }
  if (kind === 'CREATIVE') {
    const parts = original.parts ?? [];
    if (remade.parts.length !== parts.length) issues.push(`The new question must keep ${parts.length} parts`);
    else item.parts = parts.map((p, i) => ({ text: remade.parts[i].text, marks: p.marks }));
  }
  if (!issues.length && remade.text.trim() === original.text.trim() && kind !== 'MCQ' && kind !== 'CREATIVE') issues.push('The AI returned the same question');
  return issues.length ? { ok: false, issues } : { ok: true, item };
}
