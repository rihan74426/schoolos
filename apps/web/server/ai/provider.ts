import "server-only";
import { createProvider, loadProviderConfigs } from "./providers";

/** What a provider sees: names of the class, subject and book. Never student, guardian or staff data. */
export type SyllabusPrompt = { className: string; subjectName: string; bookTitle?: string; chapterCount: number; language: "en" | "bn" | "ar"; note?: string };
/** `provider` is who actually answered; `failed` lists earlier providers that were skipped, as "name:reason" (no text from them). */
export type ProviderResult = { raw: unknown; model: string; costMicros: number; provider?: string; failed?: string[] };
/** Optional check on the answer. A provider answer that fails it is treated like a failure and the next provider is tried. */
export type Accept = (raw: unknown) => boolean;
/** One question to rewrite. Unreleased exam content: only providers that keep nothing may receive it. */
export type RemakePrompt = { kind: string; mode: string; lang: "en" | "bn" | "ar"; text: string; options: string[]; parts: string[]; note?: string };
export interface AiProvider {
  name: string;
  /** True only when the provider contract says prompts are not stored or used for training. Required for exam content. */
  zeroRetention: boolean;
  draftSyllabus(p: SyllabusPrompt, accept?: Accept): Promise<ProviderResult>;
  remakeItem(p: RemakePrompt, accept?: Accept): Promise<ProviderResult>;
  /** The members of this provider that may receive exam content (zero retention only), or null when there are none. */
  examOnly?(): AiProvider | null;
}

/** Tries providers in order. Falls back on any failure or an answer `accept` refuses; throws only when all have failed. */
export function fallbackProvider(list: AiProvider[]): AiProvider {
  const attempt = async (call: (p: AiProvider) => Promise<ProviderResult>, accept?: Accept): Promise<ProviderResult> => {
    const failed: string[] = [];
    for (const p of list) {
      try {
        const r = await call(p);
        if (accept && !accept(r.raw)) { failed.push(`${p.name}:unusable`); continue; }
        return { ...r, provider: p.name, ...(failed.length ? { failed } : {}) };
      } catch (e) {
        failed.push(`${p.name}:${(e as { code?: string })?.code ?? "error"}`);
      }
    }
    throw Object.assign(new Error("all providers failed"), { failed });
  };
  return {
    name: list.map((p) => p.name).join(">"),
    zeroRetention: list.length > 0 && list.every((p) => p.zeroRetention),
    draftSyllabus: (p, accept) => attempt((x) => x.draftSyllabus(p), accept),
    remakeItem: (p, accept) => attempt((x) => x.remakeItem(p, accept), accept),
    examOnly: () => { const ok = list.filter((p) => p.zeroRetention); return ok.length ? fallbackProvider(ok) : null; },
  };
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

/**
 * Configured providers in order (see `loadProviderConfigs`), with fallback between them.
 * With none configured, the FAKE provider runs outside production, and production returns null (like the FAKE SMS adapter).
 */
export function getProvider(): AiProvider | null {
  const real = loadProviderConfigs().map((c) => createProvider(c));
  if (real.length) return fallbackProvider(real);
  return fakeAllowed() ? fakeProvider : null;
}

/** Platform cost guard per school per month. Override with AI_MONTHLY_REQUEST_LIMIT. */
export function monthlyRequestLimit(): number {
  const n = Number(process.env.AI_MONTHLY_REQUEST_LIMIT);
  return Number.isInteger(n) && n >= 0 ? n : 50;
}
