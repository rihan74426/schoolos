import { describe, expect, it } from 'vitest';
import { parseMarkup, stripMarkup, toggleMarker } from './markup.js';

describe('paper markup', () => {
  it('parses bold, underline and nesting', () => {
    expect(parseMarkup('a **b** c')).toEqual([{ text: 'a ', bold: false, underline: false }, { text: 'b', bold: true, underline: false }, { text: ' c', bold: false, underline: false }]);
    expect(parseMarkup('++**x**++')).toEqual([{ text: 'x', bold: true, underline: true }]);
  });
  it('leaves a lone marker as typed', () => {
    expect(stripMarkup('1 ++ 2')).toBe('1 ++ 2');
    expect(stripMarkup('**a** and **b')).toBe('a and **b');
    expect(stripMarkup('plain ______ blank')).toBe('plain ______ blank');
  });
  it('handles bangla, arabic and empty input', () => {
    expect(stripMarkup('**ইসলাম** ++الله++')).toBe('ইসলাম الله');
    expect(parseMarkup('')).toEqual([]);
    expect(parseMarkup(undefined)).toEqual([]);
  });
  it('toggles a marker around a selection, and back', () => {
    const on = toggleMarker('hello world', 6, 11, '**');
    expect(on).toEqual({ text: 'hello **world**', start: 8, end: 13 });
    expect(toggleMarker(on.text, on.start, on.end, '**').text).toBe('hello world');
    expect(toggleMarker('**abc**', 0, 7, '**').text).toBe('abc');
  });
});
