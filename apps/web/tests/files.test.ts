import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { AuditEvent, StoredFile } from "@schoolos/db";
import { deleteFile, fileDownload, uploadFile } from "@/server/files";

let mongo: MongoMemoryServer;
const oid = () => new mongoose.Types.ObjectId();
const school = oid(), other = oid();
const mk = (role: string, institutionId = school) => ({ membershipId: oid(), institutionId, role });
const admin = mk("ADMIN"), teacher = mk("TEACHER"), foreign = mk("ADMIN", other);
const pdf = new Uint8Array([0x25, 0x50, 0x44, 0x46, 0x2d, 0x31, 0x0a]);
const calls: Array<{ method: string; url: string }> = [];

beforeAll(async () => {
  mongo = await MongoMemoryServer.create();
  await mongoose.connect(mongo.getUri());
  await Promise.all([StoredFile, AuditEvent].map((m) => m.syncIndexes()));
}, 120_000);
afterAll(async () => { await mongoose.disconnect(); await mongo.stop(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });
beforeEach(() => {
  calls.length = 0;
  for (const [k, v] of Object.entries({ STORAGE_ENDPOINT: "https://s3.test", STORAGE_BUCKET: "b", STORAGE_ACCESS_KEY_ID: "k", STORAGE_SECRET_ACCESS_KEY: "s" })) vi.stubEnv(k, v);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: { method: string }) => { calls.push({ method: init.method, url }); return new Response(null, { status: 200 }); }));
});

const up = (who = admin, over = {}) => uploadFile(who, { purpose: "ADMISSION_DOC", name: "birth.pdf", bytes: pdf, ...over });

describe("private files", () => {
  it("uploads under the school's prefix, audited", async () => {
    const r = await up();
    expect(r.ok).toBe(true);
    expect(calls[0].method).toBe("PUT");
    expect(calls[0].url).toContain(`/b/${String(school)}/`);
    const row = await StoredFile.findOne({ institutionId: school }).lean() as unknown as { contentType: string; key: string };
    expect(row.contentType).toBe("application/pdf");
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "FILE_UPLOADED" })).toBe(1);
  });
  it("rejects wrong role, bad bytes, too big, unknown purpose, bad entity id, no storage", async () => {
    expect(await up(teacher)).toMatchObject({ ok: false });
    expect(await up(admin, { bytes: new TextEncoder().encode("<svg/>") })).toMatchObject({ ok: false });
    expect(await up(admin, { bytes: new Uint8Array(5 * 1024 * 1024 + 1) })).toMatchObject({ ok: false });
    expect(await up(admin, { purpose: "X" })).toMatchObject({ ok: false });
    expect(await up(admin, { entityId: "nope" })).toMatchObject({ ok: false });
    vi.stubEnv("STORAGE_BUCKET", "");
    expect(await up()).toMatchObject({ ok: false });
  });
  it("a failed bucket write leaves no row", async () => {
    const before = await StoredFile.countDocuments({ institutionId: school });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(null, { status: 500 })));
    expect(await up()).toMatchObject({ ok: false });
    expect(await StoredFile.countDocuments({ institutionId: school })).toBe(before);
  });
  it("download: signed short link, audited; other school and teacher get not found", async () => {
    const r = await up();
    const id = (r as { id: string }).id;
    const d = await fileDownload(admin, id);
    expect(d.ok && d.url).toContain("X-Amz-Expires=60");
    expect(await AuditEvent.countDocuments({ institutionId: school, action: "FILE_DOWNLOADED" })).toBe(1);
    expect(await fileDownload(foreign, id)).toMatchObject({ ok: false });
    expect(await fileDownload(teacher, id)).toMatchObject({ ok: false });
    expect(await fileDownload(admin, "bad")).toMatchObject({ ok: false });
  });
  it("delete claims once, removes the object, hides the file", async () => {
    const id = ((await up()) as { id: string }).id;
    expect(await deleteFile(foreign, id)).toMatchObject({ ok: false });
    expect(await deleteFile(teacher, id)).toMatchObject({ ok: false });
    const [a, b] = await Promise.all([deleteFile(admin, id), deleteFile(admin, id)]);
    expect([a.ok, b.ok].filter(Boolean)).toHaveLength(1);
    expect(calls.filter((c) => c.method === "DELETE")).toHaveLength(1);
    expect(await fileDownload(admin, id)).toMatchObject({ ok: false });
  });
});
