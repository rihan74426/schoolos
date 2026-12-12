import "server-only";
import { TOUR_VERSION } from "@schoolos/core";
import { UserTour } from "@schoolos/db";
import type { Actor } from "./auth";

export type TourState = { status: "IN_PROGRESS" | "COMPLETED" | "SKIPPED"; step: number } | null;
const key = (a: Actor) => ({ institutionId: a.institutionId, membershipId: a.membershipId, tour: "STAFF" });
const isDup = (e: unknown) => (e as { code?: number }).code === 11000;

export async function getTourState(actor: Actor): Promise<TourState> {
  const row = (await UserTour.findOne(key(actor)).lean()) as unknown as { status: "IN_PROGRESS" | "COMPLETED" | "SKIPPED"; step: number } | null;
  return row ? { status: row.status, step: row.step } : null;
}

/** Start or replay. Always allowed: it only changes this person's own tour row. */
export async function startTour(actor: Actor) {
  try {
    await UserTour.findOneAndUpdate(key(actor), { $set: { status: "IN_PROGRESS", step: 0, version: TOUR_VERSION } }, { upsert: true });
  } catch (e) {
    if (!isDup(e)) throw e; // two tabs racing the first upsert: the other one won, which is fine
  }
}

/** "Explore on my own" before any tour: remember the choice but never overwrite a tour already in progress or done. */
export async function dismissTour(actor: Actor) {
  try {
    await UserTour.updateOne(key(actor), { $setOnInsert: { status: "SKIPPED", step: 0, version: TOUR_VERSION } }, { upsert: true });
  } catch (e) {
    if (!isDup(e)) throw e;
  }
}

/** Save progress only while the tour is in progress, so a late request cannot reopen a finished tour. */
export async function saveTourProgress(actor: Actor, step: number, total: number, outcome?: "COMPLETED" | "SKIPPED") {
  const clamped = Math.max(0, Math.min(Number.isInteger(step) ? step : 0, Math.max(0, total - 1)));
  await UserTour.updateOne({ ...key(actor), status: "IN_PROGRESS" }, { $set: { step: clamped, ...(outcome ? { status: outcome } : {}) } });
}
