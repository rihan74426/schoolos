import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Zod before 4.6.6 can exhaust memory on a huge array when the schema has no length limit (GHSA-mrhx-c7xc-m3w5).
// Every z.array in core must say how long it may be, so a hostile request cannot make the server build a giant list.
const root = new URL('.', import.meta.url).pathname;
const files = (dir) => readdirSync(dir).flatMap((n) => { const p = join(dir, n); return statSync(p).isDirectory() ? files(p) : p.endsWith('.js') && !p.endsWith('.test.js') ? [p] : []; });

describe('zod arrays are bounded', () => {
  it('every z.array has a .max() in the same statement', () => {
    const bad = [];
    for (const f of files(root)) {
      const src = readFileSync(f, 'utf8');
      for (const m of src.matchAll(/z\.array\(/g)) {
        const rest = src.slice(m.index);
        // The statement ends at the first comma or closing brace at depth 0 after the call; look at the chained calls up to there.
        let depth = 0, end = rest.length;
        for (let i = 0; i < rest.length; i++) {
          const c = rest[i];
          if (c === '(' || c === '[' || c === '{') depth++;
          else if (c === ')' || c === ']' || c === '}') { if (depth === 0) { end = i; break; } depth--; }
          else if ((c === ',' || c === ';') && depth === 0) { end = i; break; }
        }
        if (!rest.slice(0, end).includes('.max(')) bad.push(`${f.replace(root, '')}: ${rest.slice(0, 60).split('\n')[0]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
