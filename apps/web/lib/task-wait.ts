/** Whole days from `since` to `now`, never negative. */
export const daysSince = (since: Date, now: Date) => Math.max(0, Math.floor((now.getTime() - since.getTime()) / 86_400_000));

/**
 * How long a task has been waiting for a person: an invitation nobody has accepted yet, or a task nobody has been asked to do.
 * Whole days, never negative. Other states are not "waiting" (someone owns them), so they return null.
 */
export function waitingDays(status: string, offeredAt: Date | undefined, createdAt: Date | undefined, now: Date): number | null {
  const since = status === "AWAITING" ? offeredAt : status === "UNASSIGNED" ? createdAt : undefined;
  if (!since) return null;
  return daysSince(since, now);
}
