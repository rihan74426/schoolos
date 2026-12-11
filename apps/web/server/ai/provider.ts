import "server-only";

/** What a provider sees: names of the class, subject and book. Never student, guardian or staff data. */
export type SyllabusPrompt = { className: string; subjectName: string; bookTitle?: string; chapterCount: number; language: "en" | "bn" | "ar"; note?: string };
export type ProviderResult = { raw: unknown; model: string; costMicros: number };
export interface AiProvider {
  name: string;
  draftSyllabus(p: SyllabusPrompt): Promise<ProviderResult>;
}

/** Deterministic stand-in so the whole pipeline is testable with no key and no cost. */
export const fakeProvider: AiProvider = {
  name: "FAKE",
  async draftSyllabus(p) {
    const chapters = Array.from({ length: p.chapterCount }, (_, i) => ({ title: `${p.subjectName} unit ${i + 1}${p.bookTitle ? ` (${p.bookTitle})` : ""}`, periods: 6 }));
    return { raw: { chapters }, model: "fake-1", costMicros: 0 };
  },
};

const fakeAllowed = () => process.env.NODE_ENV !== "production" || process.env.ALLOW_FAKE_AI === "true";

/** A real provider is chosen later. Until then production refuses, like the FAKE SMS adapter. */
export function getProvider(): AiProvider | null {
  return fakeAllowed() ? fakeProvider : null;
}

/** Platform cost guard per school per month. Override with AI_MONTHLY_REQUEST_LIMIT. */
export function monthlyRequestLimit(): number {
  const n = Number(process.env.AI_MONTHLY_REQUEST_LIMIT);
  return Number.isInteger(n) && n >= 0 ? n : 50;
}
