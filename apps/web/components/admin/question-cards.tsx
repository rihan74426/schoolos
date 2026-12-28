"use client";

import { memo, useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { formatItems, parseItems, type EditItem, type Kind } from "@/lib/paper-text";
import type { ClientT } from "@/lib/client-t";
import { cn } from "@/lib/utils";

/** Kinds the card view can edit. */
export const CARD_KINDS: readonly Kind[] = ["MCQ", "SHORT", "LONG", "FILL", "TRUE_FALSE", "CREATIVE", "ORAL", "BOX"];

const LETTERS = "ABCDEF";
const MAX_QUESTIONS = 60;
const MAX_OPTIONS = 6;
const MAX_PARTS = 8;
/** Sample letters, the same in every language. */
const BOX_EXAMPLE = "A,,C,,E";
/** The text format separates fields with a vertical bar and questions with a line break; look-alikes keep a typed bar from splitting a field. */
const clean = (v: string) => v.replace(/\|/g, "\u2223").replace(/\r?\n/g, " ");

/** Remove option `k`, keeping the answer key on the same option (or clearing it if that option was the key). */
export function dropOption(q: EditItem, k: number): EditItem {
  const key = q.correctIndex == null || q.correctIndex === k ? undefined : q.correctIndex > k ? q.correctIndex - 1 : q.correctIndex;
  const { correctIndex: _old, ...rest } = q;
  void _old;
  return { ...rest, options: q.options.filter((_, m) => m !== k), ...(key != null ? { correctIndex: key } : {}) };
}

const blank = (kind: Kind): EditItem => ({ text: "", options: kind === "MCQ" ? ["", "", "", ""] : [], parts: kind === "CREATIVE" ? [{ text: "", marks: 1 }] : [] });

/** What reaches the text. A creative question with no stem would be read back with its first part as the stem, so it waits in the card until written. */
export const savable = (kind: Kind, q: EditItem) => kind !== "CREATIVE" || q.text.trim() !== "";
const totalMarks = (q: EditItem) => q.parts.reduce((a, p) => a + (p.marks || 0), 0);
const small = "min-h-11 rounded-[10px] border border-border px-3 text-sm font-semibold disabled:opacity-50";

/**
 * Question cards: one card per question with its own fields. The section's quick-entry text stays the single source of truth,
 * so saving, the marks check, the question bank and AI remake all work exactly as before. Blank cards live here until they have text.
 */
export const QuestionCards = memo(function QuestionCards({ kind, text, onText, t }: { kind: Kind; text: string; onText: (text: string) => void; t: ClientT }) {
  const uid = useId();
  const signature = `${kind}\u0000${text}`;
  const [rows, setRows] = useState<EditItem[]>(() => parseItems(kind, text));
  const [seen, setSeen] = useState(signature);
  // The text changed from outside (bank, AI remake, text view): rebuild the cards from it. Our own edits set `seen` first, so they do not loop.
  if (signature !== seen) { setRows(parseItems(kind, text)); setSeen(signature); }

  const commit = (next: EditItem[]) => {
    const nextText = formatItems(kind, next.filter((q) => savable(kind, q)));
    setRows(next);
    setSeen(`${kind}\u0000${nextText}`);
    onText(nextText);
  };
  const patch = (i: number, p: Partial<EditItem>) => commit(rows.map((q, k) => (k === i ? { ...q, ...p } : q)));
  const setOption = (i: number, k: number, value: string) => patch(i, { options: rows[i].options.map((o, n) => (n === k ? clean(value) : o)) });
  const removeOption = (i: number, k: number) => commit(rows.map((x, n) => (n === i ? dropOption(x, k) : x)));

  return (
    <div className="grid gap-3">
      {rows.length === 0 ? <p className="m-0 text-sm font-normal text-fg-muted">{t("qsEmpty")}</p> : null}
      <ol className="m-0 grid list-none gap-3 p-0">
        {rows.map((q, i) => (
          <li key={i} className="grid gap-2 rounded-xl border border-border bg-surface p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-sm font-semibold">{t("qsQuestion", { n: i + 1 })}</span>
              <span className="flex gap-2">
                <button type="button" className={small} disabled={rows.length >= MAX_QUESTIONS} onClick={() => commit([...rows.slice(0, i + 1), { ...q, options: [...q.options], parts: q.parts.map((p) => ({ ...p })) }, ...rows.slice(i + 1)])}>{t("qsDuplicate")}</button>
                <button type="button" className={cn(small, "text-err")} onClick={() => commit(rows.filter((_, k) => k !== i))}>{t("qsRemove")}</button>
              </span>
            </div>
            <Input aria-label={kind === "CREATIVE" ? t("qsStem") : kind === "BOX" ? t("qsInstruction") : t("qsText")} placeholder={kind === "CREATIVE" ? t("qsStem") : undefined} value={q.text} onChange={(e) => patch(i, { text: clean(e.target.value) })} />
            {kind !== "MCQ" && q.text.trim() === "" ? <span role="status" className="text-sm font-normal text-err">{t("qsNeedsText")}</span> : null}
            {kind === "FILL" ? <span className="text-xs font-normal text-fg-muted">{t("peHelp_FILL")}</span> : null}
            {kind === "ORAL" ? (
              <label className="grid gap-1 text-sm font-medium">{t("qsMarks")}
                <Input type="number" min={0} max={1000} value={q.marks ?? ""} onChange={(e) => patch(i, { marks: e.target.value === "" ? undefined : Math.max(0, Math.round(Number(e.target.value)) || 0) })} />
              </label>
            ) : null}
            {kind === "BOX" ? (
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="grid gap-1 text-sm font-medium">{t("qsLetters")}
                  <Input value={q.cells ?? ""} maxLength={200} placeholder={BOX_EXAMPLE} onChange={(e) => patch(i, { cells: clean(e.target.value) || undefined })} />
                </label>
                <label className="grid gap-1 text-sm font-medium">{t("qsBoxCount")}
                  <Input type="number" min={1} max={20} value={q.boxes ?? ""} disabled={!!q.cells} onChange={(e) => patch(i, { boxes: e.target.value === "" ? undefined : Math.min(20, Math.max(1, Math.round(Number(e.target.value)) || 1)) })} />
                </label>
                <span className="text-xs font-normal text-fg-muted sm:col-span-2">{t("qsLettersHint")}</span>
              </div>
            ) : null}
            {kind === "CREATIVE" ? (
              <div className="grid gap-2">
                {q.parts.map((p, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <span aria-hidden className="w-6 shrink-0 text-sm font-semibold">{k + 1}.</span>
                    <Input aria-label={t("qsPartText", { n: k + 1 })} value={p.text} onChange={(e) => patch(i, { parts: q.parts.map((x, n) => (n === k ? { ...x, text: clean(e.target.value) } : x)) })} />
                    <Input type="number" min={0} max={1000} className="w-20 shrink-0" aria-label={t("qsPartMarks", { n: k + 1 })} value={p.marks} onChange={(e) => patch(i, { parts: q.parts.map((x, n) => (n === k ? { ...x, marks: Math.max(0, Math.round(Number(e.target.value)) || 0) } : x)) })} />
                    <button type="button" aria-label={t("qsRemovePart", { n: k + 1 })} title={t("qsRemovePart", { n: k + 1 })} className={cn(small, "shrink-0")} disabled={q.parts.length <= 1} onClick={() => patch(i, { parts: q.parts.filter((_, n) => n !== k) })}>×</button>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className={small} disabled={q.parts.length >= MAX_PARTS} onClick={() => patch(i, { parts: [...q.parts, { text: "", marks: 1 }] })}>{t("qsAddPart")}</button>
                  <span className="text-sm font-normal">{t("qsTotalMarks", { n: totalMarks(q) })}</span>
                </div>
              </div>
            ) : null}
            {kind === "MCQ" ? (
              <fieldset className="m-0 grid gap-2 border-0 p-0">
                <legend className="sr-only">{t("qsOptions")}</legend>
                {q.options.map((o, k) => (
                  <div key={k} className="flex items-center gap-2">
                    <input type="radio" name={`${uid}-${i}`} className="size-5 shrink-0" checked={q.correctIndex === k} aria-label={t("qsMarkCorrect")} onChange={() => patch(i, { correctIndex: k })} />
                    <span aria-hidden className="w-5 shrink-0 text-sm font-semibold">{LETTERS[k]}.</span>
                    <Input aria-label={t("qsOption", { letter: LETTERS[k] })} value={o} onChange={(e) => setOption(i, k, e.target.value)} />
                    <button type="button" aria-label={t("qsRemoveOption", { letter: LETTERS[k] })} title={t("qsRemoveOption", { letter: LETTERS[k] })} className={cn(small, "shrink-0")} disabled={q.options.length <= 2} onClick={() => removeOption(i, k)}>×</button>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-3">
                  <button type="button" className={small} disabled={q.options.length >= MAX_OPTIONS} onClick={() => patch(i, { options: [...q.options, ""] })}>{t("qsAddOption")}</button>
                  {q.correctIndex != null && q.correctIndex < q.options.length ? <span className="text-sm font-normal text-ok">{t("qsCorrect", { letter: LETTERS[q.correctIndex] })}</span> : <span role="status" className="text-sm font-normal text-err">{t("qsNoKey")}</span>}
                </div>
              </fieldset>
            ) : null}
          </li>
        ))}
      </ol>
      <button type="button" className={cn(small, "justify-self-start")} disabled={rows.length >= MAX_QUESTIONS} onClick={() => commit([...rows, blank(kind)])}>+ {t("qsAddQuestion")}</button>
    </div>
  );
});
