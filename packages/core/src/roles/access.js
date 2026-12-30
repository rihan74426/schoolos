import { permissionMatrix, ROLES } from '../permissions/permissions.js';
import { invitableRoles } from '../permissions/permissions.js';

// Plain-language labels for every key of `permissionMatrix`, grouped by area. The public "who can do what" page is built
// from this and the real matrix, so it never says something the app does not do. A test fails if a key has no label here.
export const ACCESS_AREAS = [
  { id: 'school', title: 'School setup and rules', actions: [
    ['policy:read', 'See the school rules (attendance, fees, grading)'], ['policy:write', 'Change the school rules'], ['settings:write', 'Change school settings'],
    ['structure:read', 'See classes, sections, subjects and timetable'], ['structure:write', 'Change classes, sections and subjects'], ['timetable:write', 'Build and edit the timetable'],
    ['rooms:read', 'See rooms'], ['rooms:write', 'Add and change rooms'],
  ] },
  { id: 'people', title: 'Students, guardians and staff', actions: [
    ['student:read', 'See students'], ['student:read-all', 'See every student, not only their own sections'], ['student:write', 'Add and edit students'], ['student:export', 'Export the student list'],
    ['files:read', 'Open private documents and photos'], ['files:write', 'Upload private documents and photos'],
    ['admissions:write', 'Enter and shortlist admission applications'], ['admissions:decide', 'Accept or reject an admission'],
    ['staff:invite', 'Invite staff'], ['teaching:assign', 'Assign teachers to sections and subjects'], ['guardian:invite', 'Invite guardians'], ['guardian:read', 'See their own children (guardian portal)'],
    ['promotion:manage', 'Promote students at year end'], ['roles:preview', 'Preview a lower role\'s workspace'],
  ] },
  { id: 'attendance', title: 'Attendance and hifz', actions: [
    ['attendance:submit', 'Take attendance'], ['attendance:any-section', 'Take attendance for any section'], ['attendance:report', 'Download attendance reports'],
    ['hifz:read', 'See hifz progress'], ['hifz:write', 'Record hifz progress'], ['hifz:any-section', 'Record hifz for any section'],
  ] },
  { id: 'exams', title: 'Exams, papers and results', actions: [
    ['exams:read', 'See exams'], ['exams:write', 'Create and schedule exams'], ['exams:enter', 'Enter marks'], ['exams:any-section', 'Enter marks for any section'], ['exams:approve', 'Approve marks'], ['exams:publish', 'Publish results'],
    ['papers:read', 'See question papers'], ['papers:write', 'Write question papers'], ['papers:any-subject', 'Write papers for any subject'], ['papers:approve', 'Approve question papers'], ['papers:template', 'Set the standard paper structures'],
    ['syllabus:write', 'Plan the syllabus'], ['ai:use', 'Ask for AI drafts'], ['ai:remake', 'Remake one question with AI'], ['ai:approve', 'Approve AI drafts'],
  ] },
  { id: 'fees', title: 'Fees', actions: [
    ['fees:read', 'See fees and dues'], ['fees:write', 'Record payments'], ['fees:configure', 'Set fee rules and plans'], ['fees:waive', 'Waive a fee with a reason'], ['fees:reverse', 'Reverse a payment with a reason'],
  ] },
  { id: 'planning', title: 'Goals, plans and growth', actions: [
    ['tasks:manage', 'Create and assign tasks for everyone'], ['tasks:work', 'Work on tasks given to them'],
    ['goals:own', 'Keep their own weekly goals'], ['goals:assign', 'Set goals for others'],
    ['plans:set', 'Set yearly goals and monthly plans'], ['plans:work', 'Work on plans pushed to the board'],
    ['departments:read', 'See departments and progress'], ['departments:update', 'Record department progress'], ['departments:set', 'Set department academic goals'],
    ['calendar:read', 'See the school holidays'], ['calendar:set', 'Add and remove school holidays'],
    ['campuses:read', 'See campuses and the expansion plan'], ['campuses:set', 'Manage campuses and the expansion plan'],
  ] },
  { id: 'messages', title: 'Messages', actions: [['notices:send', 'Send notices to guardians']] },
];

export const ROLE_INFO = {
  OWNER: { title: 'Owner / Founder', summary: 'Sets direction for the whole school and holds every power below.', limits: ['Cannot see another school\'s data', 'Published results and payments change only by a recorded correction with a reason'] },
  ADMIN: { title: 'Admin', summary: 'Runs the school day to day, invited by the owner.', limits: ['Cannot invite another admin', 'Cannot see another school\'s data'] },
  PRINCIPAL: { title: 'Principal', summary: 'Leads academics and staff; can set goals, plans and campuses.', limits: ['Cannot change school rules or settings', 'Cannot invite an admin or principal'] },
  VICE_PRINCIPAL: { title: 'Vice principal', summary: 'Works on the plans the founder or principal push to the board and assigns work to teachers.', limits: ['Sees only plans pushed to them, never the yearly goals', 'Cannot set yearly goals, department goals or campuses', 'Cannot invite another vice principal or above'] },
  ACADEMIC_COORDINATOR: { title: 'Academic coordinator', summary: 'Keeps classes, exams, papers and syllabus in order.', limits: ['No fee changes except waiving with a reason', 'Cannot publish results', 'Can invite teachers only'] },
  TEACHER: { title: 'Teacher', summary: 'Takes attendance, records hifz, enters marks and writes papers.', limits: ['Only for sections and subjects they are assigned to', 'Sees only their own students and papers', 'Cannot publish results or change fees'] },
  ACCOUNTS: { title: 'Accounts', summary: 'Records fee payments and sees dues.', limits: ['No access to marks, papers or hifz', 'Cannot waive or reverse fees'] },
  GUARDIAN: { title: 'Guardian', summary: 'Follows their own children through the guardian portal.', limits: ['Sees only their own linked children', 'Never enters the staff area'] },
  STUDENT: { title: 'Student', summary: 'Has no login in the pilot.', limits: ['No workspace yet'] },
};

/** Keys of the matrix that have no label above. Should always be empty. */
export function uncoveredPermissions() {
  const labelled = new Set(ACCESS_AREAS.flatMap((a) => a.actions.map(([k]) => k)));
  return Object.keys(permissionMatrix).filter((k) => !labelled.has(k));
}

/** Labels that point at a key the matrix no longer has. Should always be empty. */
export function staleLabels() {
  return ACCESS_AREAS.flatMap((a) => a.actions.map(([k]) => k)).filter((k) => !Object.hasOwn(permissionMatrix, k));
}

/** What one role may and may not do, area by area, straight from the matrix. */
export function roleAccess(role) {
  const info = ROLE_INFO[role];
  return {
    role, ...info,
    invites: invitableRoles(role),
    areas: ACCESS_AREAS.map((a) => ({
      id: a.id, title: a.title,
      can: a.actions.filter(([k]) => permissionMatrix[k]?.includes(role)).map(([, label]) => label),
      cannot: a.actions.filter(([k]) => !permissionMatrix[k]?.includes(role)).map(([, label]) => label),
    })),
  };
}

/** Grid for the public page: one row per action, one column per role. */
export function accessGrid(roles = ROLES) {
  return ACCESS_AREAS.map((a) => ({ id: a.id, title: a.title, rows: a.actions.map(([k, label]) => ({ label, allowed: roles.map((r) => !!permissionMatrix[k]?.includes(r)) })) }));
}
