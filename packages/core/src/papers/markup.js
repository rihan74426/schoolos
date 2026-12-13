// Light text formatting for exam questions: **bold** and ++underline++. Pure, no DB.
// Only a pair formats; a lone marker stays as typed, so "a ++ b" or a stray ** never eats text.
const TOKEN = /(\*\*|\+\+)/;

/** Split text into styled segments. Returns [{ text, bold, underline }] with no empty text. */
export function parseMarkup(text) {
  const parts = String(text ?? '').split(TOKEN);
  const seen = { '**': 0, '++': 0 };
  for (const p of parts) if (p in seen) seen[p]++;
  const lastOf = {};
  parts.forEach((p, i) => { if (p in seen && seen[p] % 2 === 1) lastOf[p] = i; }); // the odd one out stays literal
  const out = [];
  let bold = false, underline = false;
  const push = (t) => {
    if (!t) return;
    const last = out[out.length - 1];
    if (last && last.bold === bold && last.underline === underline) last.text += t;
    else out.push({ text: t, bold, underline });
  };
  parts.forEach((p, i) => {
    if (p in seen && lastOf[p] !== i) { if (p === '**') bold = !bold; else underline = !underline; return; }
    push(p);
  });
  return out;
}

/** The words only, for search, lists and duplicate checks. */
export const stripMarkup = (text) => parseMarkup(text).map((s) => s.text).join('');

/** Wrap the selected range in a marker, or take it off if the selection is already wrapped. Returns { text, start, end }. */
export function toggleMarker(text, start, end, marker) {
  const s = Math.max(0, Math.min(start, end)), e = Math.min(text.length, Math.max(start, end));
  const m = marker.length;
  if (s >= m && text.slice(s - m, s) === marker && text.slice(e, e + m) === marker) {
    return { text: text.slice(0, s - m) + text.slice(s, e) + text.slice(e + m), start: s - m, end: e - m };
  }
  if (text.slice(s, s + m) === marker && text.slice(e - m, e) === marker && e - s >= 2 * m) {
    return { text: text.slice(0, s) + text.slice(s + m, e - m) + text.slice(e), start: s, end: e - 2 * m };
  }
  return { text: `${text.slice(0, s)}${marker}${text.slice(s, e)}${marker}${text.slice(e)}`, start: s + m, end: e + m };
}
