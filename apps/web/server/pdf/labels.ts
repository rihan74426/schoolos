// Document labels. Bangla wording should be reviewed by a school before real use; other locales fall back to English.
export type Labels = typeof EN;
const EN = {
  admitCard: "Admit Card", routine: "Exam Routine", exam: "Examination", name: "Name", roll: "Roll", class: "Class", section: "Section",
  classRoutine: "Class Routine", teacherRoutine: "Teacher Routine", period: "Period", teacher: "Teacher",
  weekly: "Weekly Class Routine", classColon: "Class:", teachersRoutine: "Teachers' Class Routine", teacherName: "Teacher", effectFrom: "Effect from", departmentRoutine: "Department Routine", dayWord: "Day", general: "General",
  shortDays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  subject: "Subject", date: "Date", day: "Day", fullMarks: "Full marks", tba: "To be announced", allSections: "All",
  studentName: "Student's Name", rollNo: "Roll no", examDate: "Exam date", time: "Time", room: "Room", seat: "Seat", serial: "Serial", reissue: "Reissue",
  classTeacher: "Class teacher", principal: "Principal", arrangements: "Arrangements", kinds: { FRONT_ROW: "Front row", EXTRA_TIME: "Extra time", SCRIBE: "Scribe", NEAR_DOOR: "Near the door" } as Record<string, string>,
  notes: "Bring this card to every paper.",
  days: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
};
const BN: Labels = {
  admitCard: "প্রবেশপত্র", routine: "পরীক্ষার রুটিন", exam: "পরীক্ষা", name: "নাম", roll: "রোল", class: "শ্রেণি", section: "শাখা",
  classRoutine: "শ্রেণি রুটিন", teacherRoutine: "শিক্ষকের রুটিন", period: "পিরিয়ড", teacher: "শিক্ষক",
  weekly: "সাপ্তাহিক ক্লাস রুটিন", classColon: "শ্রেণিঃ", teachersRoutine: "শিক্ষকদের ক্লাস রুটিন", teacherName: "শিক্ষকদের নাম", effectFrom: "Effect from", departmentRoutine: "বিভাগ রুটিন", dayWord: "বার", general: "সাধারণ",
  shortDays: ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "শনি"],
  subject: "বিষয়", date: "তারিখ", day: "বার", fullMarks: "পূর্ণমান", tba: "পরে জানানো হবে", allSections: "সকল",
  studentName: "শিক্ষার্থীর নাম", rollNo: "রোল নং", examDate: "পরীক্ষার তারিখ", time: "সময়", room: "কক্ষ", seat: "আসন", serial: "ক্রমিক", reissue: "পুনঃমুদ্রণ",
  classTeacher: "শ্রেণি শিক্ষক", principal: "প্রধান শিক্ষক", arrangements: "বিশেষ ব্যবস্থা", kinds: { FRONT_ROW: "সামনের সারি", EXTRA_TIME: "অতিরিক্ত সময়", SCRIBE: "লেখক সহায়তা", NEAR_DOOR: "দরজার কাছে" },
  notes: "প্রতিটি পরীক্ষায় এই কার্ড সঙ্গে আনতে হবে।",
  days: ["রবিবার", "সোমবার", "মঙ্গলবার", "বুধবার", "বৃহস্পতিবার", "শুক্রবার", "শনিবার"],
};
export const labelsFor = (locale?: string): Labels => (locale === "bn" ? BN : EN);
export const weekdayOf = (date: string, l: Labels) => l.days[new Date(`${date}T00:00:00Z`).getUTCDay()];

const BN_DIGITS = "০১২৩৪৫৬৭৮৯";
/** Digits in the document language (Bangla digits for bn, as printed on school routines). */
export const num = (n: number | string, l: Labels) => (l === BN ? String(n).replace(/\d/g, (d) => BN_DIGITS[Number(d)]) : String(n));
const BN_ORD = ["", "১ম", "২য়", "৩য়", "৪র্থ", "৫ম", "৬ষ্ঠ", "৭ম", "৮ম", "৯ম", "১০ম"];
/** 1st/2nd/3rd, or ১ম/২য়/৩য়/৪র্থ/৫ম/৬ষ্ঠ… in Bangla. */
export function ordinal(n: number, l: Labels): string {
  if (l === BN) return BN_ORD[n] ?? `${num(n, l)}তম`;
  const t = n % 100;
  return `${n}${t >= 11 && t <= 13 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th"}`;
}
/** School days in print order: the week starts on Saturday, as on Bangladeshi routines. */
export const weekOrder = (weekdays: number[]) => [6, 0, 1, 2, 3, 4, 5].filter((d) => weekdays.includes(d));
/** YYYY-MM-DD -> dd/mm/yy, or "" when absent or malformed. */
export function effectDate(iso?: string): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1].slice(2)}` : "";
}
