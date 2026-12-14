type Messages = Record<string, string>;
type Stop = { id: string; title: string; body: string; note?: string };

/** Tour stop text in the chosen language. Any missing key falls back to the English text from core, so a gap never shows a blank panel. */
export function tourText(messages: Messages, role: string, stop: Stop): { id: string; title: string; body: string } {
  const title = messages[`tourStop_${stop.id}_title`] ?? stop.title;
  const base = messages[`tourStop_${stop.id}_body`];
  if (!base) return { id: stop.id, title, body: stop.body };
  const note = stop.note ? (messages[`tourNote_${role}_${stop.id}`] ?? stop.note) : "";
  return { id: stop.id, title, body: note ? `${base} ${note}` : base };
}

/** Fill `{n}` style placeholders. */
export const fill = (text: string, values: Record<string, string | number>) => text.replace(/\{(\w+)\}/g, (_, k) => String(values[k] ?? ""));
