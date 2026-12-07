"use client";

import { useMemo, useState } from "react";
import { checkPaper, QUESTION_KINDS } from "@schoolos/core";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { formatItems, parseItems, type EditItem, type Kind } from "@/lib/paper-text";

type Content = {
  lang: string; layout: string; header: { schoolName: string; examName: string; className: string; subjectName: string };
  durationMinutes: number; fullMarks: number; showPartMarks: boolean;
  sections: Array<{ heading?: string; title: string; instruction?: string; passage?: string; kind: Kind; numbering?: string; answerCount?: number; marksEach?: number; items: EditItem[] }>;
};
type Sec = { heading: string; title: string; instruction: string; passage: string; kind: Kind; numbering: string; answerCount: string; marksEach: string; text: string };

const HELP: Record<Kind, string> = {
  MCQ: "One per line: question | option | option | option | option | number of the correct option",
  FILL: "One per line. Write ______ for the blank.",
  TRUE_FALSE: "One statement per line.",
  SHORT: "One question per line.",
  LONG: "One question per line.",
  CREATIVE: "Blocks split by a blank line. First line = stimulus, then one line per part: question | marks",
  ORAL: "One per line: question | marks (marks optional if the section has marks each)",
};
const num = (v: string) => (v.trim() === "" ? undefined : Number(v));

type BankQ = { id: string; kind: Kind; item: EditItem };

export function PaperEditor({ initial, id, version, writable, bank = [] }: { initial: Content; id: string; version: number; writable: boolean; bank?: BankQ[] }) {
  const [meta, setMeta] = useState({ examName: initial.header.examName, durationMinutes: String(initial.durationMinutes), fullMarks: String(initial.fullMarks), showPartMarks: initial.showPartMarks });
  const [secs, setSecs] = useState<Sec[]>(initial.sections.map((s) => ({
    heading: s.heading ?? "", title: s.title, instruction: s.instruction ?? "", passage: s.passage ?? "", kind: s.kind, numbering: s.numbering ?? "",
    answerCount: s.answerCount != null ? String(s.answerCount) : "", marksEach: s.marksEach != null ? String(s.marksEach) : "", text: formatItems(s.kind, s.items),
  })));
  const set = (i: number, p: Partial<Sec>) => setSecs((all) => all.map((s, k) => (k === i ? { ...s, ...p } : s)));
  const content = useMemo<Content>(() => ({
    ...initial, header: { ...initial.header, examName: meta.examName }, durationMinutes: Number(meta.durationMinutes) || 0, fullMarks: Number(meta.fullMarks) || 1, showPartMarks: meta.showPartMarks,
    sections: secs.map((s) => ({
      kind: s.kind, title: s.title, ...(s.heading ? { heading: s.heading } : {}), ...(s.instruction ? { instruction: s.instruction } : {}), ...(s.passage ? { passage: s.passage } : {}),
      ...(s.numbering ? { numbering: s.numbering } : {}), ...(num(s.answerCount) != null ? { answerCount: num(s.answerCount) } : {}), ...(num(s.marksEach) != null ? { marksEach: num(s.marksEach) } : {}),
      items: parseItems(s.kind, s.text),
    })),
  }), [initial, meta, secs]);
  const check = useMemo(() => { try { return checkPaper(content as never); } catch { return null; } }, [content]);
  const dis = !writable;

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="grid gap-1 text-sm font-medium sm:col-span-2">Exam name<Input value={meta.examName} disabled={dis} onChange={(e) => setMeta({ ...meta, examName: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">Minutes<Input type="number" min={0} value={meta.durationMinutes} disabled={dis} onChange={(e) => setMeta({ ...meta, durationMinutes: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">Full marks<Input type="number" min={1} value={meta.fullMarks} disabled={dis} onChange={(e) => setMeta({ ...meta, fullMarks: e.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" checked={meta.showPartMarks} disabled={dis} onChange={(e) => setMeta({ ...meta, showPartMarks: e.target.checked })} /> Print marks beside creative parts</label>
      </div>

      {secs.map((s, i) => (
        <fieldset key={i} className="grid gap-3 rounded-xl border border-border p-3" disabled={dis}>
          <legend className="px-1 text-sm font-semibold">Section {i + 1}</legend>
          <div className="grid gap-3 sm:grid-cols-4">
            <label className="grid gap-1 text-sm font-medium">Type
              <Select value={s.kind} onChange={(e) => set(i, { kind: e.target.value as Kind })}>{QUESTION_KINDS.map((k: string) => <option key={k} value={k}>{k}</option>)}</Select>
            </label>
            <label className="grid gap-1 text-sm font-medium sm:col-span-3">Title<Input value={s.title} onChange={(e) => set(i, { title: e.target.value })} /></label>
            <label className="grid gap-1 text-sm font-medium">Marks each<Input type="number" min={0} value={s.marksEach} onChange={(e) => set(i, { marksEach: e.target.value })} /></label>
            <label className="grid gap-1 text-sm font-medium">Answer any N<Input type="number" min={1} value={s.answerCount} placeholder="all" onChange={(e) => set(i, { answerCount: e.target.value })} /></label>
            <label className="grid gap-1 text-sm font-medium">Numbering
              <Select value={s.numbering} onChange={(e) => set(i, { numbering: e.target.value })}><option value="">Default</option><option value="NUMBER">1, 2, 3</option><option value="LETTER">a, b, c</option><option value="NONE">None</option></Select>
            </label>
            <label className="grid gap-1 text-sm font-medium">Heading (optional)<Input value={s.heading} onChange={(e) => set(i, { heading: e.target.value })} /></label>
          </div>
          <label className="grid gap-1 text-sm font-medium">Instruction (optional)<Input value={s.instruction} onChange={(e) => set(i, { instruction: e.target.value })} /></label>
          <label className="grid gap-1 text-sm font-medium">Passage (optional)<Textarea rows={2} value={s.passage} onChange={(e) => set(i, { passage: e.target.value })} /></label>
          {writable && bank.some((b) => b.kind === s.kind) ? (
            <label className="grid gap-1 text-sm font-medium">Add from question bank
              <Select value="" onChange={(e) => { const q = bank.find((b) => b.id === e.target.value); if (q) set(i, { text: s.text.trim() ? `${s.text.trimEnd()}${s.kind === "CREATIVE" ? "\n\n" : "\n"}${formatItems(s.kind, [q.item])}` : formatItems(s.kind, [q.item]) }); }}>
                <option value="">Choose a question…</option>
                {bank.filter((b) => b.kind === s.kind).map((b) => <option key={b.id} value={b.id}>{b.item.text.slice(0, 80)}</option>)}
              </Select>
            </label>
          ) : null}
          <label className="grid gap-1 text-sm font-medium">Questions<Textarea rows={6} value={s.text} onChange={(e) => set(i, { text: e.target.value })} /><span className="text-xs font-normal text-fg-muted">{HELP[s.kind]}</span></label>
          <button type="button" className="justify-self-start text-sm font-semibold text-err" onClick={() => setSecs((all) => all.filter((_, k) => k !== i))}>Remove section</button>
        </fieldset>
      ))}
      {writable && secs.length < 12 ? <button type="button" className="justify-self-start text-sm font-semibold text-brand" onClick={() => setSecs((all) => [...all, { heading: "", title: "", instruction: "", passage: "", kind: "SHORT", numbering: "", answerCount: "", marksEach: "", text: "" }])}>+ Add section</button> : null}

      <div role="status" className={`rounded-[10px] px-3 py-2 text-sm ${check?.ok ? "bg-[color-mix(in_srgb,var(--ok)_12%,transparent)] text-ok" : "bg-[color-mix(in_srgb,var(--err)_12%,transparent)] text-err"}`}>
        {check ? <>Total {check.total} / {content.fullMarks}.{check.ok ? " Marks check passed." : ` ${[...check.issues].slice(0, 4).join(" · ") || "Sections do not add up to the full marks."}`}</> : "Some fields are invalid."}
      </div>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="body" value={JSON.stringify(content)} />
    </div>
  );
}
