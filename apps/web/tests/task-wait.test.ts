import { describe, expect, it } from "vitest";
import { daysSince, waitingDays } from "@/lib/task-wait";
import { buildKpis } from "@/lib/kpis";
import { tEn } from "@/lib/t";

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

describe("dashboard tile age", () => {
  it("daysSince counts whole days and never goes negative", () => {
    expect(daysSince(new Date("2027-01-01T00:00:00Z"), new Date("2027-01-04T23:00:00Z"))).toBe(3);
    expect(daysSince(new Date("2027-01-05T00:00:00Z"), new Date("2027-01-04T00:00:00Z"))).toBe(0);
  });
  it("tiles mention the oldest waiting item from a full day, and stay quiet for a fresh queue or an empty one", () => {
    const hint = (d: object, key: string) => buildKpis("OWNER", d, tEn).find((k) => k.key === key)!.hint;
    expect(hint({ applications: 3, applicationsOldestDays: 4 }, "applications")).toContain("oldest 4 day(s)");
    expect(hint({ applications: 3, applicationsOldestDays: 0 }, "applications")).not.toContain("oldest");
    expect(hint({ approvals: 2, approvalsOldestDays: 2 }, "approvals")).toContain("oldest 2 day(s)");
    expect(hint({ applications: 0, applicationsOldestDays: 9 }, "applications")).not.toContain("oldest");
  });
});
