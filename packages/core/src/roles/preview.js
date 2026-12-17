import { can } from '../permissions/permissions.js';

// Organisational rank, defined on purpose. It is NOT derived from permissions: fewer permissions do not mean lower rank.
// Equal rank (TEACHER and ACCOUNTS) means neither may preview the other.
export const ROLE_RANK = {
  OWNER: 100, ADMIN: 90, PRINCIPAL: 80, VICE_PRINCIPAL: 70, ACADEMIC_COORDINATOR: 50, TEACHER: 30, ACCOUNTS: 30, GUARDIAN: 0, STUDENT: 0,
};

// Roles that have a real staff workspace today. Guardian has its own portal and student has none, so neither is previewable here.
export const PREVIEW_SUPPORTED = ['ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'];

/** Roles this role may preview: needs `roles:preview`, strictly lower rank, and a supported workspace. */
export function previewableRoles(role) {
  if (!can(role, 'roles:preview') || !(role in ROLE_RANK)) return [];
  return PREVIEW_SUPPORTED.filter((r) => ROLE_RANK[r] < ROLE_RANK[role]);
}

export const canPreview = (role, target) => previewableRoles(role).includes(target);
