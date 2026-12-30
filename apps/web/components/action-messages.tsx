"use client";

import { createContext, useContext, useMemo } from "react";
import type { ReactNode } from "react";
import { makeMessageTranslator, type MessagePair } from "@/lib/action-msg";

const identity = (text: string) => text;
const Ctx = createContext<(text: string) => string>(identity);

export function ActionMessages({ pairs, children }: { pairs: MessagePair[]; children?: ReactNode }) {
  const translate = useMemo(() => (pairs.length ? makeMessageTranslator(pairs) : identity), [pairs]);
  return <Ctx.Provider value={translate}>{children}</Ctx.Provider>;
}

/** Translates a message returned by a server action (English text) into the reader's language. */
export const useActionMessage = () => useContext(Ctx);
