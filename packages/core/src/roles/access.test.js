import { describe, expect, it } from 'vitest';
import { ROLES } from '../permissions/permissions.js';
import { ACCESS_AREAS, ROLE_INFO, accessGrid, roleAccess, staleLabels, uncoveredPermissions } from './access.js';

describe('access documentation', () => {
  it('labels every permission and none that is gone', () => {
    expect(uncoveredPermissions()).toEqual([]);
    expect(staleLabels()).toEqual([]);
  });
  it('has no duplicate label keys and info for every role', () => {
    const keys = ACCESS_AREAS.flatMap((a) => a.actions.map(([k]) => k));
    expect(new Set(keys).size).toBe(keys.length);
    for (const r of ROLES) expect(ROLE_INFO[r]?.title).toBeTruthy();
  });
  it('a teacher cannot publish results; the owner can', () => {
    const teacher = roleAccess('TEACHER').areas.find((a) => a.id === 'exams');
    expect(teacher.cannot).toContain('Publish results');
    expect(teacher.can).toContain('Enter marks');
    expect(roleAccess('OWNER').areas.flatMap((a) => a.cannot)).toEqual(['See their own children (guardian portal)']);
  });
  it('vice principal sees campuses but cannot manage them', () => {
    const p = roleAccess('VICE_PRINCIPAL').areas.find((a) => a.id === 'planning');
    expect(p.can).toContain('See campuses and the expansion plan');
    expect(p.cannot).toContain('Manage campuses and the expansion plan');
  });
  it('grid has one column per role', () => {
    for (const g of accessGrid()) for (const r of g.rows) expect(r.allowed).toHaveLength(ROLES.length);
  });
});
