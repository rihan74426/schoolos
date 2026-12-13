import { describe, expect, it } from "vitest";
import { enqueue, parseQueue, pendingFor, prune, reject, rejectedFor, remove, toSubmission, QUEUE_MAX_AGE_MS, QUEUE_MAX_ITEMS } from "./offline-queue.js";

const base = { actorKey: "m1", sectionId: "s1", date: "2026-12-13", records: [{ studentId: "a", status: "PRESENT" }] };
const NOW = 1_800_000_000_000;

describe("offline attendance queue", () => {
  it("queues and replaces the same person, section and day", () => {
    let q = enqueue([], base, NOW);
    q = enqueue(q, { ...base, records: [{ studentId: "a", status: "ABSENT" }] }, NOW + 1);
    expect(q).toHaveLength(1);
    expect(q[0].records[0].status).toBe("ABSENT");
    q = enqueue(q, { ...base, date: "2026-12-12" }, NOW + 2);
    expect(q).toHaveLength(2);
  });

  it("never mixes people: pendingFor returns only the signed-in person's items", () => {
    let q = enqueue([], base, NOW);
    q = enqueue(q, { ...base, actorKey: "m2" }, NOW + 1);
    expect(pendingFor(q, "m1")).toHaveLength(1);
    expect(pendingFor(q, "m1")[0].actorKey).toBe("m1");
    expect(pendingFor(q, "nobody")).toEqual([]);
  });

  it("sends oldest first", () => {
    let q = enqueue([], { ...base, date: "2026-12-12" }, NOW + 5);
    q = enqueue(q, base, NOW);
    expect(pendingFor(q, "m1").map((x) => x.date)).toEqual(["2026-12-13", "2026-12-12"]);
  });

  it("rejected items stay visible with a reason and are not pending", () => {
    const q0 = enqueue([], base, NOW);
    const q = reject(q0, q0[0], "You are not assigned to this section");
    expect(pendingFor(q, "m1")).toEqual([]);
    expect(rejectedFor(q, "m1")[0].error).toMatch(/not assigned/);
    expect(remove(q, q[0])).toEqual([]);
  });

  it("prunes items older than three days", () => {
    const q = enqueue([], base, NOW);
    expect(prune(q, NOW + QUEUE_MAX_AGE_MS)).toHaveLength(1);
    expect(prune(q, NOW + QUEUE_MAX_AGE_MS + 1)).toEqual([]);
  });

  it("caps the queue size", () => {
    let q = [];
    for (let i = 0; i < QUEUE_MAX_ITEMS + 5; i++) q = enqueue(q, { ...base, sectionId: `s${i}` }, NOW + i);
    expect(q).toHaveLength(QUEUE_MAX_ITEMS);
  });

  it("rejects bad input and survives corrupt storage", () => {
    expect(() => enqueue([], { ...base, records: [] }, NOW)).toThrow();
    expect(() => enqueue([], { ...base, date: "13/12/2026" }, NOW)).toThrow();
    expect(() => enqueue([], { ...base, records: [{ studentId: "a", status: "MAYBE" }] }, NOW)).toThrow();
    expect(parseQueue("not json")).toEqual([]);
    expect(parseQueue('{"a":1}')).toEqual([]);
    expect(parseQueue(JSON.stringify([{ junk: true }, enqueue([], base, NOW)[0]]))).toHaveLength(1);
  });

  it("submission payload has no actor, name or state fields", () => {
    expect(Object.keys(toSubmission(enqueue([], base, NOW)[0])).sort()).toEqual(["date", "records", "sectionId"]);
  });
});
