export type Box = { top: number; left: number; width: number; height: number };
export type Placement = { top: number; left: number; side: "above" | "below" | "start" | "end" | "center"; arrow: number | null };

const GAP = 14;
const EDGE = 8;
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(v, Math.max(lo, hi)));

/**
 * Where to put the explanation relative to the highlighted box (viewport coordinates).
 * Prefers directly above it, then below, then beside it where there is room; with no target it is centred.
 * `arrow` is the x offset inside the popover that points at the target (null when beside/centred).
 */
export function placePopover(target: Box | null, pop: { width: number; height: number }, view: { width: number; height: number }): Placement {
  if (!target) return { top: (view.height - pop.height) / 2, left: (view.width - pop.width) / 2, side: "center", arrow: null };
  const centerX = target.left + target.width / 2;
  const left = clamp(centerX - pop.width / 2, EDGE, view.width - pop.width - EDGE);
  const arrow = clamp(centerX - left, 16, pop.width - 16);
  const above = target.top - GAP - pop.height;
  if (above >= EDGE) return { top: above, left, side: "above", arrow };
  const below = target.top + target.height + GAP;
  if (below + pop.height <= view.height - EDGE) return { top: below, left, side: "below", arrow };
  const room = { end: view.width - (target.left + target.width) - GAP - EDGE, start: target.left - GAP - EDGE };
  const side = room.end >= pop.width || room.end >= room.start ? "end" : "start";
  const sideLeft = side === "end" ? target.left + target.width + GAP : target.left - GAP - pop.width;
  return { top: clamp(target.top, EDGE, view.height - pop.height - EDGE), left: clamp(sideLeft, EDGE, view.width - pop.width - EDGE), side, arrow: null };
}
