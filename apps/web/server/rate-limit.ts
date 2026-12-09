import "server-only";
import { RateLimit } from "@schoolos/db";

/** Fixed-window counter in Mongo. Returns true while the caller is within `limit` hits per `windowSec`. */
export async function withinLimit(institutionId: unknown, bucket: string, limit: number, windowSec: number, now = Date.now()): Promise<boolean> {
  const windowStart = Math.floor(now / 1000 / windowSec) * windowSec;
  const run = () => RateLimit.findOneAndUpdate(
    { institutionId, bucket, windowStart },
    { $inc: { n: 1 }, $setOnInsert: { expiresAt: new Date((windowStart + windowSec * 2) * 1000) } },
    { upsert: true, new: true },
  ).lean() as unknown as Promise<{ n: number }>;
  try {
    return (await run()).n <= limit;
  } catch (e) {
    if ((e as { code?: number }).code === 11000) return (await run()).n <= limit; // two first hits raced on the unique index
    throw e;
  }
}
