import { describe, expect, it } from 'vitest';
import { planRollover, rolloverInputSchema } from './rollover.js';

const a = 'a'.repeat(24), b = 'b'.repeat(24);
describe('rollover', () => {
  it('creates missing sections and matches existing ones by class and name', () => {
    const r = planRollover([{ id: 's1', gradeLevelId: 'g1', name: 'A' }, { id: 's2', gradeLevelId: 'g1', name: 'B' }, { id: 's3', gradeLevelId: 'g2', name: 'A' }], [{ id: 't1', gradeLevelId: 'g1', name: ' a ' }]);
    expect(r.existing).toEqual([{ sourceId: 's1', targetId: 't1' }]);
    expect(r.toCreate.map((s) => s.id)).toEqual(['s2', 's3']);
  });
  it('needs two different years', () => {
    expect(rolloverInputSchema.safeParse({ fromYearId: a, toYearId: a }).success).toBe(false);
    expect(rolloverInputSchema.parse({ fromYearId: a, toYearId: b }).copyTeachers).toBe(true);
  });
});
