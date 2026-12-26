import { describe, expect, it } from 'vitest';
import { checkPaper, itemMarks, pagePrefs, paperContentSchema, paperSectionSchema, sectionTotal, splitDuration } from './papers.js';

const mcq = (n, marksEach = 1) => ({ title: 'Pick one', kind: 'MCQ', marksEach, items: Array.from({ length: n }, (_, i) => ({ text: `Q${i}`, options: ['a', 'b', 'c', 'd'], correctIndex: 1, parts: [] })) });
const creative = (n, answer) => ({ title: 'Creative', kind: 'CREATIVE', marksEach: 10, answerCount: answer, items: Array.from({ length: n }, () => ({ text: 'stem', options: [], parts: [{ text: 'a', marks: 1 }, { text: 'b', marks: 2 }, { text: 'c', marks: 3 }, { text: 'd', marks: 4 }] })) });
const paper = (sections, fullMarks) => ({ fullMarks, sections });

describe('marks arithmetic', () => {
  it('adds up answered questions only when there is a choice', () => {
    expect(sectionTotal(mcq(4))).toBe(4);
    expect(sectionTotal(creative(5, 3))).toBe(30);
    expect(sectionTotal(creative(3))).toBe(30);
  });
  it('item marks: section value, own value, or creative parts', () => {
    expect(itemMarks({ marksEach: 2, kind: 'SHORT' }, { marks: 9 })).toBe(2);
    expect(itemMarks({ kind: 'ORAL' }, { marks: 15 })).toBe(15);
    expect(itemMarks({ kind: 'CREATIVE' }, { parts: [{ marks: 1 }, { marks: 2 }] })).toBe(3);
  });
  it('accepts a paper whose sections add up to full marks', () => {
    const r = checkPaper(paper([mcq(20), creative(5, 3), { title: 'Short', kind: 'SHORT', marksEach: 5, answerCount: 10, items: Array.from({ length: 12 }, () => ({ text: 'q', options: [], parts: [] })) }], 100));
    expect(r.issues).toEqual([]);
    expect(r.total).toBe(100);
    expect(r.ok).toBe(true);
  });
  it('flags a total that does not match full marks', () => {
    const r = checkPaper(paper([mcq(4)], 100));
    expect(r.ok).toBe(false);
    expect(r.issues.join(' ')).toContain('add up to 4');
  });
});

describe('question checks', () => {
  it('needs sections, titles, text, an answer key and enough options for MCQ', () => {
    expect(checkPaper(paper([], 10)).issues).toContain('Add at least one section');
    const bad = mcq(1);
    bad.items[0].correctIndex = undefined;
    bad.items[0].options = ['only'];
    expect(checkPaper(paper([bad], 1)).issues.join(' ')).toMatch(/at least 2 options/);
    const noKey = mcq(1);
    noKey.items[0].correctIndex = undefined;
    expect(checkPaper(paper([noKey], 1)).issues.join(' ')).toMatch(/correct option/);
    const empty = mcq(1);
    empty.items[0].text = ' ';
    expect(checkPaper(paper([empty], 1)).issues.join(' ')).toMatch(/text is empty/);
  });
  it('creative parts must add up to the section marks and be equal under a choice', () => {
    const s = creative(2);
    s.items[1].parts[3].marks = 5;
    expect(checkPaper(paper([s], 20)).issues.join(' ')).toMatch(/add up to 10/);
  });
  it('rejects "answer any N" with N larger than the questions or unequal marks', () => {
    const s = mcq(3);
    s.answerCount = 5;
    expect(checkPaper(paper([s], 5)).issues.join(' ')).toMatch(/only 3 questions/);
    const o = { title: '', kind: 'ORAL', answerCount: 1, items: [{ text: 'a', marks: 5, options: [], parts: [] }, { text: 'b', marks: 10, options: [], parts: [] }] };
    expect(checkPaper(paper([o], 5)).issues.join(' ')).toMatch(/same marks/);
  });
  it('oral questions carry their own marks and need no title', () => {
    const o = { title: '', kind: 'ORAL', items: [15, 20, 20, 20, 20, 5].map((m) => ({ text: 'q', marks: m, options: [], parts: [] })) };
    const r = checkPaper(paper([o], 100));
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
  });
});

describe('schema and duration', () => {
  it('parses a header and defaults', () => {
    const p = paperContentSchema.parse({ lang: 'bn', header: { schoolName: 'S', examName: 'E', className: '৮ম', subjectName: 'ফিকহ' }, durationMinutes: 180, fullMarks: 100 });
    expect(p.layout).toBe('WRITTEN');
    expect(p.sections).toEqual([]);
    expect(p.showPartMarks).toBe(false);
    expect(paperContentSchema.safeParse({ ...p, lang: 'fr' }).success).toBe(false);
  });
  it('splits minutes into hours and minutes', () => {
    expect(splitDuration(150)).toEqual({ hours: 2, minutes: 30 });
    expect(splitDuration(180)).toEqual({ hours: 3, minutes: 0 });
  });
});

describe('writing boxes', () => {
  const box = (items) => ({ title: 'Write the letters', kind: 'BOX', marksEach: 5, items });
  it('a BOX paper passes the check like a short answer', () => {
    const r = checkPaper(paper([box([{ text: 'Fill the boxes', options: [], parts: [], cells: 'A,,C,,E' }, { text: 'Write', options: [], parts: [], boxes: 8 }])], 10));
    expect(r.issues).toEqual([]);
    expect(r.ok).toBe(true);
  });
  it('the instruction is still required', () => {
    expect(checkPaper(paper([box([{ text: ' ', options: [], parts: [] }])], 5)).issues).toContain('Section 1, question 1: text is empty');
  });
  it('schema takes cells and boxes within limits', () => {
    const item = (extra) => ({ lang: 'bn', header: { schoolName: 's', examName: 'e', className: 'c', subjectName: 'x' }, durationMinutes: 60, fullMarks: 5, sections: [box([{ text: 'q', ...extra }])] });
    expect(paperContentSchema.safeParse(item({ cells: 'A,,C' })).success).toBe(true);
    expect(paperContentSchema.safeParse(item({ boxes: 20 })).success).toBe(true);
    expect(paperContentSchema.safeParse(item({ boxes: 21 })).success).toBe(false);
    expect(paperContentSchema.safeParse(item({ boxes: 0 })).success).toBe(false);
    expect(paperContentSchema.safeParse(item({ cells: 'x'.repeat(201) })).success).toBe(false);
  });
});

describe('page options', () => {
  it('an old paper without page options gets the original look', () => {
    expect(pagePrefs(undefined)).toEqual({ size: 'A4', orientation: 'LANDSCAPE', columns: 2, margin: 22, fontSize: 10.5, mcqPerRow: 0, columnRule: false, infoBox: false });
    expect(pagePrefs({ columns: 1 }).columns).toBe(1);
  });
  it('bad values fall back instead of breaking a stored paper', () => {
    expect(pagePrefs({ columns: 5 })).toEqual(pagePrefs({}));
    expect(pagePrefs('x')).toEqual(pagePrefs({}));
  });
  it('the content schema bounds them and still accepts papers without them', () => {
    const c = { lang: 'en', header: { schoolName: 's', examName: 'e', className: 'c', subjectName: 'x' }, durationMinutes: 60, fullMarks: 10 };
    expect(paperContentSchema.safeParse(c).success).toBe(true);
    expect(paperContentSchema.safeParse({ ...c, page: { size: 'A5', orientation: 'PORTRAIT', columns: 1 } }).success).toBe(true);
    for (const bad of [{ size: 'A3' }, { margin: 5 }, { fontSize: 20 }, { columns: 3 }, { mcqPerRow: 3 }]) expect(paperContentSchema.safeParse({ ...c, page: bad }).success).toBe(false);
  });
  it('new numbering styles are accepted', () => {
    for (const numbering of ['PAREN', 'BULLET']) expect(paperSectionSchema.safeParse({ title: 't', kind: 'SHORT', numbering }).success).toBe(true);
  });
});
