import { describe, expect, it } from 'vitest';
import { ROLES, can } from '../permissions/permissions.js';
import { canPreview, previewableRoles } from './preview.js';

describe('role preview', () => {
  it('owner sees every supported lower role; admin and principal see fewer', () => {
    expect(previewableRoles('OWNER')).toEqual(['ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS']);
    expect(previewableRoles('ADMIN')).not.toContain('ADMIN');
    expect(previewableRoles('ADMIN')).toContain('TEACHER');
    expect(previewableRoles('PRINCIPAL')).not.toContain('ADMIN');
    expect(previewableRoles('PRINCIPAL')).toContain('ACCOUNTS');
  });
  it('nobody previews their own or a higher role', () => {
    for (const r of ROLES) for (const t of previewableRoles(r)) expect(t).not.toBe(r);
    expect(canPreview('ADMIN', 'OWNER')).toBe(false);
    expect(canPreview('PRINCIPAL', 'ADMIN')).toBe(false);
  });
  it('roles without roles:preview get nothing, whatever their other permissions', () => {
    for (const r of ROLES.filter((x) => !can(x, 'roles:preview'))) expect(previewableRoles(r)).toEqual([]);
    expect(previewableRoles('VICE_PRINCIPAL')).toEqual([]);
    expect(previewableRoles('GUARDIAN')).toEqual([]);
  });
  it('guardian and student are never previewable; unknown roles are refused', () => {
    expect(canPreview('OWNER', 'GUARDIAN')).toBe(false);
    expect(canPreview('OWNER', 'STUDENT')).toBe(false);
    expect(canPreview('OWNER', 'HACKER')).toBe(false);
    expect(canPreview('HACKER', 'TEACHER')).toBe(false);
  });
});
