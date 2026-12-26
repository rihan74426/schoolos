"use client";

import { useMemo, useRef, useState } from "react";
import { checkPaper, pagePrefs, PAGE_ORIENTATIONS, PAGE_SIZES, parseMarkup, QUESTION_KINDS, stripMarkup, toggleMarker } from "@schoolos/core";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { suggestRemakeAction } from "@/app/admin/papers/actions";
import { formatItems, parseItems, type EditItem, type Kind } from "@/lib/paper-text";

type Content = {
  lang: string; layout: string; header: { schoolName: string; examName: string; className: string; subjectName: string };
  durationMinutes: number; fullMarks: number; showPartMarks: boolean; page?: Record<string, unknown>;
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
  BOX: "One per line: instruction | A,,C,,E (letters in the boxes, empty entry = empty box) or instruction | 8 (eight empty boxes)",
};
const num = (v: string) => (v.trim() === "" ? undefined : Number(v));

type BankQ = { id: string; kind: Kind; item: EditItem };
const MODES = [["SIMILAR", "Similar question"], ["NEW_NUMBERS", "New numbers"], ["NEW_CONTEXT", "New context"], ["EASIER", "Easier"], ["HARDER", "Harder"]] as const;

/** Ask for a rewrite of one question. The suggestion only changes the text box below; nothing is saved until you save the draft. */
function RemakePanel({ paperId, lang, kind, text, onReplace }: { paperId: string; lang: string; kind: Kind; text: string; onReplace: (next: string) => void }) {
  const items = useMemo(() => parseItems(kind, text), [kind, text]);
  const [idx, setIdx] = useState(0);
  const [mode, setMode] = useState<string>("SIMILAR");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [sugg, setSugg] = useState<{ at: number; item: EditItem } | null>(null);
  const at = Math.min(idx, Math.max(0, items.length - 1));
  if (items.length === 0) return null;
  const ask = async () => {
    setBusy(true); setMsg(""); setSugg(null);
    const r = await suggestRemakeAction({ paperId, kind, item: items[at], mode, lang, ...(note.trim() ? { note: note.trim() } : {}) });
    setBusy(false);
    if (r.ok) setSugg({ at, item: r.item as EditItem }); else setMsg(r.error);
  };
  return (
    <details className="rounded-[10px] border border-border p-3">
      <summary className="min-h-11 cursor-pointer text-sm font-semibold">Remake a question with AI</summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-medium">Question
          <Select value={at} onChange={(e) => { setIdx(Number(e.target.value)); setSugg(null); }}>{items.map((q, k) => <option key={k} value={k}>{k + 1}. {stripMarkup(q.text).slice(0, 40)}</option>)}</Select>
        </label>
        <label className="grid gap-1 text-sm font-medium">Change
          <Select value={mode} onChange={(e) => setMode(e.target.value)}>{MODES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select>
        </label>
        <label className="grid gap-1 text-sm font-medium">Hint (optional)<Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <p className="m-0 mt-2 text-xs text-fg-muted">Marks and the answer key stay as they are. The question text is sent to the AI provider; nothing is saved until you replace it and save the draft.</p>
      <button type="button" disabled={busy} onClick={ask} className="mt-2 min-h-11 rounded-[10px] border border-border px-4 text-sm font-semibold disabled:opacity-60">{busy ? "Working…" : "Suggest"}</button>
      <div role="status" aria-live="polite">
        {msg ? <p className="m-0 mt-2 text-sm text-err">{msg}</p> : null}
        {sugg ? (
          <div className="mt-3 grid gap-2">
            <pre className="m-0 whitespace-pre-wrap rounded-[10px] bg-surface-2 p-3 text-sm">{formatItems(kind, [sugg.item])}</pre>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="min-h-11 rounded-[10px] bg-brand px-4 text-sm font-semibold text-white" onClick={() => { const next = items.map((q, k) => (k === sugg.at ? sugg.item : q)); onReplace(formatItems(kind, next)); setSugg(null); }}>Replace question {sugg.at + 1}</button>
              <button type="button" className="min-h-11 text-sm font-semibold text-fg-muted" onClick={() => setSugg(null)}>Discard</button>
            </div>
          </div>
        ) : null}
      </div>
    </details>
  );
}

export function PaperEditor({ initial, id, version, writable, bank = [], canAi = false }: { initial: Content; id: string; version: number; writable: boolean; bank?: BankQ[]; canAi?: boolean }) {
  const [meta, setMeta] = useState({ examName: initial.header.examName, durationMinutes: String(initial.durationMinutes), fullMarks: String(initial.fullMarks), showPartMarks: initial.showPartMarks });
  const [pg, setPg] = useState(() => pagePrefs(initial.page));
  const [secs, setSecs] = useState<Sec[]>(initial.sections.map((s) => ({
    heading: s.heading ?? "", title: s.title, instruction: s.instruction ?? "", passage: s.passage ?? "", kind: s.kind, numbering: s.numbering ?? "",
    answerCount: s.answerCount != null ? String(s.answerCount) : "", marksEach: s.marksEach != null ? String(s.marksEach) : "", text: formatItems(s.kind, s.items),
  })));
  const set = (i: number, p: Partial<Sec>) => setSecs((all) => all.map((s, k) => (k === i ? { ...s, ...p } : s)));
  const content = useMemo<Content>(() => ({
    ...initial, header: { ...initial.header, examName: meta.examName }, durationMinutes: Number(meta.durationMinutes) || 0, fullMarks: Number(meta.fullMarks) || 1, showPartMarks: meta.showPartMarks, page: pg,
    sections: secs.map((s) => ({
      kind: s.kind, title: s.title, ...(s.heading ? { heading: s.heading } : {}), ...(s.instruction ? { instruction: s.instruction } : {}), ...(s.passage ? { passage: s.passage } : {}),
      ...(s.numbering ? { numbering: s.numbering } : {}), ...(num(s.answerCount) != null ? { answerCount: num(s.answerCount) } : {}), ...(num(s.marksEach) != null ? { marksEach: num(s.marksEach) } : {}),
      items: parseItems(s.kind, s.text),
    })),
  }), [initial, meta, pg, secs]);
  const check = useMemo(() => { try { return checkPaper(content as never); } catch { return null; } }, [content]);
  const dis = !writable;
  const areas = useRef<Array<HTMLTextAreaElement | null>>([]);
  // Wrap the selected words in **bold** or ++underline++ (or unwrap them). The PDF prints them as real bold and underline.
  const format = (i: number, marker: "**" | "++") => {
    const el = areas.current[i];
    if (!el) return;
    const r = toggleMarker(secs[i]?.text ?? "", el.selectionStart, el.selectionEnd, marker);
    set(i, { text: r.text });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(r.start, r.end); });
  };

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="grid gap-1 text-sm font-medium sm:col-span-2">Exam name<Input value={meta.examName} disabled={dis} onChange={(e) => setMeta({ ...meta, examName: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">Minutes<Input type="number" min={0} value={meta.durationMinutes} disabled={dis} onChange={(e) => setMeta({ ...meta, durationMinutes: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">Full marks<Input type="number" min={1} value={meta.fullMarks} disabled={dis} onChange={(e) => setMeta({ ...meta, fullMarks: e.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" checked={meta.showPartMarks} disabled={dis} onChange={(e) => setMeta({ ...meta, showPartMarks: e.target.checked })} /> Print marks beside creative parts</label>
      </div>

      <details className="rounded-xl border border-border p-3">
        <summary className="cursor-pointer text-sm font-semibold">Page layout</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <label className="grid gap-1 text-sm font-medium">Paper size
            <Select value={pg.size} disabled={dis} onChange={(e) => setPg({ ...pg, size: e.target.value as typeof pg.size })}>{PAGE_SIZES.map((v: string) => <option key={v} value={v}>{v}</option>)}</Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">Orientation
            <Select value={pg.orientation} disabled={dis} onChange={(e) => setPg({ ...pg, orientation: e.target.value as typeof pg.orientation })}>{PAGE_ORIENTATIONS.map((v: string) => <option key={v} value={v}>{v === "LANDSCAPE" ? "Landscape" : "Portrait"}</option>)}</Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">Columns
            <Select value={String(pg.columns)} disabled={dis} onChange={(e) => setPg({ ...pg, columns: Number(e.target.value) })}><option value="1">1</option><option value="2">2</option></Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">Options per line (MCQ)
            <Select value={String(pg.mcqPerRow)} disabled={dis} onChange={(e) => setPg({ ...pg, mcqPerRow: Number(e.target.value) as typeof pg.mcqPerRow })}><option value="0">Fit automatically</option><option value="4">4</option><option value="2">2</option><option value="1">1</option></Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">Margin (10–40)<Input type="number" min={10} max={40} value={pg.margin} disabled={dis} onChange={(e) => setPg({ ...pg, margin: Math.min(40, Math.max(10, Number(e.target.value) || 22)) })} /></label>
          <label className="grid gap-1 text-sm font-medium">Font size (9–14)<Input type="number" min={9} max={14} step={0.5} value={pg.fontSize} disabled={dis} onChange={(e) => setPg({ ...pg, fontSize: Math.min(14, Math.max(9, Number(e.target.value) || 10.5)) })} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pg.columnRule} disabled={dis} onChange={(e) => setPg({ ...pg, columnRule: e.target.checked })} /> Line between columns</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pg.infoBox} disabled={dis} onChange={(e) => setPg({ ...pg, infoBox: e.target.checked })} /> Name / Roll / Marks line</label>
        </div>
      </details>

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
              <Select value={s.numbering} onChange={(e) => set(i, { numbering: e.target.value })}><option value="">Default</option><option value="NUMBER">1, 2, 3</option><option value="LETTER">a) b) c)</option><option value="PAREN">(a) (b) (c)</option><option value="BULLET">Bullet •</option><option value="NONE">None</option></Select>
            </label>
            <label className="grid gap-1 text-sm font-medium">Heading (optional)<Input value={s.heading} onChange={(e) => set(i, { heading: e.target.value })} /></label>
          </div>
          <label className="grid gap-1 text-sm font-medium">Instruction (optional)<Input value={s.instruction} onChange={(e) => set(i, { instruction: e.target.value })} /></label>
          <label className="grid gap-1 text-sm font-medium">Passage (optional)<Textarea rows={2} value={s.passage} onChange={(e) => set(i, { passage: e.target.value })} /></label>
          {writable && bank.some((b) => b.kind === s.kind) ? (
            <label className="grid gap-1 text-sm font-medium">Add from question bank
              <Select value="" onChange={(e) => { const q = bank.find((b) => b.id === e.target.value); if (q) set(i, { text: s.text.trim() ? `${s.text.trimEnd()}${s.kind === "CREATIVE" ? "\n\n" : "\n"}${formatItems(s.kind, [q.item])}` : formatItems(s.kind, [q.item]) }); }}>
                <option value="">Choose a question…</option>
                {bank.filter((b) => b.kind === s.kind).map((b) => <option key={b.id} value={b.id}>{stripMarkup(b.item.text).slice(0, 80)}</option>)}
              </Select>
            </label>
          ) : null}
          <div className="grid gap-1 text-sm font-medium">
            <label htmlFor={`q-${i}`}>Questions</label>
            {writable ? (
              <div role="toolbar" aria-label="Text formatting" className="flex gap-2">
                <button type="button" aria-label="Bold (Ctrl+B)" title="Bold (Ctrl+B)" onClick={() => format(i, "**")} className="min-h-11 min-w-11 rounded-[10px] border border-border text-sm font-bold">B</button>
                <button type="button" aria-label="Underline (Ctrl+U)" title="Underline (Ctrl+U)" onClick={() => format(i, "++")} className="min-h-11 min-w-11 rounded-[10px] border border-border text-sm underline">U</button>
              </div>
            ) : null}
            <Textarea id={`q-${i}`} ref={(el) => { areas.current[i] = el; }} rows={6} value={s.text} onChange={(e) => set(i, { text: e.target.value })}
              onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "b" || e.key === "u") && writable) { e.preventDefault(); format(i, e.key === "b" ? "**" : "++"); } }} />
            <span className="text-xs font-normal text-fg-muted">{HELP[s.kind]} Select words, then press B or U (Ctrl+B, Ctrl+U).</span>
            {/\*\*|\+\+/.test(s.text) ? (
              <div className="rounded-[10px] bg-surface-2 p-3 text-sm font-normal" aria-label="Formatted preview">
                {s.text.split(/\r?\n/).map((line, k) => <p key={k} className="m-0">{parseMarkup(line).map((seg, n) => <span key={n} className={`${seg.bold ? "font-bold" : ""} ${seg.underline ? "underline" : ""}`}>{seg.text}</span>)}</p>)}
              </div>
            ) : null}
          </div>
          {writable && canAi && s.kind !== "BOX" ? <RemakePanel paperId={id} lang={initial.lang} kind={s.kind} text={s.text} onReplace={(text) => set(i, { text })} /> : null}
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
