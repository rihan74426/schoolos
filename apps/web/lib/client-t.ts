/** Translator for client components. The server passes only the strings the component needs (see `pick`), so no language bundle ships to the browser. */
export type Labels = Record<string, string>;
export type ClientT = (key: string, values?: Record<string, string | number>) => string;

export function makeClientT(labels: Labels): ClientT {
  return (key, values) => {
    const text = labels[key] ?? key;
    return values ? text.replace(/\{(\w+)\}/g, (m, name: string) => (name in values ? String(values[name]) : m)) : text;
  };
}

/** Server side: the subset of messages whose key starts with `prefix`. */
export function pick(messages: Labels, prefix: string): Labels {
  return Object.fromEntries(Object.entries(messages).filter(([k]) => k.startsWith(prefix)));
}
