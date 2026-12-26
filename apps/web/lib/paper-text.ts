// Quick-entry text <-> paper items. One question per line; the editor shows live marks checks from core.
export type EditItem = { text: string; options: string[]; correctIndex?: number; parts: Array<{ text: string; marks: number }>; marks?: number; cells?: string; boxes?: number };
export type Kind = "MCQ" | "FILL" | "TRUE_FALSE" | "SHORT" | "LONG" | "CREATIVE" | "ORAL" | "BOX";

const cut = (s: string) => s.split("|").map((x) => x.trim());

/** MCQ `question | a | b | c | d | 2` (last field = number of the correct option). CREATIVE: blocks split by a blank line, first line = stimulus, then `part | marks`. ORAL: `question | marks`. BOX: `instruction | A,,C,,E` (letters; empty entry = empty box) or `instruction | 8` (eight empty boxes). */
export function parseItems(kind: Kind, src: string): EditItem[] {
  if (kind === "CREATIVE") {
    return src.split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((l) => l.length).map(([text, ...rest]) => ({
      text, options: [], parts: rest.map((l) => { const [t, m] = cut(l); return { text: t, marks: Number(m) || 0 }; }),
    }));
  }
  return src.split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
    const f = cut(line);
    if (kind === "MCQ") {
      const last = f.length > 2 && /^\d$/.test(f[f.length - 1]) ? Number(f.pop()) - 1 : undefined;
      const [text, ...options] = f;
      return { text, options, parts: [], ...(last != null && last >= 0 && last < options.length ? { correctIndex: last } : {}) };
    }
    if (kind === "BOX") {
      const [text, spec] = f;
      if (spec && /^\d+$/.test(spec)) return { text, options: [], parts: [], boxes: Math.min(20, Math.max(1, Number(spec))) };
      return { text, options: [], parts: [], ...(spec ? { cells: spec } : {}) };
    }
    if (kind === "ORAL") return { text: f[0], options: [], parts: [], ...(f[1] && /^\d+$/.test(f[1]) ? { marks: Number(f[1]) } : {}) };
    return { text: line, options: [], parts: [] };
  });
}

export function formatItems(kind: Kind, items: EditItem[]): string {
  if (kind === "CREATIVE") return items.map((i) => [i.text, ...i.parts.map((p) => `${p.text} | ${p.marks}`)].join("\n")).join("\n\n");
  return items.map((i) => {
    if (kind === "MCQ") return [i.text, ...i.options, ...(i.correctIndex != null ? [String(i.correctIndex + 1)] : [])].join(" | ");
    if (kind === "BOX") return i.cells ? `${i.text} | ${i.cells}` : i.boxes ? `${i.text} | ${i.boxes}` : i.text;
    if (kind === "ORAL") return i.marks != null ? `${i.text} | ${i.marks}` : i.text;
    return i.text;
  }).join("\n");
}
