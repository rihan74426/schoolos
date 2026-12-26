import { z } from 'zod';

// Exam paper rules: pure, no DB. A paper is built from sections; the arithmetic of marks is checked here, never trusted from a form.
export const PAPER_LANGS = ['bn', 'en', 'ar'];
export const PAPER_LAYOUTS = ['WRITTEN', 'ORAL'];
export const PAPER_STATUSES = ['DRAFT', 'REVIEW', 'APPROVED'];
// MCQ pick one; FILL blanks; TRUE_FALSE; SHORT/LONG written answers; CREATIVE = stem with marked parts (ক খ গ ঘ);
// ORAL = examiner's questions, each with its own marks. BOX = writing boxes for the youngest classes: the text is the
// instruction, `cells` the letters already in the boxes (a blank entry is an empty box) or `boxes` empty ones.
export const QUESTION_KINDS = ['MCQ', 'FILL', 'TRUE_FALSE', 'SHORT', 'LONG', 'CREATIVE', 'ORAL', 'BOX'];
export const NUMBERINGS = ['NUMBER', 'LETTER', 'PAREN', 'BULLET', 'NONE']; // 1) / ক) / (ক) / • / nothing
export const PAGE_SIZES = ['A4', 'A5', 'B5', 'LEGAL'];
export const PAGE_ORIENTATIONS = ['LANDSCAPE', 'PORTRAIT'];
export const PAGE_DEFAULTS = Object.freeze({
  size: 'A4', orientation: 'LANDSCAPE', columns: 2, margin: 22, fontSize: 10.5, mcqPerRow: 0, columnRule: false, infoBox: false,
});

const text = (max = 4000) => z.string().trim().max(max);
const marks = z.number().int().min(0).max(1000);

export const paperItemSchema = z.object({
  text: text(),
  options: z.array(text(500)).max(6).default([]), // MCQ
  correctIndex: z.number().int().min(0).max(5).optional(), // MCQ answer key: never printed
  parts: z.array(z.object({ text: text(2000), marks })).max(8).default([]), // CREATIVE
  marks: marks.optional(), // used when the section has no marksEach (e.g. oral)
  cells: text(200).optional(), // BOX: "A,,C,,E" = five boxes, two empty
  boxes: z.number().int().min(1).max(20).optional(), // BOX: that many empty boxes when `cells` is empty
});

export const paperSectionSchema = z.object({
  heading: text(120).optional(), // centred bold line before the section, e.g. a sub-subject name
  title: text(400), // "Choose the right answer"
  instruction: text(600).optional(),
  passage: text(6000).optional(), // reading text printed under the title
  kind: z.enum(QUESTION_KINDS),
  numbering: z.enum(NUMBERINGS).optional(),
  answerCount: z.number().int().min(1).max(60).optional(), // "answer any N"; absent = answer all
  marksEach: marks.optional(),
  items: z.array(paperItemSchema).max(60).default([]),
});

// How the sheet is printed. Every field has a default equal to the original look, so papers saved before this existed print unchanged.
export const pagePrefsSchema = z.object({
  size: z.enum(PAGE_SIZES).default(PAGE_DEFAULTS.size),
  orientation: z.enum(PAGE_ORIENTATIONS).default(PAGE_DEFAULTS.orientation),
  columns: z.number().int().min(1).max(2).default(PAGE_DEFAULTS.columns),
  margin: z.number().min(10).max(40).default(PAGE_DEFAULTS.margin),
  fontSize: z.number().min(9).max(14).default(PAGE_DEFAULTS.fontSize),
  mcqPerRow: z.union([z.literal(0), z.literal(1), z.literal(2), z.literal(4)]).default(PAGE_DEFAULTS.mcqPerRow), // 0 = fit automatically
  columnRule: z.boolean().default(PAGE_DEFAULTS.columnRule), // thin line between the columns
  infoBox: z.boolean().default(PAGE_DEFAULTS.infoBox), // Name / Roll / Marks line under the header
});

/** Print options with every gap filled and out-of-range values clamped, for content stored before they existed. */
export function pagePrefs(raw) {
  const r = pagePrefsSchema.safeParse(raw && typeof raw === 'object' ? raw : {});
  if (r.success) return r.data;
  return { ...PAGE_DEFAULTS };
}

export const paperContentSchema = z.object({
  lang: z.enum(PAPER_LANGS),
  layout: z.enum(PAPER_LAYOUTS).default('WRITTEN'),
  header: z.object({
    schoolName: text(200),
    examName: text(200),
    className: text(80),
    subjectName: text(120),
  }),
  durationMinutes: z.number().int().min(0).max(600),
  fullMarks: z.number().int().min(1).max(1000),
  showPartMarks: z.boolean().default(false),
  page: pagePrefsSchema.optional(),
  sections: z.array(paperSectionSchema).max(12).default([]),
});

/** Marks one item is worth: its section's marksEach, else its own, else (creative) the sum of its parts. */
export function itemMarks(section, item) {
  if (section.marksEach != null) return section.marksEach;
  if (item.marks != null) return item.marks;
  if (section.kind === 'CREATIVE') return (item.parts ?? []).reduce((a, p) => a + p.marks, 0);
  return 0;
}

/** Total for one section: the answered items only ("any N"), or every item. */
export function sectionTotal(section) {
  const items = section.items ?? [];
  if (section.answerCount != null) {
    // With choice every item must be worth the same, so any N gives the same total.
    return items.length ? section.answerCount * itemMarks(section, items[0]) : 0;
  }
  return items.reduce((a, it) => a + itemMarks(section, it), 0);
}

/**
 * Checks a paper for printing. Returns { total, sections:[{total}], issues:[string], ok }.
 * ok = no issues AND the sections add up to fullMarks.
 */
export function checkPaper(paper) {
  const issues = [];
  const sections = paper.sections ?? [];
  if (!sections.length) issues.push('Add at least one section');
  const totals = sections.map((s, i) => {
    const n = `Section ${i + 1}`;
    const items = s.items ?? [];
    if (!s.title?.trim() && s.kind !== 'ORAL') issues.push(`${n}: add a title`);
    if (!items.length) issues.push(`${n}: add questions`);
    items.forEach((it, j) => {
      const q = `${n}, question ${j + 1}`;
      if (!it.text?.trim()) issues.push(`${q}: text is empty`);
      if (s.kind === 'MCQ') {
        if ((it.options ?? []).length < 2) issues.push(`${q}: needs at least 2 options`);
        else if ((it.options ?? []).some((o) => !o.trim())) issues.push(`${q}: an option is empty`);
        if (it.correctIndex == null || it.correctIndex >= (it.options ?? []).length) issues.push(`${q}: mark the correct option`);
      }
      if (s.kind === 'CREATIVE') {
        if (!(it.parts ?? []).length) issues.push(`${q}: add parts`);
        else if (it.parts.some((p) => !p.text.trim() || p.marks < 1)) issues.push(`${q}: every part needs text and marks`);
      }
    });
    if (s.marksEach == null && items.some((it) => it.marks == null) && s.kind !== 'CREATIVE') issues.push(`${n}: set marks for each question or marks per question`);
    if (s.kind === 'CREATIVE' && s.marksEach != null && items.some((it) => (it.parts ?? []).reduce((a, p) => a + p.marks, 0) !== s.marksEach)) {
      issues.push(`${n}: the parts of every question must add up to ${s.marksEach}`);
    }
    if (s.answerCount != null) {
      if (s.answerCount > items.length) issues.push(`${n}: "answer any ${s.answerCount}" but only ${items.length} questions`);
      if (s.marksEach == null && s.kind !== 'CREATIVE') issues.push(`${n}: a choice needs the same marks for every question`);
      if (s.kind === 'CREATIVE' && new Set(items.map((it) => itemMarks(s, it))).size > 1) issues.push(`${n}: with a choice, every question must be worth the same`);
    }
    return { total: sectionTotal(s) };
  });
  const total = totals.reduce((a, t) => a + t.total, 0);
  if (sections.length && total !== paper.fullMarks) issues.push(`Sections add up to ${total}, full marks is ${paper.fullMarks}`);
  return { total, sections: totals, issues, ok: issues.length === 0 };
}

/** "2 hours 30 minutes" style pieces; the caller localises the words and digits. */
export function splitDuration(minutes) {
  const m = Math.max(0, Math.round(minutes));
  return { hours: Math.floor(m / 60), minutes: m % 60 };
}
