// Creates (or with --reset, rebuilds) ONE synthetic demo school. For dev/preview databases only; never production.
//   MONGODB_URI=... node packages/db/scripts/seed-demo.mjs --yes [--reset] [--owner=user_xxx] [--students=300 --sections=12 --days=20]
// It touches only the institution with slug "demo-madrasa". No Clerk calls are made here.
// --owner=<Clerk user id of YOUR test account> makes that account the demo school's OWNER; it then invites the other test
// roles (principal, teacher, accounts, guardian) from the app. Never use a real person's id.
import mongoose from 'mongoose';
import { connectDb } from '../src/connection.js';
import * as M from '../src/models/index.js';
import { buildDemo } from '../src/demo-data.js';

const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, '').split('='); return [k, v ?? true]; }));
const SLUG = 'demo-madrasa';

if (process.env.NODE_ENV === 'production' || process.env.VERCEL_ENV === 'production') throw new Error('Refusing to seed in production.');
if (!args.yes) throw new Error('Add --yes to confirm you are pointing at a dev or preview database.');
const uri = process.env.MONGODB_URI;
if (!uri) throw new Error('MONGODB_URI missing');
console.log(`Seeding host: ${new URL(uri.replace('mongodb+srv://', 'https://').replace('mongodb://', 'http://')).host}`);

const num = (k, d) => (args[k] === undefined ? d : Number(args[k]));
const today = new Date(Date.now() + 6 * 3600_000).toISOString().slice(0, 10); // Asia/Dhaka calendar day
const data = buildDemo({ today, students: num('students', 300), sections: num('sections', 12), days: num('days', 20) });

await connectDb(uri);
try {
  let inst = await M.Institution.findOne({ slug: SLUG });
  if (inst && !args.reset) { console.log('Demo school already exists. Use --reset to rebuild it.'); process.exit(0); }
  if (inst) {
    // wipe ONLY this school's rows, by institutionId, from every tenant collection
    for (const name of mongoose.modelNames()) {
      const model = mongoose.model(name);
      if (model.schema.path('institutionId')) await model.collection.deleteMany({ institutionId: inst._id });
    }
    await M.Institution.deleteOne({ _id: inst._id });
  }
  inst = await M.Institution.create({ name: 'Demo Madrasa (synthetic data)', slug: SLUG, defaultLocale: 'bn' });
  const institutionId = inst._id;
  const year = await M.AcademicYear.create({ institutionId, name: `${today.slice(0, 4)}`, startsOn: `${today.slice(0, 4)}-01-01`, endsOn: `${today.slice(0, 4)}-12-31`, isCurrent: true, status: 'ACTIVE' });
  const gradeDocs = await M.GradeLevel.insertMany(data.grades.map((name, i) => ({ institutionId, name, sortOrder: i + 1 })));
  const gradeId = new Map(gradeDocs.map((g) => [g.name, g._id]));
  const sectionDocs = await M.Section.insertMany(data.sections.map((s) => ({ institutionId, academicYearId: year._id, gradeLevelId: gradeId.get(s.grade), name: s.name })));
  if (args.owner && args.owner !== true) {
    const owner = await M.Membership.create({ institutionId, clerkUserId: String(args.owner), role: 'OWNER' });
    await M.Staff.create({ institutionId, membershipId: owner._id, fullName: 'Demo Owner', phone: '+8801700000000', designation: 'Owner', profileCompletedAt: new Date() });
  }
  const recorder = await M.Membership.create({ institutionId, clerkUserId: 'demo-seed-recorder', role: 'TEACHER' });
  const studentDocs = await M.Student.insertMany(data.students.map((s) => ({ institutionId, studentNumber: s.number, firstName: s.firstName, lastName: s.lastName, gender: s.gender, dateOfBirth: new Date(`${s.dob}T00:00:00Z`), sectionId: sectionDocs[s.sectionIndex]._id })));
  await M.Enrollment.insertMany(studentDocs.map((st, i) => ({ institutionId, studentId: st._id, sectionId: sectionDocs[data.students[i].sectionIndex]._id, academicYearId: year._id, startsOn: year.startsOn })));
  await M.Guardian.insertMany(data.guardians.map((g) => ({
    institutionId, fullName: g.fullName, phone: g.phone, alertLocale: g.alertLocale,
    consent: g.smsConsent ? { sms: true, source: 'WRITTEN_FORM', recordedAt: new Date() } : { sms: false },
    studentLinks: [{ studentId: studentDocs[g.studentIndex]._id, relationship: g.relationship, isPrimary: true }],
  })));
  const submittedAt = new Date();
  await M.AttendanceSession.insertMany(data.attendance.map((a) => ({
    institutionId, sectionId: sectionDocs[a.sectionIndex]._id, date: a.date, status: 'ACTIVE', recordedByMembershipId: recorder._id, submittedAt,
    entries: a.entries.map((e) => ({ studentId: studentDocs[e.studentIndex]._id, status: e.status })),
  })));
  console.log(`Created "${inst.name}": ${data.grades.length} classes, ${data.sections.length} sections, ${data.students.length} students, ${data.guardians.length} guardians, ${data.attendance.length} attendance registers.`);
} finally {
  await mongoose.disconnect();
}
