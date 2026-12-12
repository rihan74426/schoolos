import { describe, expect, it } from 'vitest';
import { aiSyllabusOutputSchema, aiSyllabusRequestSchema, checkSyllabusDraft } from './syllabus-draft.js';

describe('ai syllabus draft', () => {
  it('accepts chapters only and strips extras', () => {
    const r = aiSyllabusOutputSchema.parse({ chapters: [{ title: 'A', periods: 3, marks: 9 }] });
    expect(r.chapters[0]).toEqual({ title: 'A', periods: 3 });
    expect(aiSyllabusOutputSchema.safeParse({ chapters: [] }).success).toBe(false);
    expect(aiSyllabusOutputSchema.safeParse({ chapters: [{ title: 'A', periods: 0 }] }).success).toBe(false);
  });
  it('rejects bad ids and operator objects in the request', () => {
    const ok = { gradeLevelId: 'a'.repeat(24), subjectId: 'b'.repeat(24) };
    expect(aiSyllabusRequestSchema.parse(ok)).toMatchObject({ chapterCount: 10, language: 'en' });
    expect(aiSyllabusRequestSchema.safeParse({ ...ok, subjectId: { $ne: null } }).success).toBe(false);
    expect(aiSyllabusRequestSchema.safeParse({ ...ok, chapterCount: 99 }).success).toBe(false);
  });
  it('flags duplicates and overflow', () => {
    expect(checkSyllabusDraft([{ title: 'A', periods: 2 }, { title: ' a ', periods: 2 }]).ok).toBe(false);
    expect(checkSyllabusDraft([{ title: 'A', periods: 30 }], { weeks: 5, periodsPerWeek: 5 }).issues[0]).toMatch(/calendar has 25/);
    expect(checkSyllabusDraft([{ title: 'A', periods: 10 }], { weeks: 5, periodsPerWeek: 5 }).ok).toBe(true);
  });
});
