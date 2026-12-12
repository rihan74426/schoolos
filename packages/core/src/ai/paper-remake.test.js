import { describe, expect, it } from 'vitest';
import { aiRemakeOutputSchema, aiRemakeRequestSchema, mergeRemade } from './paper-remake.js';

const id = 'a'.repeat(24);
describe('paper remake', () => {
  it('request validates ids, kind, mode and item', () => {
    const ok = { paperId: id, kind: 'SHORT', item: { text: 'What is zakat?' }, mode: 'SIMILAR', lang: 'en' };
    expect(aiRemakeRequestSchema.safeParse(ok).success).toBe(true);
    expect(aiRemakeRequestSchema.safeParse({ ...ok, paperId: { $ne: 1 } }).success).toBe(false);
    expect(aiRemakeRequestSchema.safeParse({ ...ok, mode: 'DELETE' }).success).toBe(false);
  });
  it('keeps marks and the part marks from the original, never from the model', () => {
    const orig = { text: 'stem', options: [], parts: [{ text: 'a', marks: 3 }, { text: 'b', marks: 4 }], marks: 7 };
    const out = aiRemakeOutputSchema.parse({ text: 'new stem', parts: [{ text: 'x', marks: 99 }, { text: 'y' }] });
    expect(mergeRemade('CREATIVE', orig, out)).toEqual({ ok: true, item: { text: 'new stem', options: [], parts: [{ text: 'x', marks: 3 }, { text: 'y', marks: 4 }], marks: 7 } });
  });
  it('rejects a creative remake with a different number of parts', () => {
    const orig = { text: 's', options: [], parts: [{ text: 'a', marks: 3 }] };
    expect(mergeRemade('CREATIVE', orig, aiRemakeOutputSchema.parse({ text: 't', parts: [{ text: 'a' }, { text: 'b' }] })).ok).toBe(false);
  });
  it('checks MCQ options and the answer key', () => {
    const orig = { text: 'q', options: ['a', 'b'], correctIndex: 0, parts: [] };
    expect(mergeRemade('MCQ', orig, aiRemakeOutputSchema.parse({ text: 'q2', options: ['x'], correctIndex: 0 })).ok).toBe(false);
    expect(mergeRemade('MCQ', orig, aiRemakeOutputSchema.parse({ text: 'q2', options: ['x', 'y'], correctIndex: 5 })).ok).toBe(false);
    expect(mergeRemade('MCQ', orig, aiRemakeOutputSchema.parse({ text: 'q2', options: ['x', 'X'], correctIndex: 0 })).ok).toBe(false);
    expect(mergeRemade('MCQ', orig, aiRemakeOutputSchema.parse({ text: 'q2', options: ['x', 'y'], correctIndex: 1 }))).toMatchObject({ ok: true, item: { correctIndex: 1 } });
  });
  it('rejects an unchanged short question', () => {
    expect(mergeRemade('SHORT', { text: 'same', options: [], parts: [] }, aiRemakeOutputSchema.parse({ text: ' same ' })).ok).toBe(false);
  });
});
