import "server-only";

/** What a provider sees: names of the class, subject and book. Never student, guardian or staff data. */
export type SyllabusPrompt = { className: string; subjectName: string; bookTitle?: string; chapterCount: number; language: "en" | "bn" | "ar"; note?: string };
export type ProviderResult = { raw: unknown; model: string; costMicros: number };
/** One question to rewrite. Unreleased exam content: only providers that keep nothing may receive it. */
export type RemakePrompt = { kind: string; mode: string; lang: "en" | "bn" | "ar"; text: string; options: string[]; parts: string[]; note?: string };
export interface AiProvider {
  name: string;
  /** True only when the provider contract says prompts are not stored or used for training. Required for exam content. */
  zeroRetention: boolean;
  draftSyllabus(p: SyllabusPrompt): Promise<ProviderResult>;
  remakeItem(p: RemakePrompt): Promise<ProviderResult>;
}

/** Deterministic stand-in so the whole pipeline is testable with no key and no cost. */
export const fakeProvider: AiProvider = {
  name: "FAKE",
  zeroRetention: true, // nothing leaves the server
  async draftSyllabus(p) {
    const chapters = Array.from({ length: p.chapterCount }, (_, i) => ({ title: `${p.subjectName} unit ${i + 1}${p.bookTitle ? ` (${p.bookTitle})` : ""}`, periods: 6 }));
    return { raw: { chapters }, model: "fake-1", costMicros: 0 };
  },
  async remakeItem(p) {
    // Deterministic: NEW_NUMBERS bumps every whole number by one, other modes add a visible marker so tests can tell it changed.
    const bump = (s: string) => (p.mode === "NEW_NUMBERS" ? s.replace(/\d+/g, (n) => String(Number(n) + 1)) : `${s} (${p.mode.toLowerCase()})`);
    return { raw: { text: bump(p.text), options: p.options, parts: p.parts.map((t) => ({ text: bump(t) })), ...(p.options.length ? { correctIndex: 0 } : {}) }, model: "fake-1", costMicros: 0 };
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
