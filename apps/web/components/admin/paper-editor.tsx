"use client";

import { memo, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { checkPaper, pagePrefs, PAGE_ORIENTATIONS, PAGE_SIZES, parseMarkup, QUESTION_KINDS, stripMarkup, toggleMarker } from "@schoolos/core";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { suggestRemakeAction } from "@/app/admin/papers/actions";
import { formatItems, parseItems, type EditItem, type Kind } from "@/lib/paper-text";
import { makeClientT, type ClientT, type Labels } from "@/lib/client-t";
import { DirtyStatus, usePaperDirty } from "@/components/admin/paper-dirty";
import { CARD_KINDS, QuestionCards } from "@/components/admin/question-cards";

type Content = {
  lang: string; layout: string; header: { schoolName: string; examName: string; className: string; subjectName: string };
  durationMinutes: number; fullMarks: number; showPartMarks: boolean; page?: Record<string, unknown>;
  sections: Array<{ heading?: string; title: string; instruction?: string; passage?: string; kind: Kind; numbering?: string; answerCount?: number; marksEach?: number; items: EditItem[] }>;
};
type Sec = { heading: string; title: string; instruction: string; passage: string; kind: Kind; numbering: string; answerCount: string; marksEach: string; text: string };

const num = (v: string) => (v.trim() === "" ? undefined : Number(v));

type BankQ = { id: string; kind: Kind; item: EditItem };
const MODES = ["SIMILAR", "NEW_NUMBERS", "NEW_CONTEXT", "EASIER", "HARDER"] as const;

/** Ask for a rewrite of one question. The suggestion only changes the text box below; nothing is saved until you save the draft. */
function RemakePanel({ paperId, lang, kind, text, onReplace, t }: { paperId: string; lang: string; kind: Kind; text: string; onReplace: (next: string) => void; t: ClientT }) {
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
      <summary className="min-h-11 cursor-pointer text-sm font-semibold">{t("peRemake")}</summary>
      <div className="mt-2 grid gap-3 sm:grid-cols-3">
        <label className="grid gap-1 text-sm font-medium">{t("peQuestion")}
          <Select value={at} onChange={(e) => { setIdx(Number(e.target.value)); setSugg(null); }}>{items.map((q, k) => <option key={k} value={k}>{k + 1}. {stripMarkup(q.text).slice(0, 40)}</option>)}</Select>
        </label>
        <label className="grid gap-1 text-sm font-medium">{t("peChange")}
          <Select value={mode} onChange={(e) => setMode(e.target.value)}>{MODES.map((v) => <option key={v} value={v}>{t(`peMode_${v}`)}</option>)}</Select>
        </label>
        <label className="grid gap-1 text-sm font-medium">{t("peHint")}<Input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <p className="m-0 mt-2 text-xs text-fg-muted">{t("peRemakeNote")}</p>
      <button type="button" disabled={busy} onClick={ask} className="mt-2 min-h-11 rounded-[10px] border border-border px-4 text-sm font-semibold disabled:opacity-60">{busy ? t("peWorking") : t("peSuggest")}</button>
      <div role="status" aria-live="polite">
        {msg ? <p className="m-0 mt-2 text-sm text-err">{msg}</p> : null}
        {sugg ? (
          <div className="mt-3 grid gap-2">
            <pre className="m-0 whitespace-pre-wrap rounded-[10px] bg-surface-2 p-3 text-sm">{formatItems(kind, [sugg.item])}</pre>
            <div className="flex flex-wrap gap-3">
              <button type="button" className="min-h-11 rounded-[10px] bg-brand px-4 text-sm font-semibold text-white" onClick={() => { const next = items.map((q, k) => (k === sugg.at ? sugg.item : q)); onReplace(formatItems(kind, next)); setSugg(null); }}>{t("peReplaceQ", { n: sugg.at + 1 })}</button>
              <button type="button" className="min-h-11 text-sm font-semibold text-fg-muted" onClick={() => setSugg(null)}>{t("peDiscard")}</button>
            </div>
          </div>
        ) : null}
      </div>
    </details>
  );
}

// Each keystroke changes one section: keep the parsed items of the others instead of parsing every section again.
// Parsing is a pure function of kind and text, so one small module-level cache is safe.
const parseCache = new Map<string, ReturnType<typeof parseItems>>();
function parseItemsCached(kind: Kind, text: string) {
  const key = `${kind}\u0000${text}`;
  const hit = parseCache.get(key);
  if (hit) return hit;
  const made = parseItems(kind, text);
  if (parseCache.size > 200) parseCache.clear();
  parseCache.set(key, made);
  return made;
}

type SectionCardProps = {
  s: Sec; i: number; writable: boolean; bank: BankQ[]; canAi: boolean; paperId: string; lang: string; t: ClientT;
  onChange: (i: number, p: Partial<Sec>) => void; onRemove: (i: number) => void; onFormat: (i: number, marker: "**" | "++") => void; registerArea: (i: number, el: HTMLTextAreaElement | null) => void;
};

/** One section. Memoized, so typing in one section does not re-render the others. */
const SectionCard = memo(function SectionCard({ s, i, writable, bank, canAi, paperId, lang, t, onChange, onRemove, onFormat, registerArea }: SectionCardProps) {
  const [mode, setMode] = useState<"cards" | "text">("cards");
  const canCards = CARD_KINDS.includes(s.kind);
  const cards = canCards && mode === "cards";
  return (
    <fieldset className="grid gap-3 rounded-xl border border-border p-3" disabled={!writable}>
      <legend className="px-1 text-sm font-semibold">{t("peSection", { n: i + 1 })}</legend>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="grid gap-1 text-sm font-medium">{t("peType")}
          <Select value={s.kind} onChange={(e) => onChange(i, { kind: e.target.value as Kind })}>{QUESTION_KINDS.map((k: string) => <option key={k} value={k}>{t(`ppKind_${k}`)}</option>)}</Select>
        </label>
        <label className="grid gap-1 text-sm font-medium sm:col-span-3">{t("peTitle")}<Input value={s.title} onChange={(e) => onChange(i, { title: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">{t("peMarksEach")}<Input type="number" min={0} value={s.marksEach} onChange={(e) => onChange(i, { marksEach: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">{t("peAnswerAny")}<Input type="number" min={1} value={s.answerCount} placeholder={t("peAll")} onChange={(e) => onChange(i, { answerCount: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">{t("peNumbering")}
          <Select value={s.numbering} onChange={(e) => onChange(i, { numbering: e.target.value })}><option value="">{t("peDefault")}</option><option value="NUMBER">1, 2, 3</option><option value="LETTER">a) b) c)</option><option value="PAREN">(a) (b) (c)</option><option value="BULLET">{t("peBullet")}</option><option value="NONE">{t("peNone")}</option></Select>
        </label>
        <label className="grid gap-1 text-sm font-medium">{t("peHeading")}<Input value={s.heading} onChange={(e) => onChange(i, { heading: e.target.value })} /></label>
      </div>
      <label className="grid gap-1 text-sm font-medium">{t("peInstruction")}<Input value={s.instruction} onChange={(e) => onChange(i, { instruction: e.target.value })} /></label>
      <label className="grid gap-1 text-sm font-medium">{t("pePassage")}<Textarea rows={2} value={s.passage} onChange={(e) => onChange(i, { passage: e.target.value })} /></label>
      {writable && bank.some((b) => b.kind === s.kind) ? (
        <label className="grid gap-1 text-sm font-medium">{t("peFromBank")}
          <Select value="" onChange={(e) => { const q = bank.find((b) => b.id === e.target.value); if (q) onChange(i, { text: s.text.trim() ? `${s.text.trimEnd()}${s.kind === "CREATIVE" ? "\n\n" : "\n"}${formatItems(s.kind, [q.item])}` : formatItems(s.kind, [q.item]) }); }}>
            <option value="">{t("peChooseQ")}</option>
            {bank.filter((b) => b.kind === s.kind).map((b) => <option key={b.id} value={b.id}>{stripMarkup(b.item.text).slice(0, 80)}</option>)}
          </Select>
        </label>
      ) : null}
      <div className="grid gap-1 text-sm font-medium">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label htmlFor={`q-${i}`}>{t("peQuestions")}</label>
          {canCards ? (
            <div role="group" aria-label={t("qsMode")} className="flex gap-1">
              <button type="button" aria-pressed={cards} className={`min-h-11 rounded-[10px] border px-3 text-sm font-semibold ${cards ? "border-brand bg-brand text-white" : "border-border"}`} onClick={() => setMode("cards")}>{t("qsModeCards")}</button>
              <button type="button" aria-pressed={!cards} className={`min-h-11 rounded-[10px] border px-3 text-sm font-semibold ${!cards ? "border-brand bg-brand text-white" : "border-border"}`} onClick={() => setMode("text")}>{t("qsModeText")}</button>
            </div>
          ) : null}
        </div>
        {cards ? (
          <>
            <QuestionCards kind={s.kind} text={s.text} onText={(text) => onChange(i, { text })} t={t} />
            <span className="text-xs font-normal text-fg-muted">{t("qsFormatNote")}</span>
          </>
        ) : (
          <>
        {writable ? (
          <div role="toolbar" aria-label={t("peFormatting")} className="flex gap-2">
            <button type="button" aria-label={t("peBold")} title={t("peBold")} onClick={() => onFormat(i, "**")} className="min-h-11 min-w-11 rounded-[10px] border border-border text-sm font-bold">B</button>
            <button type="button" aria-label={t("peUnderline")} title={t("peUnderline")} onClick={() => onFormat(i, "++")} className="min-h-11 min-w-11 rounded-[10px] border border-border text-sm underline">U</button>
          </div>
        ) : null}
        <Textarea id={`q-${i}`} ref={(el) => { registerArea(i, el); }} rows={6} value={s.text} onChange={(e) => onChange(i, { text: e.target.value })}
          onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === "b" || e.key === "u") && writable) { e.preventDefault(); onFormat(i, e.key === "b" ? "**" : "++"); } }} />
        <span className="text-xs font-normal text-fg-muted">{t(`peHelp_${s.kind}`)} {t("peFormatHint")}</span>
        {/\*\*|\+\+/.test(s.text) ? (
          <div className="rounded-[10px] bg-surface-2 p-3 text-sm font-normal" aria-label={t("peFormattedPreview")}>
            {s.text.split(/\r?\n/).map((line, k) => <p key={k} className="m-0">{parseMarkup(line).map((seg, n) => <span key={n} className={`${seg.bold ? "font-bold" : ""} ${seg.underline ? "underline" : ""}`}>{seg.text}</span>)}</p>)}
          </div>
        ) : null}
        </>
        )}
      </div>
      {writable && canAi && s.kind !== "BOX" ? <RemakePanel paperId={paperId} lang={lang} kind={s.kind} text={s.text} onReplace={(text) => onChange(i, { text })} t={t} /> : null}
      <button type="button" className="justify-self-start text-sm font-semibold text-err" onClick={() => onRemove(i)}>{t("peRemoveSection")}</button>
    </fieldset>

  );
});

export function PaperEditor({ initial, id, version, writable, bank = [], canAi = false, labels }: { initial: Content; id: string; version: number; writable: boolean; bank?: BankQ[]; canAi?: boolean; labels: Labels }) {
  const t = useMemo(() => makeClientT(labels), [labels]);
  const [meta, setMeta] = useState({ examName: initial.header.examName, durationMinutes: String(initial.durationMinutes), fullMarks: String(initial.fullMarks), showPartMarks: initial.showPartMarks });
  const [pg, setPg] = useState(() => pagePrefs(initial.page));
  const [secs, setSecs] = useState<Sec[]>(initial.sections.map((s) => ({
    heading: s.heading ?? "", title: s.title, instruction: s.instruction ?? "", passage: s.passage ?? "", kind: s.kind, numbering: s.numbering ?? "",
    answerCount: s.answerCount != null ? String(s.answerCount) : "", marksEach: s.marksEach != null ? String(s.marksEach) : "", text: formatItems(s.kind, s.items),
  })));
  const set = useCallback((i: number, p: Partial<Sec>) => setSecs((all) => all.map((s, k) => (k === i ? { ...s, ...p } : s))), []);
  const remove = useCallback((i: number) => setSecs((all) => all.filter((_, k) => k !== i)), []);
  const content = useMemo<Content>(() => ({
    ...initial, header: { ...initial.header, examName: meta.examName }, durationMinutes: Number(meta.durationMinutes) || 0, fullMarks: Number(meta.fullMarks) || 1, showPartMarks: meta.showPartMarks, page: pg,
    sections: secs.map((s) => ({
      kind: s.kind, title: s.title, ...(s.heading ? { heading: s.heading } : {}), ...(s.instruction ? { instruction: s.instruction } : {}), ...(s.passage ? { passage: s.passage } : {}),
      ...(s.numbering ? { numbering: s.numbering } : {}), ...(num(s.answerCount) != null ? { answerCount: num(s.answerCount) } : {}), ...(num(s.marksEach) != null ? { marksEach: num(s.marksEach) } : {}),
      items: parseItemsCached(s.kind, s.text),
    })),
  }), [initial, meta, pg, secs]);
  // The marks check is only a display, so it may trail the keystroke by a frame instead of blocking typing.
  const slowContent = useDeferredValue(content);
  const check = useMemo(() => { try { return checkPaper(slowContent as never); } catch { return null; } }, [slowContent]);
  const dis = !writable;
  // Unsaved edits: compare with what the page last saved. A save bumps `version`, which resets the baseline (adjusting state during render).
  const json = JSON.stringify(content);
  const [baseline, setBaseline] = useState({ version, json });
  if (baseline.version !== version) setBaseline({ version, json });
  const dirty = writable && json !== baseline.json;
  const { setDirty } = usePaperDirty();
  useEffect(() => { setDirty(dirty); return () => setDirty(false); }, [dirty, setDirty]);
  const areas = useRef<Array<HTMLTextAreaElement | null>>([]);
  // Wrap the selected words in **bold** or ++underline++ (or unwrap them). The PDF prints them as real bold and underline.
  const format = useCallback((i: number, marker: "**" | "++") => {
    const el = areas.current[i];
    if (!el) return;
    const r = toggleMarker(el.value, el.selectionStart, el.selectionEnd, marker);
    set(i, { text: r.text });
    requestAnimationFrame(() => { el.focus(); el.setSelectionRange(r.start, r.end); });
  }, [set]);
  const registerArea = useCallback((i: number, el: HTMLTextAreaElement | null) => { areas.current[i] = el; }, []);

  return (
    <div className="grid gap-4">
      <div className="grid gap-3 sm:grid-cols-4">
        <label className="grid gap-1 text-sm font-medium sm:col-span-2">{t("peExamName")}<Input value={meta.examName} disabled={dis} onChange={(e) => setMeta({ ...meta, examName: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">{t("peMinutes")}<Input type="number" min={0} value={meta.durationMinutes} disabled={dis} onChange={(e) => setMeta({ ...meta, durationMinutes: e.target.value })} /></label>
        <label className="grid gap-1 text-sm font-medium">{t("peFullMarks")}<Input type="number" min={1} value={meta.fullMarks} disabled={dis} onChange={(e) => setMeta({ ...meta, fullMarks: e.target.value })} /></label>
        <label className="flex items-center gap-2 text-sm sm:col-span-4"><input type="checkbox" checked={meta.showPartMarks} disabled={dis} onChange={(e) => setMeta({ ...meta, showPartMarks: e.target.checked })} /> {t("pePartMarks")}</label>
      </div>

      <details className="rounded-xl border border-border p-3">
        <summary className="cursor-pointer text-sm font-semibold">{t("pePageLayout")}</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-4">
          <label className="grid gap-1 text-sm font-medium">{t("pePaperSize")}
            <Select value={pg.size} disabled={dis} onChange={(e) => setPg({ ...pg, size: e.target.value as typeof pg.size })}>{PAGE_SIZES.map((v: string) => <option key={v} value={v}>{v}</option>)}</Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">{t("peOrientation")}
            <Select value={pg.orientation} disabled={dis} onChange={(e) => setPg({ ...pg, orientation: e.target.value as typeof pg.orientation })}>{PAGE_ORIENTATIONS.map((v: string) => <option key={v} value={v}>{v === "LANDSCAPE" ? t("peLandscape") : t("pePortrait")}</option>)}</Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">{t("peColumns")}
            <Select value={String(pg.columns)} disabled={dis} onChange={(e) => setPg({ ...pg, columns: Number(e.target.value) })}><option value="1">1</option><option value="2">2</option></Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">{t("pePerRow")}
            <Select value={String(pg.mcqPerRow)} disabled={dis} onChange={(e) => setPg({ ...pg, mcqPerRow: Number(e.target.value) as typeof pg.mcqPerRow })}><option value="0">{t("peFit")}</option><option value="4">4</option><option value="2">2</option><option value="1">1</option></Select>
          </label>
          <label className="grid gap-1 text-sm font-medium">{t("peMargin")}<Input type="number" min={10} max={40} value={pg.margin} disabled={dis} onChange={(e) => setPg({ ...pg, margin: Math.min(40, Math.max(10, Number(e.target.value) || 22)) })} /></label>
          <label className="grid gap-1 text-sm font-medium">{t("peFontSize")}<Input type="number" min={9} max={14} step={0.5} value={pg.fontSize} disabled={dis} onChange={(e) => setPg({ ...pg, fontSize: Math.min(14, Math.max(9, Number(e.target.value) || 10.5)) })} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pg.columnRule} disabled={dis} onChange={(e) => setPg({ ...pg, columnRule: e.target.checked })} /> {t("peColumnRule")}</label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pg.infoBox} disabled={dis} onChange={(e) => setPg({ ...pg, infoBox: e.target.checked })} /> {t("peInfoBox")}</label>
        </div>
      </details>

      {secs.map((s, i) => (
        <SectionCard key={i} s={s} i={i} writable={writable} bank={bank} canAi={canAi} paperId={id} lang={initial.lang} t={t} onChange={set} onRemove={remove} onFormat={format} registerArea={registerArea} />
      ))}
      {writable && secs.length < 12 ? <button type="button" className="justify-self-start text-sm font-semibold text-brand" onClick={() => setSecs((all) => [...all, { heading: "", title: "", instruction: "", passage: "", kind: "SHORT", numbering: "", answerCount: "", marksEach: "", text: "" }])}>{t("peAddSection")}</button> : null}

      <div role="status" className={`rounded-[10px] px-3 py-2 text-sm ${check?.ok ? "bg-[color-mix(in_srgb,var(--ok)_12%,transparent)] text-ok" : "bg-[color-mix(in_srgb,var(--err)_12%,transparent)] text-err"}`}>
        {check ? <>{t("peTotal", { total: check.total, full: slowContent.fullMarks })}{check.ok ? t("pePassed") : ` ${[...check.issues].slice(0, 4).join(" · ") || t("peNoAdd")}`}</> : t("peInvalid")}
      </div>
      {writable ? <DirtyStatus /> : null}
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="version" value={version} />
      <input type="hidden" name="body" value={json} />
    </div>
  );
}
