/**
 * Start each cron run at a different school so a time budget that runs out never starves the same schools.
 * The offset follows the clock (one step per minute), so no state is stored.
 */
export function rotate<T>(items: T[], nowMs = Date.now()): T[] {
  if (items.length < 2) return items;
  const k = Math.floor(nowMs / 60_000) % items.length;
  return [...items.slice(k), ...items.slice(0, k)];
}
