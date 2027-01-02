import { describe, expect, it } from "vitest";
import { waitingDays } from "@/lib/task-wait";

const day = 86_400_000;
const now = new Date("2027-01-10T12:00:00Z");
const ago = (d: number) => new Date(now.getTime() - d * day);

describe("how long a task has been waiting", () => {
  it("counts whole days since the invitation for an awaiting task, and since creation for an unassigned one", () => {
    expect(waitingDays("AWAITING", ago(4.5), ago(9), now)).toBe(4);
    expect(waitingDays("UNASSIGNED", undefined, ago(2), now)).toBe(2);
  });
  it("is null when someone owns it or it is finished, or the start time is unknown", () => {
    for (const s of ["ACCEPTED", "IN_PROGRESS", "COMPLETED", "CANCELLED"]) expect(waitingDays(s, ago(5), ago(5), now)).toBeNull();
    expect(waitingDays("AWAITING", undefined, ago(5), now)).toBeNull();
  });
  it("never goes negative", () => {
    expect(waitingDays("UNASSIGNED", undefined, new Date(now.getTime() + day), now)).toBe(0);
  });
});
