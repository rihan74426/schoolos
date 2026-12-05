// Document labels. Bangla wording should be reviewed by a school before real use; other locales fall back to English.
export type Labels = typeof EN;
const EN = {
  admitCard: "Admit Card", routine: "Exam Routine", exam: "Examination", name: "Name", roll: "Roll", class: "Class", section: "Section",
  classRoutine: "Class Routine", teacherRoutine: "Teacher Routine", period: "Period", teacher: "Teacher",
  subject: "Subject", date: "Date", day: "Day", fullMarks: "Full marks", tba: "To be announced", allSections: "All",
  classTeacher: "Class teacher", principal: "Principal", notes: "Bring this card to every paper.",
  days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const BN: Labels = {
  admitCard: "প্রবেশপত্র", routine: "পরীক্ষার রুটিন", exam: "পরীক্ষা", name: "নাম", roll: "রোল", class: "শ্রেণি", section: "শাখা",
  classRoutine: "শ্রেণি রুটিন", teacherRoutine: "শিক্ষকের রুটিন", period: "ঘণ্টা", teacher: "শিক্ষক",
  subject: "বিষয়", date: "তারিখ", day: "বার", fullMarks: "পূর্ণমান", tba: "পরে জানানো হবে", allSections: "সকল",
  classTeacher: "শ্রেণি শিক্ষক", principal: "প্রধান শিক্ষক", notes: "প্রতিটি পরীক্ষায় এই কার্ড সঙ্গে আনতে হবে।",
  days: ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"],
};
export const labelsFor = (locale?: string): Labels => (locale === "bn" ? BN : EN);
export const weekdayOf = (date: string, l: Labels) => l.days[new Date(`${date}T00:00:00Z`).getUTCDay()];
