import type { Availability } from "@/server/tasks";
import type { T } from "@/lib/t";

/** Short text for a person's declared availability, e.g. "Away until 2026-12-25". Used in the staff list and the invite picker. */
export function availabilityText(a: Availability, t: T): string {
  if (a.state === "NOT_SET") return t("taskAvailabilityNotSet");
  const base = t(`taskAvail_${a.state}`);
  return a.until && a.state !== "AVAILABLE" ? `${base} · ${t("taskAvailUntil", { date: a.until })}` : base;
}

export const availabilityTone = (a: Availability): "ok" | "warn" | "muted" => (a.state === "AVAILABLE" ? "ok" : a.state === "NOT_SET" ? "muted" : "warn");
