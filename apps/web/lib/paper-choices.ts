export type PaperChoices = {
  levels: Array<{ id: string; name: string }>;
  subjects: Array<{ id: string; name: string; levelIds: string[] | null }>;
};

/** A null scope means this role may write for any class. No class means no subject choices. */
export function subjectsForLevel(choices: PaperChoices, levelId: string) {
  if (!choices.levels.some((l) => l.id === levelId)) return [];
  return choices.subjects.filter((s) => s.levelIds === null || s.levelIds.includes(levelId));
}

/** Keep a valid selection, otherwise preselect only an unambiguous choice. */
export function choosePaperScope(choices: PaperChoices, levelId = "", subjectId = "") {
  const level = choices.levels.some((l) => l.id === levelId) ? levelId : choices.levels.length === 1 ? choices.levels[0].id : "";
  const subjects = subjectsForLevel(choices, level);
  const subject = subjects.some((s) => s.id === subjectId) ? subjectId : subjects.length === 1 ? subjects[0].id : "";
  return { level, subject };
}
