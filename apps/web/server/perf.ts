import "server-only";

// Opt-in timing of named server reads. Never attach entity ids, arguments,
// personal information, query text, or thrown errors to these measurements.
export async function timedRead<T>(stage: string, read: () => T | PromiseLike<T>): Promise<T> {
  if (process.env.SCHOOLOS_PERF_LOG !== "1") return await read();
  const start = performance.now();
  try {
    return await read();
  } finally {
    console.info("[schoolos-perf]", stage, Math.round(performance.now() - start), "ms");
  }
}
