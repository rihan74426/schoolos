// Ready-made exam patterns for Bangladeshi schools and madrasas, by class band and subject.
// A pattern is only a skeleton: sections, how many questions, marks each, and "answer any N". The questions stay empty, so
// the marks check keeps blocking submit until a teacher has written them. Marks add up to 100 for every pattern (tested).
// Presets are templates the school confirms and edits, not rules: nothing here is enforced after the paper is created.

// [title, kind, count, marksEach, answerAny, noteForTeacher]. kind '' = examiner-marked line with no questions (count 0).
const RAW = {
  play: { lang: 'bn', sections: [
    ['হরফ বা সংখ্যা লেখো:', 'BOX', 1, 30],
    ['এলোমেলো হরফ সাজিয়ে লেখো:', 'BOX', 1, 30],
    ['শূন্যস্থান পূরণ করো:', 'BOX', 1, 30],
    ['সুন্দর হাতের লেখা', '', 0, 10],
  ] },
  c12: { lang: 'bn', sections: [
    ['শূন্যস্থান পূরণ করো:', 'FILL', 10, 2],
    ['প্রশ্নোত্তর লেখো (যেকোনো ১০টি):', 'SHORT', 12, 4, 10],
    ['শব্দার্থ / মিলিয়ে লেখো / ছোট প্রশ্ন:', 'SHORT', 10, 2],
    ['ছড়া বা কবিতা লেখো (যেকোনো ১টি):', 'SHORT', 2, 10, 1],
    ['সুন্দর হাতের লেখা', '', 0, 10],
  ] },
  c35: { lang: 'bn', sections: [
    ['সঠিক উত্তর লেখো:', 'MCQ', 10, 1],
    ['শূন্যস্থান পূরণ করো:', 'FILL', 10, 1],
    ['সংক্ষেপে উত্তর লেখো (যেকোনো ১০টি):', 'SHORT', 12, 4, 10],
    ['বর্ণনামূলক প্রশ্নের উত্তর লেখো (যেকোনো ৩টি):', 'SHORT', 4, 10, 3],
    ['রচনা / কবিতা / চিঠি (যেকোনো ১টি):', 'SHORT', 2, 10, 1],
  ] },
  c68: { lang: 'bn', sections: [
    ['বহুনির্বাচনি প্রশ্ন (সঠিক উত্তর লেখো):', 'MCQ', 30, 1],
    ['সৃজনশীল প্রশ্ন (যেকোনো ৭টি):', 'CREATIVE', 9, 10, 7],
  ] },
  math: { lang: 'bn', sections: [
    ['সংক্ষিপ্ত প্রশ্ন:', 'SHORT', 10, 1],
    ['ছোট প্রশ্ন সমাধান করো (যেকোনো ১০টি):', 'SHORT', 12, 2, 10],
    ['সমাধান করো (যেকোনো ৬টি):', 'SHORT', 8, 10, 6],
    ['জ্যামিতি (যেকোনো ২টি):', 'SHORT', 3, 5, 2],
  ] },
  arabic: { lang: 'bn', sections: [
    ['শব্দার্থ লেখো:', 'SHORT', 1, 10],
    ['বাংলায় অনুবাদ করো:', 'SHORT', 1, 15],
    ['প্রশ্নোত্তর লেখো (যেকোনো ৪টি):', 'SHORT', 5, 5, 4],
    ['শূন্যস্থান পূরণ করো:', 'FILL', 5, 2],
    ['বাক্য গঠন করো (যেকোনো ৫টি):', 'SHORT', 7, 2, 5],
    ['আরবিতে অনুবাদ করো:', 'SHORT', 1, 15],
    ['নাহু ও সরফ (যেকোনো ৪টি):', 'SHORT', 6, 5, 4],
  ] },
  islamic: { lang: 'bn', sections: [
    ['সঠিক উত্তর লেখো:', 'MCQ', 5, 1],
    ['শূন্যস্থান পূরণ করো:', 'FILL', 6, 1],
    ['সংক্ষেপে উত্তর লেখো (যেকোনো ৩টি):', 'SHORT', 5, 3, 3],
    ['প্রশ্নোত্তর লেখো (যেকোনো ৪টি):', 'SHORT', 6, 10, 4],
    ['হাদিস (মৌখিক)', '', 0, 20],
    ['দোআ (মৌখিক)', '', 0, 20],
  ] },
  arfull: { lang: 'ar', sections: [
    ['اكتب معاني المفردات:', 'SHORT', 1, 10],
    ['ترجم إلى اللغة البنغالية:', 'SHORT', 1, 15],
    ['أجب عن الأسئلة التالية:', 'SHORT', 5, 5, 4],
    ['أكمل الفراغ بكلمة مناسبة:', 'FILL', 5, 2],
    ['كوّن جملة مفيدة:', 'SHORT', 7, 2, 5],
    ['ترجم إلى اللغة العربية:', 'SHORT', 1, 15],
    ['أجب عن الأسئلة النحوية والصرفية:', 'SHORT', 6, 5, 4],
  ] },
  english: { lang: 'en', sections: [
    ['Read the passage and fill in the gaps:', 'FILL', 5, 1],
    ['Write True or False:', 'TRUE_FALSE', 5, 1],
    ['Answer the questions:', 'SHORT', 5, 3],
    ['Write a poem (8 lines):', 'SHORT', 1, 10],
    ['Make sentences (any 5):', 'SHORT', 7, 2, 5],
    ['Write the meanings (any 10):', 'SHORT', 12, 1, 10],
    ['Answer the grammar questions:', 'SHORT', 6, 2],
    ['Translate into Bengali or English (any 5):', 'SHORT', 6, 2, 5],
    ['Write a letter or an application:', 'SHORT', 2, 10, 1],
    ['Write a paragraph:', 'SHORT', 2, 10, 1],
    ['Hand writing', '', 0, 3],
  ] },
};

export const PATTERN_IDS = Object.keys(RAW);

const CQ_PARTS = [1, 2, 3, 4]; // knowledge, comprehension, application, higher order: 10 marks together

function section([title, kind, count, marksEach, answerAny]) {
  if (kind === '') {
    // Examiner-marked line (handwriting, oral hadith): one item worth `marksEach`, nothing for the student to answer.
    return { title: '', kind: 'ORAL', items: [{ text: title, options: [], parts: [], marks: marksEach }] };
  }
  const blank = () => ({
    text: '',
    options: kind === 'MCQ' ? ['', '', '', ''] : [],
    parts: kind === 'CREATIVE' ? CQ_PARTS.map((marks) => ({ text: '', marks })) : [],
  });
  return {
    title, kind, marksEach,
    ...(answerAny != null && answerAny < count ? { answerCount: answerAny } : {}),
    items: Array.from({ length: count }, blank),
  };
}

/** Marks a pattern is worth: "answer any N" counts N questions. */
export function patternMarks(id) {
  const p = RAW[id];
  if (!p) return 0;
  return p.sections.reduce((a, [, kind, count, each, any]) => a + (kind === '' ? each : (any != null && any < count ? any : count) * each), 0);
}

/** The pattern as paper content (without header): language, marks and empty sections. Null for an unknown id. */
export function patternContent(id) {
  const p = RAW[id];
  if (!p) return null;
  return { lang: p.lang, layout: 'WRITTEN', fullMarks: patternMarks(id), showPartMarks: false, sections: p.sections.map(section) };
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';

/**
 * Best pattern for a class and subject name, by their wording (Bangla or English). It is only a suggestion: the person
 * picks the final one. Play, nursery and Nazera classes get the writing-box pattern.
 */
export function suggestPattern(className, subjectName) {
  if (/প্লে|play|নার্সারী|nursery|নাজেরা|kg\b|kindergarten/i.test(String(className ?? ''))) return 'play';
  const cls = String(className ?? '').replace(/[০-৯]/g, (d) => String(BN_DIGITS.indexOf(d)));
  const sub = String(subjectName ?? '').toLowerCase();
  const n = Number((cls.match(/\d+/) ?? [''])[0]);
  const grade = Number.isFinite(n) && n > 0 ? n : null;
  if (/[\u0600-\u06ff]/.test(sub)) return 'arfull';
  if (/আরবি|arabic|কুরআন|quran|qur'an|tajweed|tajwid|তাজবীদ/i.test(sub)) return grade != null && grade >= 3 ? 'arabic' : 'c12';
  if (/আকাইদ|ফিকহ|হাদিস|হাদীস|কালিমা|মাসায়েল|দোআ|islam|fiqh|aqaid|aqeedah|hadith|hadis|kalima|masail|dua\b/i.test(sub)) return 'islamic';
  if (/ইংরেজি|english/i.test(sub)) return grade != null && grade >= 3 ? 'english' : 'c12';
  if (/গণিত|math/i.test(sub)) return grade != null && grade >= 3 ? 'math' : 'c12';
  if (grade == null) return 'c35';
  return grade <= 2 ? 'c12' : grade <= 5 ? 'c35' : 'c68';
}
