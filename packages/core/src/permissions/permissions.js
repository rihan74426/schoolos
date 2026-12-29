// Role → permission matrix. Single source of truth for "who may do what".
// Roles come from Membership.role. Add actions here, never inline role lists in UI/actions.
export const ROLES = ['OWNER', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS', 'GUARDIAN', 'STUDENT'];

const LEADERSHIP = ['OWNER', 'ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL'];

export const permissionMatrix = {
  'policy:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'ACCOUNTS'],
  'policy:write': ['OWNER', 'ADMIN'],
  'settings:write': ['OWNER', 'ADMIN'],
  'student:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'],
  // Everyone else with student:read (teachers) sees only students in sections they are assigned to.
  'student:read-all': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'ACCOUNTS'],
  'student:export': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'], // CSV of students with guardian phones; audited
  'student:write': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'files:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'], // private documents (admission papers, photos); downloads audited
  'files:write': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'attendance:submit': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'],
  // Roles that may take attendance for ANY section; others (TEACHER) need a TeachingAssignment.
  'attendance:report': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'], // CSV per student; teachers only for their own sections; audited
  'attendance:any-section': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'structure:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'],
  'structure:write': [...LEADERSHIP],
  'admissions:write': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'], // enter, shortlist, withdraw, convert
  'admissions:decide': [...LEADERSHIP], // accept or reject
  'hifz:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'], // teachers: only students in sections they are assigned to
  'hifz:write': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'],
  'hifz:any-section': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'papers:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'], // teachers: only papers they wrote
  'papers:write': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'], // teachers: only subjects and classes they are assigned to
  'papers:any-subject': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'papers:approve': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'papers:template': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'], // the school's standard paper structures
  'syllabus:write': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'], // read: structure:read
  // AI drafts: anyone who edits a syllabus may ask for a draft; approving it applies it, so it needs the same rank.
  'ai:use': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  // Remaking one question on a paper the person may already edit. Teachers included: the paper's own write checks still apply.
  'ai:remake': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'],
  'ai:approve': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'timetable:write': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'], // read: structure:read (teachers see only their own classes)
  'teaching:assign': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'staff:invite': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  // Fees: leadership sets the rules (late fee, scholarship cap); accounts records money; coordinators may
  // remit (waive) with a reason. Every change is audited.
  'fees:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'ACCOUNTS'],
  'fees:write': [...LEADERSHIP, 'ACCOUNTS'],
  'fees:configure': [...LEADERSHIP],
  'fees:waive': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'fees:reverse': [...LEADERSHIP],
  // Exams: leadership/coordinators set up and approve; teachers enter marks only for sections+subjects they teach;
  // only leadership publishes. A published result changes only through an approved, versioned correction.
  'exams:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'],
  'exams:write': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'exams:enter': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'],
  'exams:any-section': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'exams:approve': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'exams:publish': [...LEADERSHIP],
  // Guardians reach only their linked children, through /guardian pages; never the admin shell.
  'guardian:read': ['GUARDIAN'],
  'guardian:invite': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  // Tasks: leadership creates, invites, reassigns and sees every task. Staff roles see only offers and work addressed to them.
  'tasks:manage': [...LEADERSHIP],
  'tasks:work': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'],
  'goals:own': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'],
  'goals:assign': ['OWNER', 'ADMIN', 'PRINCIPAL'],
  'plans:set': ['OWNER', 'ADMIN', 'PRINCIPAL'],
  'plans:work': [...LEADERSHIP],
  'departments:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'departments:update': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'departments:set': ['OWNER', 'ADMIN', 'PRINCIPAL'],
  'calendar:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'],
  'calendar:set': ['OWNER', 'ADMIN', 'PRINCIPAL'],
  'campuses:read': [...LEADERSHIP],
  'campuses:set': ['OWNER', 'ADMIN', 'PRINCIPAL'],
  // Preview the workspace of a lower-ranked role (presentation only, never a login as someone else). See roles/preview.js.
  'roles:preview': ['OWNER', 'ADMIN', 'PRINCIPAL'],
  'promotion:manage': ['OWNER', 'ADMIN', 'PRINCIPAL'],
  // Rooms are physical resources (separate from sections). Teachers may look; leadership and coordinators change and inspect.
  'rooms:read': [...LEADERSHIP, 'ACADEMIC_COORDINATOR', 'TEACHER'],
  'rooms:write': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
  'notices:send': [...LEADERSHIP, 'ACADEMIC_COORDINATOR'],
};

export function can(role, action) {
  return Object.hasOwn(permissionMatrix, action) && permissionMatrix[action].includes(role);
}

export function rolesFor(action) {
  if (!Object.hasOwn(permissionMatrix, action)) throw new RangeError(`Unknown action: ${action}`);
  return [...permissionMatrix[action]];
}

// Roles a given role may invite (never equal to or above their own authority).
const invitable = {
  OWNER: ['ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'],
  ADMIN: ['PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'],
  PRINCIPAL: ['VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'],
  VICE_PRINCIPAL: ['ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'],
  ACADEMIC_COORDINATOR: ['TEACHER'],
};
export function invitableRoles(role) {
  return Object.hasOwn(invitable, role) ? [...invitable[role]] : [];
}
// Roles that must complete a staff profile after joining.
export const STAFF_PROFILE_ROLES = ['ADMIN', 'PRINCIPAL', 'VICE_PRINCIPAL', 'ACADEMIC_COORDINATOR', 'TEACHER', 'ACCOUNTS'];
