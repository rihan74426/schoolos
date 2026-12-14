import "server-only";
import type { AiProvider, ProviderResult, RemakePrompt, SyllabusPrompt } from "./provider";
import { parseJsonLoose, remakeChat, syllabusChat, type Chat } from "./prompts";

/** A failure with a short code only. Provider bodies can echo the prompt, so they are never kept or logged. */
export class ProviderError extends Error {
  constructor(public code: string) { super(code); }
}

export type ProviderConfig = { kind: "openrouter" | "gemini" | "compat"; name: string; apiKey: string; model: string; baseUrl?: string; zeroRetention: boolean };
type Fetch = typeof fetch;
const TIMEOUT_MS = 25_000;
const MAX_TOKENS = 2000;

async function post(fetchImpl: Fetch, url: string, headers: Record<string, string>, body: unknown): Promise<unknown> {
  let res: Response;
  try {
    res = await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body), signal: AbortSignal.timeout(TIMEOUT_MS) });
  } catch (e) {
    throw new ProviderError((e as Error)?.name === "TimeoutError" ? "timeout" : "network");
  }
  if (!res.ok) throw new ProviderError(`http_${res.status}`);
  try { return await res.json(); } catch { throw new ProviderError("bad_response"); }
}

const asObject = (text: unknown): unknown => {
  if (typeof text !== "string" || !text.trim()) throw new ProviderError("empty");
  const raw = parseJsonLoose(text);
  if (raw === undefined) throw new ProviderError("bad_json");
  return raw;
};

type Ask = (chat: Chat) => Promise<string>;

function build(cfg: ProviderConfig, ask: Ask): AiProvider {
  const run = async (chat: Chat): Promise<ProviderResult> => ({ raw: asObject(await ask(chat)), model: cfg.model, costMicros: 0, provider: cfg.name });
  return {
    name: cfg.name,
    zeroRetention: cfg.zeroRetention,
    draftSyllabus: (p: SyllabusPrompt) => run(syllabusChat(p)),
    remakeItem: (p: RemakePrompt) => run(remakeChat(p)),
  };
}

// OpenAI-style chat completions (OpenRouter and any compatible host: Groq, Together, Mistral and similar).
function chatCompletions(cfg: ProviderConfig, url: string, extra: Record<string, unknown>, fetchImpl: Fetch): Ask {
  return async (chat) => {
    const data = (await post(fetchImpl, url, { authorization: `Bearer ${cfg.apiKey}` }, {
      model: cfg.model,
      messages: [{ role: "system", content: chat.system }, { role: "user", content: chat.user }],
      max_tokens: MAX_TOKENS,
      ...extra,
    })) as { choices?: Array<{ message?: { content?: unknown } }> };
    return data.choices?.[0]?.message?.content as string;
  };
}

export function createProvider(cfg: ProviderConfig, fetchImpl: Fetch = fetch): AiProvider {
  if (cfg.kind === "gemini") {
    return build(cfg, async (chat) => {
      const data = (await post(fetchImpl, `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(cfg.model)}:generateContent`, { "x-goog-api-key": cfg.apiKey }, {
        system_instruction: { parts: [{ text: chat.system }] },
        contents: [{ role: "user", parts: [{ text: chat.user }] }],
        generationConfig: { responseMimeType: "application/json", maxOutputTokens: MAX_TOKENS },
      })) as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> };
      return (data.candidates?.[0]?.content?.parts ?? []).map((x) => (typeof x.text === "string" ? x.text : "")).join("");
    });
  }
  if (cfg.kind === "openrouter") {
    // When the school-level contract needs zero retention, ask OpenRouter to route only to ZDR endpoints that collect nothing.
    const route = cfg.zeroRetention ? { provider: { zdr: true, data_collection: "deny" } } : {};
    return build(cfg, chatCompletions(cfg, "https://openrouter.ai/api/v1/chat/completions", route, fetchImpl));
  }
  return build(cfg, chatCompletions(cfg, `${(cfg.baseUrl ?? "").replace(/\/+$/, "")}/chat/completions`, {}, fetchImpl));
}

/**
 * Providers from the environment, in the order of AI_PROVIDERS (comma list of openrouter, gemini, compat).
 * A provider with a missing key or model is skipped. Models are never guessed: free model names change, so the owner sets them.
 * ZERO_RETENTION is false unless the owner sets it after checking that provider's terms; free tiers usually keep and reuse prompts.
 */
export function loadProviderConfigs(env: Record<string, string | undefined> = process.env): ProviderConfig[] {
  const flag = (k: string) => env[k]?.trim().toLowerCase() === "true";
  const out: ProviderConfig[] = [];
  for (const kind of (env.AI_PROVIDERS ?? "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean)) {
    const P = kind.toUpperCase();
    const key = kind === "openrouter" ? env.OPENROUTER_API_KEY : kind === "gemini" ? env.GEMINI_API_KEY : kind === "compat" ? env.AI_COMPAT_API_KEY : undefined;
    const model = env[`AI_${P}_MODEL`]?.trim();
    if ((kind !== "openrouter" && kind !== "gemini" && kind !== "compat") || !key?.trim() || !model) continue;
    const base = env.AI_COMPAT_BASE_URL?.trim();
    if (kind === "compat" && !(base && /^https:\/\//i.test(base))) continue; // https only
    if (out.some((c) => c.kind === kind)) continue;
    out.push({ kind, name: kind, apiKey: key.trim(), model, ...(kind === "compat" ? { baseUrl: base } : {}), zeroRetention: flag(`AI_${P}_ZERO_RETENTION`) });
  }
  return out;
}
