// Deterministic SYNTHETIC school data for demos and QA. Every name is made up, every phone is in the reserved 0170000xxxx
// block, so nothing here can belong to a real child or family. Pure: no database (see scripts/seed-demo.mjs).

const FIRST_M = ['Abdullah', 'Ibrahim', 'Yusuf', 'Hamza', 'Bilal', 'Zayd', 'Omar', 'Tariq', 'Rafi', 'Nabil', 'Sami', 'Farhan', 'Imran', 'Adnan', 'Rayhan'];
const FIRST_F = ['Aisha', 'Fatima', 'Maryam', 'Khadija', 'Zainab', 'Hafsa', 'Sumaiya', 'Amina', 'Ruqayya', 'Nusrat', 'Tasnim', 'Safiya', 'Jannat', 'Mim', 'Rumana'];
const LAST = ['Rahman', 'Hossain', 'Ahmed', 'Islam', 'Khan', 'Uddin', 'Chowdhury', 'Karim', 'Mia', 'Sarker', 'Akter', 'Begum'];
const GRADES = ['Class 1', 'Class 2', 'Class 3', 'Class 4', 'Class 5', 'Class 6'];

/** Small seeded PRNG (mulberry32) so the same seed always gives the same school. */
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const pad = (n) => String(n).padStart(2, '0');
const dayString = (d) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;

/** The last `count` school days up to `today` (a YYYY-MM-DD string), skipping the given weekdays (0=Sun..6=Sat). Oldest first. */
export function schoolDays(today, count, weekend = [5, 6]) {
  const out = [];
  const d = new Date(`${today}T00:00:00Z`);
  while (out.length < count) {
    if (!weekend.includes(d.getUTCDay())) out.push(dayString(d));
    d.setUTCDate(d.getUTCDate() - 1);
  }
  return out.reverse();
}

export function buildDemo({ students = 300, sections = 12, days = 20, today, seed = 1 } = {}) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(today ?? '')) throw new Error('today must be YYYY-MM-DD');
  if (students < 1 || students > 2000 || sections < 1 || sections > 60 || days < 0 || days > 200) throw new Error('size out of range');
  const rand = rng(seed);
  const pick = (list) => list[Math.floor(rand() * list.length)];
  const grades = GRADES.slice(0, Math.min(GRADES.length, sections));
  const sectionList = [];
  for (let i = 0; i < sections; i++) sectionList.push({ grade: grades[i % grades.length], name: String.fromCharCode(65 + Math.floor(i / grades.length)) });
  const studentList = [];
  const guardians = [];
  for (let i = 0; i < students; i++) {
    const female = rand() < 0.5;
    const first = pick(female ? FIRST_F : FIRST_M);
    const last = pick(LAST);
    studentList.push({ number: `D${String(i + 1).padStart(4, '0')}`, firstName: first, lastName: last, gender: female ? 'FEMALE' : 'MALE', sectionIndex: i % sections, dob: `${2012 + Math.floor(rand() * 3)}-${pad(1 + Math.floor(rand() * 12))}-${pad(1 + Math.floor(rand() * 28))}` });
    // one guardian per student, each with its own reserved phone
    guardians.push({ studentIndex: i, fullName: `${pick(FIRST_M)} ${last}`, phone: `0170000${String(i).padStart(4, '0')}`, relationship: rand() < 0.7 ? 'Father' : 'Mother', smsConsent: rand() < 0.6, alertLocale: rand() < 0.15 ? 'en' : rand() < 0.5 ? 'bn' : undefined });
  }
  const dates = schoolDays(today, days);
  const attendance = [];
  for (let s = 0; s < sections; s++) {
    const members = studentList.map((st, i) => ({ st, i })).filter(({ st }) => st.sectionIndex === s);
    for (const date of dates) {
      attendance.push({ sectionIndex: s, date, entries: members.map(({ i }) => { const r = rand(); return { studentIndex: i, status: r < 0.92 ? 'PRESENT' : r < 0.95 ? 'LATE' : r < 0.99 ? 'ABSENT' : 'EXCUSED' }; }) });
    }
  }
  return { grades, sections: sectionList, students: studentList, guardians, attendance };
}
