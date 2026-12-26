import { describe, expect, it } from 'vitest';
import { checkPaper, paperContentSchema } from './papers.js';
import { PATTERN_IDS, patternContent, patternMarks, suggestPattern } from './patterns.js';

const header = { schoolName: 'S', examName: 'E', className: 'C', subjectName: 'X' };
const full = (id) => ({ ...patternContent(id), header, durationMinutes: 150 });

describe('exam patterns', () => {
  it('every pattern is worth 100 and is valid paper content', () => {
    for (const id of PATTERN_IDS) {
      expect(patternMarks(id), id).toBe(100);
      const parsed = paperContentSchema.safeParse(full(id));
      expect(parsed.success, `${id}: ${parsed.success ? '' : parsed.error.issues[0]?.message}`).toBe(true);
    }
  });

  it('the marks add up in the real check; only the empty questions are flagged', () => {
    for (const id of PATTERN_IDS) {
      const c = checkPaper(full(id));
      expect(c.total, id).toBe(100);
      expect(c.issues.some((i) => i.startsWith('Sections add up')), id).toBe(false);
      expect(c.ok, `${id} must not pass before questions are written`).toBe(false);
    }
  });

  it('keeps choice sections, creative parts and examiner lines in shape', () => {
    const c68 = patternContent('c68');
    expect(c68.sections[0].items[0].options).toHaveLength(4);
    expect(c68.sections[1]).toMatchObject({ kind: 'CREATIVE', marksEach: 10, answerCount: 7 });
    expect(c68.sections[1].items[0].parts.map((p) => p.marks)).toEqual([1, 2, 3, 4]);
    const hand = patternContent('c12').sections.at(-1);
    expect(hand).toMatchObject({ kind: 'ORAL', title: '' });
    expect(hand.items[0].marks).toBe(10);
  });

  it('the play pattern uses writing boxes and an examiner line', () => {
    const p = patternContent('play');
    expect(p.sections.slice(0, 3).every((s) => s.kind === 'BOX')).toBe(true);
    expect(p.sections[3].kind).toBe('ORAL');
  });

  it('an unknown id has no content', () => {
    expect(patternContent('nope')).toBeNull();
    expect(patternMarks('nope')).toBe(0);
  });

  it('suggests by class and subject wording', () => {
    expect(suggestPattern('Class 7', 'Social Science')).toBe('c68');
    expect(suggestPattern('৪র্থ শ্রেণি', 'বাংলা')).toBe('c35');
    expect(suggestPattern('Class 1', 'Bangla')).toBe('c12');
    expect(suggestPattern('Class 6', 'Mathematics')).toBe('math');
    expect(suggestPattern('Class 2', 'Math')).toBe('c12');
    expect(suggestPattern('Class 5', 'English')).toBe('english');
    expect(suggestPattern('৬ষ্ঠ', 'আকাইদ ও ফিকহ')).toBe('islamic');
    expect(suggestPattern('Class 8', 'Arabic')).toBe('arabic');
    expect(suggestPattern('Class 8', 'العربية')).toBe('arfull');
    expect(suggestPattern('Hifz', 'Nazera')).toBe('c35');
    expect(suggestPattern('Nursery', 'English')).toBe('play');
    expect(suggestPattern('প্লে', 'বাংলা')).toBe('play');
    expect(suggestPattern('Class 5', 'Fiqh')).toBe('islamic');
    expect(suggestPattern('Class 4', 'Hadith & Dua')).toBe('islamic');
    expect(suggestPattern('Class 7', 'Tajweed')).toBe('arabic');
  });
});
