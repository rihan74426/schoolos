import { describe, expect, it } from 'vitest';
import { mapAdmitRows, parseListCsv } from './admit-list.js';

describe('admit list', () => {
  it('maps English and Bangla headers, any order, extra columns ignored', () => {
    const r = mapAdmitRows([['SL', 'রোল', 'শিক্ষার্থীর নাম', 'শ্রেণি', 'Section'], [1, 7, 'আব্দুল্লাহ', 'Six', 'A'], [2, 8, 'Fatima', 'Six', 'B']]);
    expect(r.ok).toBe(true);
    expect(r.rows).toEqual([
      { name: 'আব্দুল্লাহ', className: 'Six', roll: '7', section: 'A', date: '' },
      { name: 'Fatima', className: 'Six', roll: '8', section: 'B', date: '' },
    ]);
  });
  it("finds the header on a later row and tolerates a Student's Name heading", () => {
    const r = mapAdmitRows([['Madrasa list'], [], ["Student's Name", 'Roll No'], ['Omar', 3]]);
    expect(r.rows).toEqual([{ name: 'Omar', className: '', roll: '3', section: '', date: '' }]);
  });
  it('accepts a bare list of names', () => {
    expect(mapAdmitRows([['Ali'], ['Zaid']]).rows.map((x) => x.name)).toEqual(['Ali', 'Zaid']);
  });
  it('refuses a sheet with no name column, an empty one, and too many rows', () => {
    expect(mapAdmitRows([['a', 'b'], ['c', 'd']]).ok).toBe(false);
    expect(mapAdmitRows([['Name'], [''], ['']]).ok).toBe(false);
    expect(mapAdmitRows([['Name'], ...Array.from({ length: 5 }, (_, i) => [`S${i}`])], { max: 4 }).ok).toBe(false);
  });
  it('skips nameless and over-long rows with warnings, flags duplicate rolls, strips control characters', () => {
    const r = mapAdmitRows([['Name', 'Roll'], ['', 4], ['x'.repeat(101), 5], ['Bad\u0007 Name', 6], ['Dup', 6]]);
    expect(r.rows.map((x) => x.name)).toEqual(['Bad Name', 'Dup']);
    expect(r.warnings.length).toBe(3);
  });
  it('reads quoted CSV with commas, tabs or semicolons', () => {
    expect(parseListCsv('Name,Roll\r\n"Khan, Ali",1\n"Say ""hi""",2')).toEqual([['Name', 'Roll'], ['Khan, Ali', '1'], ['Say "hi"', '2']]);
    expect(parseListCsv('Name;Roll\nAli;1')).toEqual([['Name', 'Roll'], ['Ali', '1']]);
  });
});
