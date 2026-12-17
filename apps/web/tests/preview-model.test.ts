import { describe, expect, it } from "vitest";
import { previewModel } from "@/lib/preview";
import { tEn } from "@/lib/t";

describe("previewModel", () => {
  it("teacher sees teaching pages and no finance, admissions or notices", () => {
    const m = previewModel("OWNER", "TEACHER", tEn);
    const labels = m.nav.flatMap((g) => g.items.map((i) => i.label));
    expect(labels).toContain("Attendance");
    expect(labels).toContain("Tasks");
    expect(labels).not.toContain("Fees");
    expect(m.hidden).toEqual(expect.arrayContaining(["Fees", "Notices", "Admissions"]));
    expect(m.tiles.map((x) => x.label)).toContain("Attendance today");
    expect(m.tiles.map((x) => x.label)).not.toContain("Overdue invoices");
  });
  it("accounts sees fees but not attendance or exams", () => {
    const m = previewModel("OWNER", "ACCOUNTS", tEn);
    const labels = m.nav.flatMap((g) => g.items.map((i) => i.label));
    expect(labels).toContain("Fees");
    expect(labels).not.toContain("Attendance");
    expect(m.actions.map((a) => a.label)).toContain("Collect fees");
  });
  it("hides nothing the viewer lacks themselves", () => {
    expect(previewModel("PRINCIPAL", "TEACHER", tEn).hidden).not.toContain("Settings");
  });
});
