import { afterAll, beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { buildInitialPolicy } from "@schoolos/core";
import { AuditEvent, GradingScheme, InstitutionLogo, InstitutionPolicy } from "@schoolos/db";
import { getLogo, logoStatus, removeLogo, resolveLogo, saveLogo } from "@/server/logo";
import { updateBrandingPolicy } from "@/server/policy";
import { makePng } from "./helpers-png";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const admin = { membershipId: oid(), institutionId: school, role: "ADMIN" };
const png = makePng(64);

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([InstitutionLogo, AuditEvent, InstitutionPolicy, GradingScheme].map((m) => m.syncIndexes()));
  await GradingScheme.collection.insertOne({ institutionId: school, key: buildInitialPolicy().gradingSchemeKey, name: "Default", status: "ACTIVE" }); // policy updates check the scheme exists
  await InstitutionPolicy.collection.insertOne({ institutionId: school, version: 1, policy: buildInitialPolicy() });
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); });

describe("institution logo", () => {
  it("rejects anything that is not a real PNG or JPEG, whatever it is called", async () => {
    expect(await saveLogo(admin, new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>"))).toMatchObject({ ok: false });
    expect(await saveLogo(admin, new Uint8Array(0))).toMatchObject({ ok: false });
    expect(await logoStatus(school)).toBeNull();
  });
  it("saves, replaces in place (one per school) and audits the hash, never the bytes", async () => {
    const first = await saveLogo(admin, png);
    expect(first).toMatchObject({ ok: true });
    expect(await saveLogo(admin, makePng(96))).toMatchObject({ ok: true });
    expect(await InstitutionLogo.countDocuments({ institutionId: school })).toBe(1);
    expect(await logoStatus(school)).toMatchObject({ width: 96, height: 96, contentType: "image/png" });
    const events = (await AuditEvent.find({ institutionId: school, action: "LOGO_SET" }).lean()) as unknown as Array<{ metadata: Record<string, unknown> }>;
    expect(events).toHaveLength(2);
    expect(JSON.stringify(events)).not.toContain("PNG");
    expect(events[1].metadata.before).toBe((first as { sha256: string }).sha256);
  });
  it("is private to its school", async () => {
    expect(await getLogo(other)).toBeNull();
    expect(await resolveLogo(other)).toBeUndefined();
    expect((await getLogo(school))?.bytes.length).toBeGreaterThan(0);
  });
  it("resolveLogo follows the school default and a per-print override", async () => {
    expect((await resolveLogo(school))?.placement).toBe("TOP"); // default
    expect((await resolveLogo(school, "watermark"))?.placement).toBe("WATERMARK");
    expect((await resolveLogo(school, "BOTH"))?.placement).toBe("BOTH");
    expect(await resolveLogo(school, "none")).toBeUndefined();
    expect((await resolveLogo(school, "garbage"))?.placement).toBe("TOP"); // unknown = default
    expect(await updateBrandingPolicy({ logoPlacement: "WATERMARK" }, 1, admin)).toMatchObject({ ok: true });
    expect((await resolveLogo(school))?.placement).toBe("WATERMARK");
    expect(await updateBrandingPolicy({ logoPlacement: "SIDEWAYS" }, 2, admin)).toMatchObject({ ok: false });
    expect(await updateBrandingPolicy({ logoPlacement: "TOP" }, 1, admin)).toMatchObject({ ok: false }); // stale version
  });
  it("removes the logo and audits it", async () => {
    expect(await removeLogo({ ...admin, institutionId: other })).toMatchObject({ ok: false });
    expect(await removeLogo(admin)).toEqual({ ok: true });
    expect(await getLogo(school)).toBeNull();
    expect(await resolveLogo(school)).toBeUndefined();
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "LOGO_REMOVED" })).toBe(1);
    expect(await removeLogo(admin)).toMatchObject({ ok: false });
  });
});
