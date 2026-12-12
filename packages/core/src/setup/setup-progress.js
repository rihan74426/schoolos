// Pure: turns record counts into the setup journey. Progress comes from saved data, never from clicks.
// Optional phases never block daily use: `next` is always the first unfinished REQUIRED phase.
export const setupStepDefs = [
  { key: 'institution', phase: 1, required: false, title: 'Your institution', description: 'Add your logo so every page and printout carries your school mark.', why: 'Printouts, report cards and notices use it.', href: '/admin/settings/branding#branding' },
  { key: 'academic-year', phase: 2, required: true, title: 'Academic year', description: 'Set the dates and mark the current session.', why: 'Classes, attendance and fees all belong to a year.', href: '/admin/settings/academics#years' },
  { key: 'structure', phase: 3, required: true, title: 'Classes and sections', description: 'Create the class structure for the session.', why: 'Students are placed in sections.', href: '/admin/settings/academics#classes' },
  { key: 'subjects', phase: 3, required: true, title: 'Subjects for each class', description: 'Add subjects and link them to classes.', why: 'Exams, syllabus and question papers need them.', href: '/admin/settings/academics#subjects' },
  { key: 'team', phase: 4, required: false, title: 'Your team', description: 'Invite teachers and staff and assign them to classes.', why: 'Teachers take attendance and enter marks for their own classes.', href: '/admin/settings/team#staff' },
  { key: 'students', phase: 5, required: true, title: 'Students and guardians', description: 'Import or create student records.', why: 'Guardians then see attendance, results and notices.', href: '/admin/students' },
  { key: 'attendance', phase: 6, required: true, title: 'Ready for the school day', description: 'Record the first class register.', why: 'It proves the school day works from start to finish.', href: '/admin/academics/attendance' },
];

export function setupProgress(counts) {
  const done = {
    institution: (counts.logos ?? 0) > 0,
    'academic-year': (counts.currentYears ?? 0) > 0,
    structure: (counts.gradeLevels ?? 0) > 0 && (counts.sections ?? 0) > 0,
    subjects: (counts.classSubjects ?? 0) > 0,
    team: (counts.staff ?? 0) > 0,
    students: (counts.students ?? 0) > 0,
    attendance: (counts.attendanceSessions ?? 0) > 0,
  };
  const steps = setupStepDefs.map((step) => ({ ...step, done: done[step.key] }));
  const required = steps.filter((s) => s.required);
  const completed = steps.filter((s) => s.done).length;
  const next = required.find((s) => !s.done) ?? null;
  return { steps, completed, total: steps.length, requiredDone: required.filter((s) => s.done).length, requiredTotal: required.length, next };
}
