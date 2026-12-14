// The first-visit tour for staff roles. Pure data and filtering: no student, fee or message data, ever.
// Bump TOUR_VERSION when stops change; a returning user is never interrupted by a new version, only offered a replay.
export const TOUR_VERSION = 1;

const STOPS = [
  { id: 'home', title: 'Home: your daily overview', body: 'Pending work and today\'s activity appear here. What you see depends on your role.' },
  { id: 'people', title: 'People: everyone in your school', body: 'Students, guardians and admissions live here. Search by name or number to find someone.' },
  { id: 'academic', title: 'Academic: teaching and learning', body: 'Classes, attendance, timetable, syllabus, exams and question papers. A class has sections, and each belongs to one academic year.' },
  { id: 'finance', title: 'Finance: fees and collections', body: 'Fee plans, balances and payments are kept here. Payments are never edited silently: corrections leave a record.' },
  { id: 'communication', title: 'Communication: keep everyone informed', body: 'Notices and SMS to guardians. Sending is a real action, so you always review a message before it goes out.' },
  { id: 'institution', title: 'Institution: your school\'s setup', body: 'Logo, classes and subjects, team access and school rules. These are school settings, not personal preferences.' },
  { id: 'help', title: 'Help: find your way back', body: 'Use Help any time to replay this tour. Setup progress is on the Home screen.' },
];

// A short role-specific line added to a stop. Only roles that actually have the area see its stop.
const ROLE_NOTES = {
  TEACHER: { academic: 'You see the classes you are assigned to: take attendance, enter marks and prepare question papers.' },
  ACCOUNTS: { finance: 'Collect payments, check balances and follow up on dues.' },
  OWNER: { institution: 'As owner you also control staff access and school rules.' },
  ADMIN: { institution: 'You can manage staff access and school rules.' },
};

/**
 * Stops for one role. `availableAreas` are the work areas that role can open (from the same navigation list),
 * so the tour never points at something the person cannot use.
 */
export function tourStops(role, availableAreas) {
  const have = new Set(availableAreas);
  return STOPS.filter((s) => s.id === 'home' || s.id === 'help' || have.has(s.id)).map((s) => {
    const note = ROLE_NOTES[role]?.[s.id];
    // `body` is the English text with the role line joined; `note` lets the web app translate the two parts separately.
    return note ? { ...s, body: `${s.body} ${note}`, note } : s;
  });
}

export const TOUR_STATUSES = ['IN_PROGRESS', 'COMPLETED', 'SKIPPED'];
