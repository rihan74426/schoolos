// Quick-entry text <-> paper items. One question per line; the editor shows live marks checks from core.
export type EditItem = { text: string; options: string[]; correctIndex?: number; parts: Array<{ text: string; marks: number }>; marks?: number; cells?: string; boxes?: number };
export type Kind = "MCQ" | "FILL" | "TRUE_FALSE" | "SHORT" | "LONG" | "CREATIVE" | "ORAL" | "BOX";

const cut = (s: string) => s.split("|").map((x) => x.trim());

/** MCQ `question | a | b | c | d | #2` (last field `#n` = number of the correct option, `#0` = no key). A bare trailing digit still works as the key when it is a valid option number, so older habits keep working, but only `#n` is unambiguous when the options themselves are numbers. CREATIVE: blocks split by a blank line, first line = stimulus, then `part | marks`. ORAL: `question | marks`. BOX: `instruction | A,,C,,E` (letters; empty entry = empty box) or `instruction | 8` (eight empty boxes). */
export function parseItems(kind: Kind, src: string): EditItem[] {
  if (kind === "CREATIVE") {
    return src.split(/\n\s*\n/).map((b) => b.split("\n").map((l) => l.trim()).filter(Boolean)).filter((l) => l.length).map(([text, ...rest]) => ({
      text, options: [], parts: rest.map((l) => { const [t, m] = cut(l); return { text: t, marks: Number(m) || 0 }; }),
    }));
  }
  return src.split("\n").map((l) => l.trim()).filter(Boolean).map((line) => {
    const f = cut(line);
    if (kind === "MCQ") {
      const tail = f[f.length - 1];
      let last: number | undefined;
      if (f.length > 2 && /^#\d{1,2}$/.test(tail)) last = Number(f.pop()!.slice(1)) - 1;
      else if (f.length > 2 && /^\d{1,2}$/.test(tail) && Number(tail) >= 1 && Number(tail) <= f.length - 2) last = Number(f.pop()) - 1;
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
    if (kind === "MCQ") {
      const lastOption = i.options[i.options.length - 1] ?? "";
      // No key, but the last option looks like a number: write `#0` so it is not read back as the key.
      const key = i.correctIndex != null ? [`#${i.correctIndex + 1}`] : /^\d{1,2}$/.test(lastOption.trim()) ? ["#0"] : [];
      return [i.text, ...i.options, ...key].join(" | ");
    }
    if (kind === "BOX") return i.cells ? `${i.text} | ${i.cells}` : i.boxes ? `${i.text} | ${i.boxes}` : i.text;
    if (kind === "ORAL") return i.marks != null ? `${i.text} | ${i.marks}` : i.text;
    return i.text;
  }).join("\n");
}
