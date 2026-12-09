"use server";

import { headers } from "next/headers";
import { connectDb } from "@schoolos/db";
import { submitPublicApplication } from "@/server/public-admission";

type State = { ok: boolean; message: string } | null;
const t = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

export async function applyAction(slug: string, _: State, fd: FormData): Promise<State> {
  await connectDb();
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "unknown";
  const r = await submitPublicApplication(slug, {
    website: fd.get("website"), token: fd.get("token"),
    data: {
      firstName: t(fd, "firstName"), lastName: t(fd, "lastName"), dateOfBirth: t(fd, "dateOfBirth"), gradeLevelId: t(fd, "gradeLevelId"),
      guardian: { fullName: t(fd, "guardianName"), phone: t(fd, "guardianPhone"), relationship: t(fd, "relationship") || "Guardian" },
      note: t(fd, "note") || undefined, consent: fd.get("consent") === "on",
    },
  }, ip);
  return r.ok ? { ok: true, message: "Thank you. The school has received your application and will contact you by phone." } : { ok: false, message: r.error };
}
