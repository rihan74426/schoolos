"use client";

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { dismissTourAction, startTourAction, tourProgressAction } from "@/app/admin/tour-actions";
import { Button } from "@/components/ui/button";
import { fill } from "@/lib/tour-text";
import { placePopover, type Box, type Placement } from "@/lib/tour-place";

type Stop = { id: string; title: string; body: string };
export type TourLabels = Record<"welcomeTitle" | "welcomeBody" | "start" | "later" | "own" | "back" | "next" | "finish" | "skip" | "pause" | "close" | "stepOf" | "progress" | "doneTitle" | "doneNext" | "help", string>;
type Props = { labels: TourLabels; stops: Stop[]; status: "NONE" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED"; step: number; nextAction: { label: string; href: string } };

const panel = "fixed inset-x-3 bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-30 grid gap-3 rounded-card border border-line-strong bg-surface p-4 shadow-card md:inset-x-auto md:bottom-4 md:end-4 md:w-96 print:hidden";

// "Skip for now" lasts for this browser tab only, so the welcome returns on the next visit.
const LATER = "tour-later";
const laterListeners = new Set<() => void>();
const readLater = () => { try { return sessionStorage.getItem(LATER) === "1"; } catch { return false; } };
const subscribeLater = (cb: () => void) => { laterListeners.add(cb); return () => { laterListeners.delete(cb); }; };
const setLater = () => { try { sessionStorage.setItem(LATER, "1"); } catch { /* storage can be blocked */ } laterListeners.forEach((f) => f()); };


const PAD = 6;

/** Viewport box of the first visible element for this stop, kept current while it scrolls into view, on resize and on scroll. Null = no visible target. */
function useTargetBox(id: string | undefined): Box | null {
  const [box, setBox] = useState<Box | null>(null);
  const measure = useCallback(() => {
    if (!id) return setBox(null);
    const el = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)).find((e) => e.offsetParent !== null);
    if (!el) return setBox(null);
    const r = el.getBoundingClientRect();
    setBox((old) => (old && Math.abs(old.top - r.top) < 0.5 && Math.abs(old.left - r.left) < 0.5 && Math.abs(old.width - r.width) < 0.5 && Math.abs(old.height - r.height) < 0.5 ? old : { top: r.top, left: r.left, width: r.width, height: r.height }));
  }, [id]);
  useLayoutEffect(() => {
    if (!id) return;
    const el = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)).find((e) => e.offsetParent !== null);
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el?.scrollIntoView({ block: "nearest", inline: "nearest", behavior: calm ? "auto" : "smooth" });
    // Follow the smooth scroll for a moment, then rely on events.
    let raf = 0;
    const until = performance.now() + 700;
    const tick = () => { measure(); if (performance.now() < until) raf = requestAnimationFrame(tick); };
    tick();
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [id, measure]);
  return box;
}

/** Dims the page around the target and shows the explanation next to it. No target on this screen: a centred card. Never blocks clicks. */
function SpotlightPanel({ id, children, labelledBy }: { id: string | undefined; children: React.ReactNode; labelledBy: string }) {
  const box = useTargetBox(id);
  const ref = useRef<HTMLElement>(null);
  const [place, setPlace] = useState<Placement | null>(null);
  const [win, setWin] = useState("");
  useEffect(() => {
    const onSize = () => setWin(`${window.innerWidth}x${window.innerHeight}`);
    onSize();
    window.addEventListener("resize", onSize);
    return () => window.removeEventListener("resize", onSize);
  }, []);
  // Re-place when the target moves, the stop (text length) changes, or the window is resized.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const next = placePopover(box, { width: el.offsetWidth, height: el.offsetHeight }, { width: window.innerWidth, height: window.innerHeight });
    setPlace((old) => (old && old.top === next.top && old.left === next.left && old.side === next.side && old.arrow === next.arrow ? old : next));
  }, [box, id, win]);
  return (
    <>
      {box ? <div aria-hidden="true" className="pointer-events-none fixed z-30 rounded-xl shadow-[0_0_0_9999px_rgba(0,0,0,0.55)] ring-2 ring-brand transition-all duration-200 motion-reduce:transition-none print:hidden" style={{ top: box.top - PAD, left: box.left - PAD, width: box.width + 2 * PAD, height: box.height + 2 * PAD }} /> : null}
      <section ref={ref} aria-labelledby={labelledBy} className="fixed z-40 grid w-[min(24rem,calc(100vw-1.5rem))] gap-3 rounded-card border border-line-strong bg-surface p-4 shadow-card print:hidden" style={place ? { top: place.top, left: place.left } : { visibility: "hidden", top: 0, left: 0 }}>
        {place && box && place.arrow !== null ? <span aria-hidden="true" className={`absolute size-3 rotate-45 border border-line-strong bg-surface ${place.side === "above" ? "-bottom-1.5 border-s-0 border-t-0" : "-top-1.5 border-e-0 border-b-0"}`} style={{ left: place.arrow - 6 }} /> : null}
        {children}
      </section>
    </>
  );
}

/** Marks the matching menu area (desktop sidebar or phone tab, whichever is on screen) while a stop is shown. */
function useHighlight(id: string | undefined) {
  useEffect(() => {
    if (!id) return;
    const lit = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${id}"]`)).filter((el) => el.offsetParent !== null);
    lit.forEach((el) => el.setAttribute("data-tour-on", "true"));
    return () => lit.forEach((el) => el.removeAttribute("data-tour-on"));
  }, [id]);
}

/**
 * First-visit tour. The target area is spotlighted and the explanation sits next to it (above when there is room); the page stays clickable.
 * Escape or Pause hides it without losing the place; Help brings it back. No school data is shown or sent.
 */
export function Tour(props: Props) {
  // Remount when the saved state changes (start, replay, finish) so local state always begins from the server value.
  return <TourInner key={`${props.status}-${props.step}`} {...props} />;
}

function TourInner({ labels, stops, status, step: savedStep, nextAction }: Props) {
  const [, start] = useTransition();
  const [open, setOpen] = useState(status === "IN_PROGRESS");
  const welcomeHidden = useSyncExternalStore(subscribeLater, readLater, () => false);
  const [step, setStep] = useState(Math.min(savedStep, stops.length - 1));
  const [done, setDone] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const stop = stops[step];
  const last = step === stops.length - 1;
  useHighlight(open && !done ? stop?.id : undefined);

  useEffect(() => { if (open) heading.current?.focus(); }, [open, step, done]);
  useEffect(() => {
    const reopen = () => setOpen(true);
    window.addEventListener("tour-open", reopen);
    return () => window.removeEventListener("tour-open", reopen);
  }, []);
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open]);

  if (stops.length === 0) return null;

  if (status === "NONE" && !welcomeHidden) {
    return (
      <section aria-labelledby="tour-welcome" className={panel}>
        <h2 id="tour-welcome" className="m-0 text-base font-semibold text-fg">{labels.welcomeTitle}</h2>
        <p className="m-0 text-sm text-fg-muted">{labels.welcomeBody}</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" onClick={() => start(() => startTourAction())}>{labels.start}</Button>
          <Button type="button" variant="secondary" onClick={setLater}>{labels.later}</Button>
          <Button type="button" variant="ghost" onClick={() => start(() => dismissTourAction())}>{labels.own}</Button>
        </div>
      </section>
    );
  }
  if (!open || !stop) return null;

  const go = (to: number) => { setStep(to); start(() => tourProgressAction(to, stops.length)); };
  const finish = (outcome: "COMPLETED" | "SKIPPED") => { start(() => tourProgressAction(step, stops.length, outcome)); if (outcome === "COMPLETED") setDone(true); else setOpen(false); };

  if (done) {
    return (
      <section aria-labelledby="tour-done" className={panel}>
        <h2 id="tour-done" ref={heading} tabIndex={-1} className="m-0 text-base font-semibold text-fg">{labels.doneTitle}</h2>
        <p className="m-0 text-sm text-fg-muted">{labels.doneNext}</p>
        <div className="flex flex-wrap gap-2">
          <Link href={nextAction.href} className="inline-flex min-h-tap items-center rounded-[10px] bg-grad px-4 text-sm font-semibold text-white" onClick={() => setOpen(false)}>{nextAction.label}</Link>
          <Button type="button" variant="ghost" onClick={() => setOpen(false)}>{labels.close}</Button>
        </div>
      </section>
    );
  }

  return (
    <SpotlightPanel id={stop.id} labelledBy="tour-title">
      <p className="m-0 text-xs font-semibold text-fg-muted" aria-live="polite">{fill(labels.stepOf, { n: step + 1, total: stops.length })}</p>
      <div className="h-1.5 overflow-hidden rounded-full bg-surface-2" role="progressbar" aria-valuenow={step + 1} aria-valuemin={1} aria-valuemax={stops.length} aria-label={labels.progress}>
        <div className="h-full rounded-full bg-grad" style={{ width: `${((step + 1) / stops.length) * 100}%` }} />
      </div>
      <h2 id="tour-title" ref={heading} tabIndex={-1} className="m-0 text-base font-semibold text-fg">{stop.title}</h2>
      <p className="m-0 text-sm text-fg-muted">{stop.body}</p>
      <div className="flex flex-wrap items-center gap-2">
        <Button type="button" variant="secondary" disabled={step === 0} onClick={() => go(step - 1)}>{labels.back}</Button>
        {last ? <Button type="button" onClick={() => finish("COMPLETED")}>{labels.finish}</Button> : <Button type="button" onClick={() => go(step + 1)}>{labels.next}</Button>}
        <Button type="button" variant="ghost" className="ms-auto" onClick={() => finish("SKIPPED")}>{labels.skip}</Button>
      </div>
      <button type="button" className="w-fit border-0 bg-transparent p-0 text-xs text-fg-muted underline" onClick={() => setOpen(false)}>{labels.pause}</button>
    </SpotlightPanel>
  );
}

/** Header Help button: replays the tour from the start. */
export function TourHelp({ className, label }: { className?: string; label: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" data-tour="help" disabled={pending} onClick={() => start(async () => { await startTourAction(); window.dispatchEvent(new Event("tour-open")); })} className={`${className ?? ""} border-0 bg-transparent p-0 data-[tour-on=true]:rounded data-[tour-on=true]:ring-2 data-[tour-on=true]:ring-brand data-[tour-on=true]:ring-offset-2`}>
      {label}
    </button>
  );
}
