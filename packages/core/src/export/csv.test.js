import { describe, expect, it } from 'vitest';
import { csvCell, toCsv } from './csv.js';

describe('csv', () => {
  it('neutralises formula starts in text, not in numbers', () => {
    for (const bad of ['=SUM(A1)', '+1', '-2', '@x', '\tx', '\rx']) expect(csvCell(bad).replace(/^"|"$/g, '')).toMatch(/^'/);
    expect(csvCell(-5)).toBe('-5');
    expect(csvCell('1500.00')).toBe('1500.00');
  });
  it('quotes commas, quotes and newlines; empties null', () => {
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('a\nb')).toBe('"a\nb"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(undefined)).toBe('');
  });
  it('keeps Bangla text and formula escaping together', () => {
    expect(toCsv(['n', 'name'], [[1, 'আবু'], [2, '=cmd|x']])).toBe("n,name\r\n1,আবু\r\n2,'=cmd|x\r\n");
  });
});
