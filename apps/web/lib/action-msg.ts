/** Server action messages are English text. This turns known ones into the reader's language in the browser; anything unknown stays as written. */
export type MessagePair = [english: string, local: string];

const norm = (s: string) => s.trim().replace(/\.$/, "");
const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);

/** Server side: pairs for every `msg_` key. Nothing is sent for English. */
export function messagePairs(en: Record<string, string>, local: Record<string, string>): MessagePair[] {
  if (local === en) return [];
  return Object.keys(en).filter((k) => k.startsWith("msg_") && local[k] && local[k] !== en[k]).map((k) => [en[k], local[k]]);
}

export function makeMessageTranslator(pairs: MessagePair[]): (text: string) => string {
  const exact = new Map<string, string>();
  const templates: Array<{ re: RegExp; vars: string[]; local: string }> = [];
  for (const [en, local] of pairs) {
    if (en.includes("{")) {
      const source = norm(en).split(/\{\w+\}/).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("(.+?)");
      templates.push({ re: new RegExp(`^${source}$`), vars: names(en), local });
    } else exact.set(norm(en), local);
  }
  return (text) => {
    const key = norm(text);
    const hit = exact.get(key);
    if (hit) return hit;
    for (const t of templates) {
      const m = t.re.exec(key);
      if (m) return t.local.replace(/\{(\w+)\}/g, (all, n: string) => { const i = t.vars.indexOf(n); return i >= 0 ? m[i + 1] : all; });
    }
    return text;
  };
}
