"use server";

import { revalidatePath } from "next/cache";
import { resolveActiveMembership } from "@/server/auth";
import { dismissTour, saveTourProgress, startTour } from "@/server/tour";

// Any signed-in staff member may drive their own tour. Nothing here touches school data.
async function me() {
  try {
    return await resolveActiveMembership();
  } catch {
    return null;
  }
}

export async function startTourAction() {
  const actor = await me();
  if (!actor) return;
  await startTour(actor);
  revalidatePath("/admin", "layout");
}

export async function dismissTourAction() {
  const actor = await me();
  if (!actor) return;
  await dismissTour(actor);
  revalidatePath("/admin", "layout");
}

export async function tourProgressAction(step: number, total: number, outcome?: "COMPLETED" | "SKIPPED") {
  const actor = await me();
  if (!actor || typeof step !== "number" || typeof total !== "number") return;
  await saveTourProgress(actor, step, total, outcome === "COMPLETED" || outcome === "SKIPPED" ? outcome : undefined);
}
