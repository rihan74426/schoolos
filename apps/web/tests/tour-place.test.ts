import { describe, expect, it } from "vitest";
import { placePopover } from "@/lib/tour-place";

const view = { width: 1280, height: 800 };
const pop = { width: 384, height: 180 };

describe("placePopover", () => {
  it("goes directly above the target when there is room", () => {
    const p = placePopover({ top: 400, left: 100, width: 200, height: 40 }, pop, view);
    expect(p.side).toBe("above");
    expect(p.top + pop.height).toBeLessThan(400);
    expect(p.left).toBeGreaterThanOrEqual(8);
    expect(p.arrow).toBeGreaterThan(0);
  });
  it("falls below when the target is at the top", () => {
    const p = placePopover({ top: 20, left: 600, width: 100, height: 40 }, pop, view);
    expect(p.side).toBe("below");
    expect(p.top).toBeGreaterThan(60);
  });
  it("goes beside a tall target that leaves no room above or below", () => {
    const p = placePopover({ top: 10, left: 0, width: 240, height: 780 }, pop, view);
    expect(p.side).toBe("end");
    expect(p.left).toBeGreaterThan(240);
  });
  it("stays inside a 360px phone viewport", () => {
    const p = placePopover({ top: 700, left: 300, width: 50, height: 50 }, { width: 336, height: 200 }, { width: 360, height: 760 });
    expect(p.left).toBeGreaterThanOrEqual(8);
    expect(p.left + 336).toBeLessThanOrEqual(352);
    expect(p.top).toBeGreaterThanOrEqual(8);
  });
  it("centres when there is no target", () => {
    expect(placePopover(null, pop, view)).toEqual({ top: 310, left: 448, side: "center", arrow: null });
  });
});
