import { describe, expect, it } from "vitest";
import { SAMPLE_KPI_DATA, buildKpis } from "@/lib/kpis";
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
    expect(m.kpis.map((x) => x.label)).toContain("Attendance today");
    expect(m.kpis.map((x) => x.label)).not.toContain("Overdue invoices");
  });
  it("accounts sees fees but not attendance or exams", () => {
    const m = previewModel("OWNER", "ACCOUNTS", tEn);
    const labels = m.nav.flatMap((g) => g.items.map((i) => i.label));
    expect(labels).toContain("Fees");
    expect(labels).not.toContain("Attendance");
    expect(m.actions.map((a) => a.label)).toContain("Collect fees");
  });
  it("shows the same tiles the real home page builds, with sample numbers only", () => {
    for (const role of ["TEACHER", "ACCOUNTS", "VICE_PRINCIPAL", "ACADEMIC_COORDINATOR"]) {
      const real = buildKpis(role, SAMPLE_KPI_DATA, tEn).map((k) => k.key);
      expect(previewModel("OWNER", role, tEn).kpis.map((k) => k.key)).toEqual(real);
    }
    expect(JSON.stringify(previewModel("OWNER", "TEACHER", tEn).kpis)).not.toMatch(/[a-f0-9]{24}/);
  });
  it("a lower role gets fewer tiles than the owner, never more", () => {
    const owner = previewModel("OWNER", "OWNER", tEn).kpis.map((k) => k.key);
    for (const role of ["VICE_PRINCIPAL", "TEACHER", "ACCOUNTS"]) {
      expect(previewModel("OWNER", role, tEn).kpis.map((k) => k.key).every((k) => owner.includes(k))).toBe(true);
    }
  });
  it("hides nothing the viewer lacks themselves", () => {
    expect(previewModel("PRINCIPAL", "TEACHER", tEn).hidden).not.toContain("Settings");
  });
});
